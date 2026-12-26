// The server for friend games: one small object for each pair of players. It
// shuffles, keeps the rules, and sends each player only what they may see.
// Between moves it sleeps with the connections still open.
import { DurableObject } from 'cloudflare:workers';
import { fair } from '../src/core/random.ts';
import { act, ELSEWHERE, join, KEY, open, other, ready, ROOM_ID, sideOf, viewOf, type Answer, type Ask, type Room, type Side } from '../src/core/room.ts';

interface Env {
  readonly TABLES: DurableObjectNamespace<Table>;
  readonly VISITS: RateLimit;
}

/** How long a game is kept after the last move. */
const KEPT = 24 * 60 * 60_000;
/** Longer than a sleeping tab goes between two pings. */
const SILENT = 100_000;
/** Longer than anything the app sends. */
const LONGEST = 200;

const ORIGINS = /^(https:\/\/([a-z0-9-]+\.)?overhandpoker\.pages\.dev|http:\/\/localhost:\d+)$/;

interface Saved {
  readonly room: Room | 'ended';
  readonly at: number;
}

interface Tag {
  readonly side: Side;
  readonly since: number;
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
    return ask.t === 'act' || ask.t === 'ready' || ask.t === 'end' || ask.t === 'look' ? ask : undefined;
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

  override fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('ok');
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  private get saved(): Saved | undefined {
    return this.ctx.storage.kv.get<Saved>('saved');
  }

  /** Written down before anyone hears of it. */
  private async save(room: Room | 'ended'): Promise<void> {
    this.ctx.storage.kv.put('saved', { room, at: Date.now() } satisfies Saved);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + KEPT);
  }

  private at(side: Side): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && (ws.deserializeAttachment() as Tag | null)?.side === side);
  }

  /** Connected, and heard from lately: a phone that loses its signal doesn't say goodbye. */
  private here(side: Side): boolean {
    return this.at(side).some((ws) => Date.now() - Math.max(this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0, (ws.deserializeAttachment() as Tag).since) < SILENT);
  }

  private show(room: Room, side: Side): void {
    const answer: Answer = { t: 'room', view: viewOf(room, side), here: this.here(other(side)) };
    for (const ws of this.at(side)) tell(ws, answer);
  }

  private showBoth(room: Room): void {
    this.show(room, 0);
    this.show(room, 1);
  }

  /** Takes a seat for this connection. The same player's older one is let go. */
  private sit(ws: WebSocket, side: Side): void {
    for (const old of this.at(side)) if (old !== ws) old.close(ELSEWHERE, 'elsewhere');
    ws.serializeAttachment({ side, since: Date.now() } satisfies Tag);
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const ask = parse(message);
    if (!ask) return ws.close(1008, 'not understood');
    const key = 'key' in ask ? await fingerprint(ask.key) : undefined;
    // Nothing below waits before it saves, so two messages can't both work from the same position.
    const room = this.saved?.room;
    if (room === 'ended') return tell(ws, { t: 'ended' });
    if (key !== undefined) return this.arrive(ws, ask.t, key, room);
    const side = (ws.deserializeAttachment() as Tag | null)?.side;
    if (!room || side === undefined) return tell(ws, { t: 'gone' });
    if (ask.t === 'end') {
      await this.save('ended');
      for (const s of this.ctx.getWebSockets()) tell(s, { t: 'ended' });
      return;
    }
    const next = ask.t === 'act' ? act(room, side, ask.id, ask.at, ask.action) : ask.t === 'ready' ? ready(room, side, ask.id, fair) : undefined;
    // A tap that came too late, or twice: show how things stand.
    if (!next) return this.show(room, side);
    await this.save(next);
    this.showBoth(next);
  }

  private async arrive(ws: WebSocket, how: Ask['t'], key: string, room: Room | undefined): Promise<void> {
    if (!room) {
      if (how !== 'make') return tell(ws, { t: 'gone' });
      const made = open(key);
      this.sit(ws, 0);
      await this.save(made);
      return this.show(made, 0);
    }
    const side = sideOf(room, key);
    if (side !== undefined) {
      this.sit(ws, side);
      return this.showBoth(room);
    }
    if (room.seats.length > 1) return tell(ws, { t: 'full' });
    const next = how === 'join' ? join(room, key, fair) : undefined;
    if (!next) return tell(ws, { t: 'free' });
    this.sit(ws, 1);
    await this.save(next);
    this.showBoth(next);
  }

  /** Lets the other player know. */
  private left(ws: WebSocket): void {
    const side = (ws.deserializeAttachment() as Tag | null)?.side;
    const room = this.saved?.room;
    if (side !== undefined && room && room !== 'ended') this.show(room, other(side));
  }

  override webSocketClose(ws: WebSocket): void {
    this.left(ws);
  }

  override webSocketError(ws: WebSocket): void {
    this.left(ws);
  }

  override async alarm(): Promise<void> {
    const at = this.saved?.at ?? 0;
    if (Date.now() < at + KEPT) return this.ctx.storage.setAlarm(at + KEPT);
    for (const ws of this.ctx.getWebSockets()) {
      tell(ws, { t: 'gone' });
      ws.close(1000, 'gone');
    }
    await this.ctx.storage.deleteAll();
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
