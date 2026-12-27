// The server for friend games: one small object for each table. It
// shuffles, keeps the rules, and sends each player only what they may see.
// Between moves it sleeps with the connections still open.
import { DurableObject } from 'cloudflare:workers';
import { fair } from '../src/core/random.ts';
import { act, awaited, back, ELSEWHERE, free, handIn, join, KEY, nameOf, open, OUTDATED, ready, ROOM_ID, seatOf, skip, SPEAKS, start, viewOf, type Answer, type Ask, type Dealt, type Room } from '../src/core/room.ts';

interface Env {
  readonly TABLES: DurableObjectNamespace<Table>;
  readonly VISITS: RateLimit;
}

/** How long a game is kept after the last move. */
const KEPT = 24 * 60 * 60_000;
/** Longer than a sleeping tab goes between two pings. */
const SILENT = 100_000;
/** With three or more, how long everybody waits for someone who's gone. */
const PATIENCE = 30_000;
/** Longer than anything the app sends. */
const LONGEST = 300;

const ORIGINS = /^(https:\/\/([a-z0-9-]+\.)?overhandpoker\.pages\.dev|http:\/\/localhost:\d+)$/;

interface Saved {
  readonly room: Room | 'ended';
  readonly at: number;
}

/** Rooms from the first days had two seats and no names. */
interface OldRoom {
  readonly seats: readonly string[];
  readonly deal?: Omit<Dealt, 'who'>;
  readonly ready: readonly [boolean, boolean];
  readonly won: readonly number[];
}
function current(room: Room | OldRoom): Room {
  if ('size' in room) return room;
  return { size: 2, seats: room.seats.map((key, i) => ({ key, name: `Player ${i + 1}` })), ...(room.deal ? { deal: { ...room.deal, who: [0, 1] } } : {}), ready: room.ready.flatMap((r, i) => (r ? [i] : [])), won: room.won };
}

interface Tag {
  readonly place: number;
  /** When they last said anything, pings aside. */
  readonly heard: number;
}

