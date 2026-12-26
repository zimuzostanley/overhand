// Playing a friend, each on their own phone.
import { encode } from 'uqr';
import { parse } from '../core/cards.ts';
import { DUEL, type Action } from '../core/hand.ts';
import type { Judgement } from '../core/judge.ts';
import { fair } from '../core/random.ts';
import { ROOM_ID, type Answer, type Dealt, type View } from '../core/room.ts';
import { stayAwake } from './awake.ts';
import { cardRow } from './cards.ts';
import { ask, yourTurns } from './coach.ts';
import { batch, computed, effect, h, onCleanup, signal, untracked, type Child } from './dom.ts';
import { arrivals, felt } from './felt.ts';
import { helpers } from './help.ts';
import { boardOf, handAt, hands, keep, YOU, type Round } from './history.ts';
import { connect, type Connection } from './net.ts';
import { noteFor } from './notes.ts';
import { change, settings, type Friendly } from './settings.ts';
import { acts, buttonBar, details, drawLine, flipRanking, holding, outcome, ranking, runOut, since, sizer, startLine, story, watching, yourTurn } from './table.ts';
import { iconButton, iconLink, primary, quiet } from './widgets.ts';

/** Without the ones that look alike. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
/** Short of this, a lost connection isn't worth mentioning. */
const BLINK = 1500;
const LONG = 10_000;
/** How long someone's away before you're offered a way out. */
const PATIENCE = 30_000;

/** This device's own key. It says which seat is yours, and nobody else ever sees it. */
function key(): string {
  const { key: mine } = settings.peek();
  if (mine) return mine;
  const made = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  change({ key: made });
  return made;
}

/** A new game, waiting for someone to join it. */
export function newGame(): void {
  const room = Array.from({ length: 10 }, () => LETTERS[Math.floor(fair() * LETTERS.length)]).join('');
  change({ friend: { room, making: true } });
  location.replace(`#friend-${room}`);
}

const roundOf = (room: string, d: Dealt): Round => ({ id: `${room}-${d.id}`, players: ['friend'], start: d.start, actions: d.actions });

/** One line for the home screen: how the game with your friend stands. */
export function friendLine(f: Friendly | undefined): string {
  if (!f) return 'Each on your own phone';
  if (!f.count) return 'Waiting for your friend';
  return f.chips === 0 || f.chips === DUEL * 2 ? 'Ready for another match' : `Hand ${f.count}. You have ${f.chips} of ${DUEL * 2} chips`;
}

/** The link as a square to point a camera at. Always dark on light, or some cameras can't read it. */
function square(link: string): SVGSVGElement {
  const { data, size } = encode(link, { border: 3 });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'qr');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'The link to this game, for a camera');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', data.flatMap((line, y) => line.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join(''));
  svg.append(path);
  return svg;
}

const go = (hash: string) => () => {
  location.hash = hash;
};
const head = (title: string): Child => h('div', { class: 'page-head settings-head' }, iconLink('back', 'Back', '#today'), h('h1', null, title));

/** One thing said, and one thing to do about it. */
const notice = (title: string, text: Child, button: Child): Child => h('div', { class: 'page' }, head('Play a friend'), h('div', { class: 'group narrow', role: 'status' }, h('h2', null, title), text, h('div', null, button)));

function invite(): Child {
  const link = location.href;
  const phone = matchMedia('(pointer: coarse)').matches;
  const share = phone && 'share' in navigator;
  const copied = signal<'yes' | 'no' | undefined>(undefined);
  const send = async () => {
    if (share) {
      // Closing the sheet without sending is no mistake.
      await navigator.share({ text: 'Play poker with me on Overhand', url: link }).catch(() => undefined);
      return;
    }
    copied.set(await navigator.clipboard.writeText(link).then(() => 'yes' as const, () => 'no' as const));
  };
  return h(
    'div',
    { class: 'page' },
    head('Play a friend'),
    h(
      'div',
      { class: 'invite' },
      square(link),
      h(
        'div',
        { class: 'group' },
        h('p', null, 'Your friend scans this with their phone’s camera. If they’re somewhere else, send them the link.'),
        h('div', null, primary(() => (share ? 'Send the link' : copied() === 'yes' ? 'Copied' : 'Copy the link'), () => void send())),
        () => (copied() === 'no' ? h('p', { class: 'link-text' }, link) : null),
        h('p', { class: 'muted waiting', role: 'status' }, 'Waiting for your friend…'),
      ),
    ),
  );
}

