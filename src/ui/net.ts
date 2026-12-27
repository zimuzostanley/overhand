// The line to a friend's game. It comes back by itself after a lost signal, a
// locked phone or a reload, and always starts from the whole game as it stands.
import { ELSEWHERE, OUTDATED, SPEAKS, type Answer, type Ask } from '../core/room.ts';
import { batch, onCleanup, signal } from './dom.ts';

/** What stands between you and the game, if anything. */
export type Line = 'opening' | 'open' | 'lost' | 'full' | 'elsewhere' | 'outdated';

const SERVER = location.hostname === 'localhost' ? 'localhost:8788' : 'overhand-rooms.overboard.workers.dev';
const secure = location.hostname === 'localhost' ? '' : 's';

const PING = 20_000;
/** A line that hasn't answered by then is dead, whatever the phone thinks. */
const PONG = 6000;
/** A phone cuts a hidden page off without telling anyone. Hanging up first lets the other player know. */
const HIDDEN_FOR = 5000;
const RETRIES = [0, 500, 1000, 2000, 4000, 8000];

export interface Connection {
  readonly line: () => Line;
  readonly answer: () => Answer | undefined;
  send(ask: Ask): void;
  /** Takes the game back from another tab. */
  take(): void;
}

/** For as long as the screen it's called from is open. `hello` is what to say each time it connects. */
export function connect(room: string, hello: () => Ask): Connection {
  const line = signal<Line>('opening');
  const answer = signal<Answer | undefined>(undefined);
  let ws: WebSocket | undefined;
  let tries = 0;
  let retry = 0;
  let beat = 0;
  let silence = 0;
  let hiding = 0;
  let closed = false;
  let beats = 0;

  /** Nothing to come back for until someone taps. */
  const parted = () => line.peek() === 'elsewhere' || line.peek() === 'outdated';
  const drop = () => {
    clearInterval(beat);
    clearTimeout(silence);
    const old = ws;
    ws = undefined;
    old?.close();
  };
  const ping = () => {
    if (ws?.readyState !== WebSocket.OPEN) return;
    // The other player's phone may have gone quiet without saying so. The server knows, when it's asked.
    if (++beats % 3 === 0) ws.send(JSON.stringify({ t: 'look' } satisfies Ask));
    ws.send('ping');
    clearTimeout(silence);
    silence = window.setTimeout(again, PONG);
  };
  /** Whether it's the day's limit and not the connection: the server answers, but won't open a game. */
  const why = async () => {
    const at = `http${secure}://${SERVER}/room/${room}`;
    try {
      const { status } = await fetch(at);
      return status === 503;
    } catch {
      // Over the limit, the reply can't be read, but there is one.
      return fetch(at, { mode: 'no-cors' }).then(() => true, () => false);
    }
  };
  function again(): void {
    drop();
    clearTimeout(retry);
    if (closed || parted()) return;
    if (line.peek() !== 'full') line.set(answer.peek() ? 'lost' : 'opening');
    if (document.visibilityState === 'hidden' && phone) return;
    retry = window.setTimeout(open, RETRIES[Math.min(tries, RETRIES.length - 1)]);
    if (++tries === 4) {
      void why().then((full) => {
        if (closed || line.peek() === 'open' || parted()) return;
        line.set(full ? 'full' : 'lost');
      });
    }
  }
  function open(): void {
    drop();
    const mine = new WebSocket(`ws${secure}://${SERVER}/room/${room}?v=${SPEAKS}`);
    ws = mine;
    silence = window.setTimeout(again, PONG * 2);
    mine.onopen = () => {
      mine.send(JSON.stringify(hello()));
      // Steady, however much else is said: it's how the others know you're here.
      beat = window.setInterval(ping, PING);
    };
    mine.onmessage = (e: MessageEvent<string>) => {
      if (ws !== mine) return;
      clearTimeout(silence);
      if (e.data === 'pong') return;
      tries = 0;
      batch(() => {
        line.set('open');
        answer.set(JSON.parse(e.data) as Answer);
      });
    };
    mine.onclose = (e) => {
      if (ws !== mine) return;
      if (e.code === ELSEWHERE) line.set('elsewhere');
      if (e.code === OUTDATED) line.set('outdated');
      again();
    };
  }

  const phone = matchMedia('(pointer: coarse)').matches;
  const seen = () => {
    clearTimeout(hiding);
    if (document.visibilityState === 'hidden') {
      if (phone) hiding = window.setTimeout(drop, HIDDEN_FOR);
    } else back();
  };
  /** Something changed, so don't sit out the wait. */
  const back = () => {
    if (parted()) return;
    if (ws?.readyState === WebSocket.OPEN) {
      // Asking also tells the others you're back.
      ws.send(JSON.stringify({ t: 'look' } satisfies Ask));
      return ping();
    }
    tries = 0;
    open();
  };
  document.addEventListener('visibilitychange', seen);
  addEventListener('online', back);
  addEventListener('pageshow', seen);
  onCleanup(() => {
    closed = true;
    clearTimeout(retry);
    clearTimeout(hiding);
    drop();
    document.removeEventListener('visibilitychange', seen);
    removeEventListener('online', back);
    removeEventListener('pageshow', seen);
  });
  open();

  return {
    line,
    answer,
    send(ask) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(ask));
      else back();
    },
    take() {
      tries = 0;
      line.set('opening');
      open();
    },
  };
}