async function fingerprint(key: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function parse(message: string | ArrayBuffer): Ask | undefined {
  if (typeof message !== 'string' || message.length > LONGEST) return undefined;
  try {
    const ask = JSON.parse(message) as Ask | null;
    if (!ask || typeof ask !== 'object') return undefined;
    if (ask.t === 'make' || ask.t === 'hello' || ask.t === 'join') return typeof ask.key === 'string' && KEY.test(ask.key) ? ask : undefined;
    return ['act', 'ready', 'start', 'end', 'look'].includes(ask.t) ? ask : undefined;
  } catch {
    return undefined;
  }
}

const tell = (ws: WebSocket, answer: Answer): void => {
  try {
    ws.send(JSON.stringify(answer));
  } catch {
    // It closed in the meantime. They get everything when they come back.
  }
};

export class Table extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** When each player went, as far as this object has been awake to see. */
  private readonly gone = new Map<number, number>();

  override fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('ok');
    const { 0: client, 1: server } = new WebSocketPair();
    if (new URL(request.url).searchParams.get('v') === SPEAKS) this.ctx.acceptWebSocket(server);
    else {
      server.accept();
      server.close(OUTDATED, 'reload');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  private get saved(): Saved | undefined {
    const saved = this.ctx.storage.kv.get<{ room: Room | OldRoom | 'ended'; at: number }>('saved');
    return saved && { room: saved.room === 'ended' ? 'ended' : current(saved.room), at: saved.at };
  }

  /** Written down before anyone hears of it. */
  private async save(room: Room | 'ended'): Promise<void> {
    this.ctx.storage.kv.put('saved', { room, at: Date.now() } satisfies Saved);
    await this.wake(Date.now() + KEPT);
  }

  /** Sets the one alarm there is, unless it would go off sooner anyway. */
  private async wake(at: number): Promise<void> {
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > at) await this.ctx.storage.setAlarm(at);
  }

  private at(place: number): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && (ws.deserializeAttachment() as Tag | null)?.place === place);
  }

  /** Connected, and heard from lately: a phone that loses its signal doesn't say goodbye. */
  private here(place: number): boolean {
    return this.at(place).some((ws) => Date.now() - Math.max(this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0, (ws.deserializeAttachment() as Tag).heard) < SILENT);
  }

  private show(room: Room, only?: number): void {
    const here = room.seats.map((_, i) => this.here(i));
    room.seats.forEach((_, place) => {
      if (only !== undefined && only !== place) return;
      const answer: Answer = { t: 'room', view: viewOf(room, place), here: here.map((_, i) => here[(place + i) % here.length] as boolean) };
      for (const ws of this.at(place)) tell(ws, answer);
    });
  }

  /** Who's holding everyone up by not being here. With two there's no going on without them, nor when nobody else is left. */
  private missing(room: Room): number[] {
    if (!room.deal || room.seats.length < 3 || room.seats.filter((_, i) => this.here(i)).length < 2) return [];
    const hand = handIn(room.deal);
    const wanted = hand.over ? (room.ready.length ? awaited(room) : []) : [room.deal.who[hand.toAct] as number];
    return wanted.filter((place) => !this.here(place));
  }

  /** Tells everyone how things stand, and starts the wait for whoever's missing. */
  private async tellAll(room: Room): Promise<void> {
    this.show(room);
    const missing = this.missing(room);
    if (missing.length) await this.wake(Math.min(...missing.map((place) => Math.max(Date.now(), (this.gone.get(place) ?? Date.now()) + PATIENCE))));
  }

  /** Takes a seat for this connection. The same player's older one is let go. */
  private sit(ws: WebSocket, place: number): void {
    for (const old of this.at(place)) if (old !== ws) old.close(ELSEWHERE, 'elsewhere');
    ws.serializeAttachment({ place, heard: Date.now() } satisfies Tag);
    this.gone.delete(place);
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const ask = parse(message);
    if (!ask) return ws.close(1008, 'not understood');
    const key = 'key' in ask ? await fingerprint(ask.key) : undefined;
    // Nothing below waits before it saves, so two messages can't both work from the same position.
    const room = this.saved?.room;
    if (room === 'ended') return tell(ws, { t: 'ended' });
    if ('key' in ask) return this.arrive(ws, ask, key as string, room);
    const place = (ws.deserializeAttachment() as Tag | null)?.place;
    if (!room || place === undefined) return tell(ws, { t: 'gone' });
    ws.serializeAttachment({ place, heard: Date.now() } satisfies Tag);
    if (ask.t === 'end') return this.leave(room, place);
    // Asked now and then by whoever's waiting, which is also when a silent phone gets noticed.
    if (ask.t === 'look') return this.tellAll(room);
    const next = ask.t === 'act' ? act(room, place, ask.id, ask.at, ask.action) : ask.t === 'ready' ? ready(room, place, ask.id, fair) : start(room, place, fair);
    // A tap that came too late, or twice: show how things stand.
    if (!next) return this.show(room, place);
    await this.save(next);
    await this.tellAll(next);
  }

  private async arrive(ws: WebSocket, ask: Extract<Ask, { key: string }>, key: string, room: Room | undefined): Promise<void> {
    if (!room) {
      const name = ask.t === 'make' ? nameOf(ask.name) : undefined;
      const made = ask.t === 'make' && name ? open(key, name, ask.size) : undefined;
      if (!made) return tell(ws, { t: 'gone' });
      this.sit(ws, 0);
      await this.save(made);
      return this.show(made);
    }
    const place = seatOf(room, key);
    if (place !== undefined) {
      this.sit(ws, place);
      const again = back(room, place);
      if (again) await this.save(again);
      return this.tellAll(again ?? room);
    }
    if (!free(room)) return tell(ws, { t: 'full' });
    const name = ask.t === 'join' ? nameOf(ask.name) : undefined;
    const next = name ? join(room, key, name, fair) : undefined;
    if (!next) return tell(ws, { t: 'free', host: room.seats[0]?.name ?? '', size: room.size, started: Boolean(room.deal) });
    this.sit(ws, next.seats.length - 1);
    await this.save(next);
    await this.tellAll(next);
  }

  /** Whoever made the game ends it for everyone, and so does either of two. Anyone else gets up from the table. */
  private async leave(room: Room, place: number): Promise<void> {
    if (place === 0 || room.size === 2) {
      await this.save('ended');
      for (const ws of this.ctx.getWebSockets()) tell(ws, { t: 'ended' });
      return;
    }
    for (const ws of this.at(place)) {
      ws.serializeAttachment(null);
      ws.close(1000, 'left');
    }
    let next = skip(room, place, fair) ?? room;
    if (!room.deal) {
      // Nothing's dealt, so their chair goes with them and the others move up.
      next = { ...room, seats: room.seats.filter((_, i) => i !== place), won: room.won.slice(1) };
      for (const other of this.ctx.getWebSockets()) {
        const tag = other.deserializeAttachment() as Tag | null;
        if (tag && tag.place > place) other.serializeAttachment({ ...tag, place: tag.place - 1 });
      }
    }
    if (next !== room) await this.save(next);
    await this.tellAll(next);
  }

  /** Lets the others know. */
  private async left(ws: WebSocket): Promise<void> {
    const place = (ws.deserializeAttachment() as Tag | null)?.place;
    if (place === undefined || this.at(place).some((other) => other !== ws)) return;
    this.gone.set(place, Date.now());
    const room = this.saved?.room;
    if (room && room !== 'ended') await this.tellAll(room);
  }

  override webSocketClose(ws: WebSocket): Promise<void> {
    return this.left(ws);
  }

  override webSocketError(ws: WebSocket): Promise<void> {
    return this.left(ws);
  }

  override async alarm(): Promise<void> {
    const saved = this.saved;
    const at = saved?.at ?? 0;
    if (Date.now() >= at + KEPT) {
      for (const ws of this.ctx.getWebSockets()) {
        tell(ws, { t: 'gone' });
        ws.close(1000, 'gone');
      }
      return this.ctx.storage.deleteAll();
    }
    await this.wake(at + KEPT);
    let room = saved?.room;
    if (!room || room === 'ended') return;
    // An alarm set for one player can go off just after another left, who gets their time too.
    const late = this.missing(room).filter((place) => Date.now() - (this.gone.get(place) ?? 0) >= PATIENCE - 500);
    for (const place of late) room = skip(room, place, fair) ?? room;
    if (late.length) await this.save(room);
    await this.tellAll(room);
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const origin = request.headers.get('Origin') ?? '';
    if (!ORIGINS.test(origin)) return new Response('Not from here', { status: 403 });
    const [, id = ''] = /^\/room\/(.*)$/.exec(new URL(request.url).pathname) ?? [];
    const headers = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    if (!ROOM_ID.test(id)) return new Response('No such room', { status: 404, headers });
    const { success } = await env.VISITS.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' });
    if (!success) return new Response('Slow down', { status: 429, headers });
    try {
      const response = await env.TABLES.get(env.TABLES.idFromName(id)).fetch(request);
      return response.status === 101 ? response : new Response(response.body, { status: response.status, headers });
    } catch (e) {
      // The day's free allowance is used up, or something broke. The app asks again without a socket to find out.
      console.error(e);
      return new Response('Not now', { status: 503, headers });
    }
  },
} satisfies ExportedHandler<Env>;