function invited(join: () => void): Child {
  const joining = signal(false);
  return h(
    'div',
    { class: 'page today' },
    h('div', { class: 'brand' }, h('span', { class: 'named' }, h('img', { src: './icon.svg', alt: '', width: 28, height: 28 }), 'Overhand')),
    h('div', { class: 'felt welcome', 'aria-hidden': 'true' }, cardRow(parse('As Kh Qd Jc Ts'))),
    h('div', { class: 'group' }, h('h1', null, 'Your friend wants to play poker'), h('p', null, `Just the two of you, with ${DUEL} chips each. Whoever takes them all wins.`), h('p', { class: 'note' }, 'New to poker? Tap Hint when it’s your turn.'), h('div', null, primary('Deal me in', () => { joining.set(true); join(); }, joining))),
  );
}

export function friendScreen(room: string): Child {
  if (!ROOM_ID.test(room)) {
    const { friend } = settings.peek();
    // The address changes, and with it the screen.
    queueMicrotask(friend ? () => location.replace(`#friend-${friend.room}`) : newGame);
    return null;
  }
  const mine = (): Friendly | undefined => (settings.peek().friend?.room === room ? settings.peek().friend : undefined);
  const link = connect(room, () => ({ t: mine()?.making ? 'make' : 'hello', key: key() }));
  /** What the screen is about. The game itself changes all the time, and the table keeps up by itself. */
  const what = computed(() => {
    const a = link.answer();
    if (link.line() === 'elsewhere') return 'elsewhere';
    if (!a) return link.line() === 'opening' ? 'opening' : link.line();
    return a.t === 'room' ? (a.view.deal ? 'table' : 'invite') : a.t;
  });
  let before: string | undefined;
  effect(() => {
    const now = what();
    // They're here. Whoever's holding this phone may have put it down.
    if (before === 'invite' && now === 'table') buzz();
    before = now;
  });
  effect(() => {
    const a = link.answer();
    if (!a) return;
    untracked(() => {
      if (a.t === 'room') {
        const { deal } = a.view;
        const hand = deal && handAt(roundOf(room, deal));
        const next: Friendly = { room, ...(deal && hand ? { count: deal.count, chips: (hand.over ? hand.finalStacks() : hand.stacks)[YOU] as number } : {}) };
        if (JSON.stringify(next) !== JSON.stringify(settings.peek().friend)) change({ friend: next });
      } else if ((a.t === 'ended' || a.t === 'gone') && mine()) change({ friend: undefined });
    });
  });
  const computer = () => primary('Play the computer', go('#today'));
  return () => {
    switch (what()) {
      case 'opening':
        return h('div', { class: 'page' }, head('Play a friend'), slow());
      case 'invite':
        return invite();
      case 'free':
        return invited(() => link.send({ t: 'join', key: key() }));
      case 'table':
        return table(room, link);
      case 'elsewhere':
        return notice('This game is open in another tab', null, primary('Play here', () => link.take()));
      case 'full':
        return link.answer()?.t === 'full'
          ? notice('This game already has two players', h('p', null, 'If one of them is you, open the link in the same browser as before.'), computer())
          : notice('Too many games today', h('p', null, 'Friend games open again tomorrow.'), computer());
      case 'ended':
        return notice('This game has ended', h('p', null, 'One of you ended it.'), primary('Start a new game', newGame));
      case 'gone':
        return notice('This game is over', h('p', null, 'A link stops working a day after the last move.'), primary('Start a new game', newGame));
      default:
        return notice('No connection', h('p', null, 'It’ll carry on as soon as you’re back online.'), computer());
    }
  };
}

/** Says nothing unless there's a wait. */
function slow(): Child {
  const shown = signal(false);
  const timer = setTimeout(() => shown.set(true), BLINK);
  onCleanup(() => clearTimeout(timer));
  return () => (shown() ? h('p', { class: 'muted', role: 'status' }, 'Connecting…') : null);
}

const buzz = (): void => {
  if (document.visibilityState === 'visible' && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(60);
};

/** True once `test` has held for `ms`. */
function lasting(test: () => boolean, ms: number): () => boolean {
  const out = signal(false);
  effect(() => {
    if (!test()) return out.set(false);
    const timer = setTimeout(() => out.set(true), ms);
    onCleanup(() => clearTimeout(timer));
  });
  return out;
}

type Seated = Extract<Answer, { t: 'room' }>;

function table(room: string, link: Connection): Child {
  // The last word on the game, for the moment between its ending and this screen closing.
  let latest = untracked(link.answer) as Seated;
  const seated = computed<Seated>(() => {
    const a = link.answer();
    return a?.t === 'room' && a.view.deal ? (latest = a) : latest;
  });
  const view = (): View => seated().view;
  /** Changes only when something happens in the game, and not when someone comes or goes. */
  const at = computed(() => `${view().deal?.id}-${view().deal?.actions.length}`);
  const round = computed<Round>(() => {
    at();
    return untracked(() => roundOf(room, view().deal as Dealt));
  });
  const hand = computed(() => handAt(round()));
  const down = computed(() => link.line() !== 'open');
  const lost = lasting(down, BLINK);
  const longLost = lasting(down, LONG);
  const away = lasting(() => !down() && !seated().here, BLINK);
  const longAway = lasting(() => !down() && !seated().here, PATIENCE);
  const dealt = signal<number | undefined>(undefined);
  const looking = signal(false);
  const sizing = signal(false);
  const advice = signal<Judgement | undefined>(undefined);
  /** What's been tapped and not heard back about. */
  const sent = signal<string | undefined>(undefined);
  const note = computed(() => {
    const now = hand();
    return now.over || now.toAct !== YOU ? undefined : noteFor(now, settings().told);
  });
  const helper = helpers({ sizing, note });
  const arrived = arrivals();
  let stop: (() => void) | undefined;
  let gone = false;
  let last: Round | undefined;
  onCleanup(() => {
    gone = true;
    stop?.();
  });

  /** Kept with your other hands, with the coach's view of your choices. */
  const store = async (r: Round) => {
    if (hands.peek().some((p) => p.id === r.id)) return;
    const turns = yourTurns(r);
    const judged = await Promise.all(turns.map((i) => ask(r, i, r.actions[i])));
    if (hands.peek().some((p) => p.id === r.id)) return;
    keep({ ...r, at: Date.now(), judged: Object.fromEntries(turns.map((i, k) => [i, judged[k] as Judgement])), looked: false });
  };

  effect(() => {
    const r = round();
    untracked(() => {
      const now = hand();
      batch(() => {
        helper.close();
        sizing.set(false);
        sent.set(undefined);
        advice.set(undefined);
        if (last?.id !== r.id) {
          arrived.clear();
          stop?.();
          dealt.set(undefined);
          looking.set(false);
        } else if (now.showdown && r.actions.length > last.actions.length) {
          const seen = boardOf(last).length;
          if (seen < 5) {
            dealt.set(seen);
            stop = runOut(dealt);
          }
        }
      });
      last = r;
      document.querySelector('main')?.scrollTo({ top: 0 });
      if (now.over) return void store(r);
      if (now.toAct !== YOU) return;
      buzz();
      void ask(r, r.actions.length).then((j) => {
        if (!gone && round() === r) advice.set(j);
      });
    });
  });

  const choose = (action: Action) => {
    const { deal } = untracked(view);
    const n = untracked(note);
    if (!deal || sent.peek() || down()) return;
    if (n) change({ told: [...settings.peek().told.filter((id) => id !== n.id), n.id] });
    sent.set('act');
    link.send({ t: 'act', id: deal.id, at: deal.actions.length, action });
  };
  const next = () => {
    const { deal } = untracked(view);
    if (deal) link.send({ t: 'ready', id: deal.id });
  };
  const end = () => {
    link.send({ t: 'end' });
    change({ friend: undefined });
    location.hash = '#today';
  };
  // A tap that was lost along the way can be made again.
  effect(() => {
    if (down()) sent.set(undefined);
  });

  const look = () => flipRanking(looking);
  const finished = (): boolean => hand().over && hand().finalStacks().includes(0);

  const trouble = (): Child => {
    if (link.line() === 'full') return h('p', { role: 'status' }, 'Friend games are full for today. Yours is kept, and carries on tomorrow.');
    if (longLost()) return h('p', { role: 'status' }, 'No connection. Your game is kept.');
    if (lost()) return h('p', { class: 'muted', role: 'status' }, 'Connecting again…');
    return null;
  };
  /** They're gone for now. Kept below everything on your turn, so that nothing moves under your finger. */
  const missing = (): Child =>
    away() ? [h('p', { role: 'status' }, 'Your friend is away. The game waits for them.'), longAway() ? h('div', { class: 'actions' }, quiet('close', 'End this game', end)) : null] : null;

  const over = (r: Round): Child => {
    const lines = details(r).join(' ');
    if (!finished()) return [h('h2', null, outcome(r)), lines ? h('p', null, lines) : null];
    const won = (hand().finalStacks()[YOU] as number) > 0;
    const [you, them] = view().won;
    return [h('h2', null, won ? 'You beat your friend!' : 'Your friend has all your chips'), h('p', null, `${outcome(r)}. ${lines}`), h('p', { class: 'tally' }, `Matches won: you ${you}, your friend ${them}.`)];
  };

  const panel = (): Child => {
    const now = hand();
    const r = round();
    const n = dealt();
    if (looking()) return ranking(now, boardOf(r).slice(0, n), look);
    if (n !== undefined) return watching(r, n);
    if (now.over) return h('div', { class: 'stack' }, over(r), () => (view().ready[1] ? h('p', { class: 'muted', role: 'status' }, 'Your friend is ready.') : null), trouble, missing);
    const lines = story(r);
    if (now.toAct !== YOU) return h('div', { class: 'stack' }, h('p', { class: 'story' }, lines.length ? lines.slice(-3).map((l) => h('span', null, l)) : h('span', null, 'New hand.')), h('p', { class: 'muted' }, () => (away() || lost() ? null : 'Your friend’s turn.')), trouble, missing);
    const j = advice();
    return h('div', { class: 'stack' }, trouble, since(lines), h('h2', null, `You have ${holding(now)}`), now.board.length ? null : h('p', null, startLine(now, j)), drawLine(now), helper.shown(now) ? helper.chance(now, j) : null, helper.buttons(now, r, j), missing);
  };

  const raise = () => {
    const now = hand();
    if (now.minRaise === now.maxRaise) choose(now.maxRaise);
    else sizing.set(true);
  };
  const buttons = (): Child => {
    const now = hand();
    if (looking() || dealt() !== undefined) return null;
    if (now.over) {
      const waiting = () => view().ready[YOU];
      return [finished() ? quiet('close', 'End this game', end) : null, primary(() => (waiting() ? 'Waiting for your friend' : finished() ? 'Play again' : 'Next hand'), next, () => waiting() || down())];
    }
    if (now.toAct !== YOU) return null;
    const off = () => down() || Boolean(sent());
    if (sizing()) return sizer(now, choose, () => sizing.set(false), off);
    return acts(now, off, choose, raise);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return batch(() => { sizing.set(false); looking.set(false); });
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || sizing.peek() || looking.peek() || dealt.peek() !== undefined) return;
    const now = untracked(hand);
    const turn = now.toAct === YOU;
    if (e.key === 'f' && turn && now.toCall) choose(-1);
    else if (e.key === 'c' && turn) choose(0);
    else if (e.key === 'r' && turn && now.canRaise) raise();
    else if (e.key === 'n' && now.over) next();
  };
  addEventListener('keydown', onKey);
  onCleanup(() => removeEventListener('keydown', onKey));
  stayAwake();

  // In another tab, the name of this one says when you're needed.
  const title = document.title;
  const retitle = () => {
    const now = untracked(hand);
    document.title = document.visibilityState === 'hidden' && now.toAct === YOU ? 'Your turn, Overhand' : title;
  };
  effect(() => {
    round();
    retitle();
  });
  document.addEventListener('visibilitychange', retitle);
  onCleanup(() => document.removeEventListener('visibilitychange', retitle));

  const board = () => {
    const r = round();
    const n = dealt();
    const { fresh, paid } = arrived.since(r, n);
    // Someone coming or going, or a hint, doesn't deal the cards again.
    let first = true;
    return () => {
      const now = hand();
      const out = felt({ round: r, fresh: first ? fresh : 0, paid: first ? paid : 0, dealt: n, made: helper.made(now), away: away() });
      first = false;
      return out;
    };
  };
  const spoken = (): string => {
    const now = hand();
    if (dealt() !== undefined) return 'All in. The cards are being dealt.';
    if (now.over) return `${outcome(round())}.`;
    return now.toAct === YOU ? yourTurn(round()) : '';
  };
  return h(
    'div',
    { class: 'study play' },
    h('div', { class: 'study-head' }, h('div', { class: 'bar-top' }, iconLink('back', 'Leave the table', '#today'), h('h1', null, 'You and a friend'), h('span', { class: 'count' }, () => `Hand ${view().deal?.count}`), iconButton('order', 'What beats what', look, looking))),
    h('div', { class: 'study-board' }, board),
    h('div', { class: 'study-side' }, panel),
    buttonBar(buttons, () => { round(); sizing(); looking(); dealt(); }),
    h('p', { class: 'unseen', 'aria-live': 'polite' }, spoken),
  );
}
