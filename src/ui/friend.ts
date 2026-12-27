// Playing with friends, each on their own phone.
import { encode } from 'uqr';
import { parse } from '../core/cards.ts';
import type { Action } from '../core/hand.ts';
import type { Judgement } from '../core/judge.ts';
import { fair } from '../core/random.ts';
import { chipsIn, finished as isFinished, MOST, nameOf, ROOM_ID, stakeFor, type Answer, type Dealt, type Person, type View } from '../core/room.ts';
import { stayAwake } from './awake.ts';
import { cardRow } from './cards.ts';
import { ask, yourTurns } from './coach.ts';
import { batch, computed, effect, h, onCleanup, signal, untracked, type Child, type Signal } from './dom.ts';
import { arrivals, felt } from './felt.ts';
import { helpers } from './help.ts';
import { boardOf, handAt, hands, isYou, keep, YOU, type Round } from './history.ts';
import { connect, type Connection } from './net.ts';
import { noteFor } from './notes.ts';
import { change, settings, type Friendly } from './settings.ts';
import { acts, buttonBar, details, drawLine, flipRanking, holding, outcome, ranking, runOut, since, sizer, startLine, story, watching, yourTurn } from './table.ts';
import { choice, iconButton, iconLink, primary, quiet } from './widgets.ts';

/** Without the ones that look alike. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
/** Short of this, a lost connection isn't worth mentioning. */
const BLINK = 1500;
const LONG = 10_000;
/** A glance at another app isn't leaving. */
const GLANCE = 10_000;
/** With two, how long someone's away before you're offered a way out. */
const PATIENCE = 30_000;

/** This device's own key. It says which seat is yours, and nobody else ever sees it. */
function key(): string {
  const { key: mine } = settings.peek();
  if (mine) return mine;
  const made = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  change({ key: made });
  return made;
}

type Seated = Extract<Answer, { t: 'room' }>;

const and = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

const roundOf = (room: string, d: Dealt, people: readonly Person[]): Round => ({
  id: `${room}-${d.id}`,
  players: d.who.slice(1).map(() => 'friend' as const),
  names: d.who.map((p) => people[p]?.name ?? 'Friend'),
  start: d.start,
  actions: d.actions,
  ...(d.who[0] === 0 ? {} : { watching: true as const }),
});

/** One line for the home screen: how the game stands. */
function lineOf(view: View): string {
  const { deal: d, people, size } = view;
  if (!d) return size - people.length === 1 ? 'Waiting for 1 more' : `Waiting for ${size - people.length} more`;
  if (isFinished(d)) return 'Ready for another match';
  if (d.who[0] !== 0) return 'You’re out until the next match';
  const hand = handAt(roundOf('', d, people));
  return `Hand ${d.count}. You have ${(hand.over ? hand.finalStacks() : hand.stacks)[YOU]} of ${d.start.stacks.reduce((x, y) => x + y)} chips`;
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

/** What to be called. It's kept, so it's only typed once. Enter does what the button does. */
function naming(name: Signal<string>, done: () => void): Child {
  const input: HTMLInputElement = h('input', { id: 'name', class: 'name', type: 'text', value: name.peek(), maxlength: 12, autocomplete: 'given-name', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'go', oninput: () => name.set(input.value), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') done(); } });
  return h('div', { class: 'field' }, h('label', { class: 'field-label', for: 'name' }, 'Your name'), input, () => (name().trim() && !nameOf(name()) ? h('p', { class: 'note' }, 'That one’s taken by the app. Try another.') : null));
}

/** Who you are and how many are playing. The rest happens by itself. */
function create(): Child {
  const name = signal(settings.peek().name ?? '');
  const size = signal('2');
  const ok = () => nameOf(name()) !== undefined;
  const make = () => {
    const mine = nameOf(name.peek());
    if (!mine) return;
    const room = Array.from({ length: 10 }, () => LETTERS[Math.floor(fair() * LETTERS.length)]).join('');
    change({ name: mine, friend: { room, making: true, size: Number(size.peek()), line: 'Waiting for your friends' } });
    location.replace(`#friend-${room}`);
  };
  const sizes = Array.from({ length: MOST - 1 }, (_, i) => String(i + 2));
  return h(
    'div',
    { class: 'page' },
    head('Play with friends'),
    h(
      'div',
      { class: 'group narrow' },
      naming(name, make),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'How many are playing?'), choice('How many are playing?', sizes.map((n) => [n, n] as const), size, (n) => size.set(n))),
      h('p', { class: 'note' }, () => (size() === '2' ? 'You and one friend, each on your own phone.' : `You and ${Number(size()) - 1} friends, each on your own phone.`)),
      h('div', null, primary('Make the game', make, () => !ok())),
    ),
  );
}

/** The link, and who's here so far. Everyone who's in sees it, so anyone can pass it on. */
function lobby(view: () => View, link: Connection, leave: () => void): Child {
  const address = location.href;
  const phone = matchMedia('(pointer: coarse)').matches;
  const share = phone && 'share' in navigator;
  const copied = signal<'yes' | 'no' | undefined>(undefined);
  const send = async () => {
    if (share) {
      // Closing the sheet without sending is no mistake.
      await navigator.share({ text: 'Play poker with me on Overhand', url: address }).catch(() => undefined);
      return;
    }
    copied.set(await navigator.clipboard.writeText(address).then(() => 'yes' as const, () => 'no' as const));
  };
  const two = view().size === 2;
  return h(
    'div',
    { class: 'page' },
    head('Play with friends'),
    h(
      'div',
      { class: 'invite' },
      square(address),
      h(
        'div',
        { class: 'group' },
        h('p', null, two ? 'Your friend scans this with their phone’s camera. If they’re somewhere else, send them the link.' : 'Your friends scan this with their phone’s camera. If they’re somewhere else, send them the link.'),
        h('div', null, primary(() => (share ? 'Send the link' : copied() === 'yes' ? 'Copied' : 'Copy the link'), () => void send())),
        () => (copied() === 'no' ? h('p', { class: 'link-text' }, address) : null),
        () => {
          const { people, size, host } = view();
          const left = size - people.length;
          return [
            h('ul', { class: 'guests', role: 'status' }, people.map((p, i) => h('li', null, i ? p.name : `${p.name} (you)`)), Array.from({ length: left }, () => h('li', { class: 'muted' }, 'Waiting…'))),
            h('p', { class: 'note' }, 'It starts by itself when everyone’s here.'),
            h('div', { class: 'actions' }, host && people.length > 1 ? quiet('forward', `Start with ${people.length}`, () => link.send({ t: 'start' })) : null, quiet('close', host ? 'Cancel this game' : 'Leave', leave)),
          ];
        },
      ),
    ),
  );
}

function invited({ host, size, started }: Extract<Answer, { t: 'free' }>, join: (name: string) => void): Child {
  const name = signal(settings.peek().name ?? '');
  const joining = signal(false);
  const go = () => {
    const mine = nameOf(name.peek());
    if (!mine || joining.peek()) return;
    joining.set(true);
    change({ name: mine });
    join(mine);
  };
  return h(
    'div',
    { class: 'page today' },
    h('div', { class: 'brand' }, h('span', { class: 'named' }, h('img', { src: './icon.svg', alt: '', width: 28, height: 28 }), 'Overhand')),
    h('div', { class: 'felt welcome', 'aria-hidden': 'true' }, cardRow(parse('As Kh Qd Jc Ts'))),
    h(
      'div',
      { class: 'group narrow' },
      h('h1', null, `${host} wants to play poker`),
      h('p', null, started ? 'They’ve already started. You can watch, and play from the next match.' : `${size === 2 ? 'Just the two of you' : `${size} of you`}, with ${stakeFor(size)} chips each. Whoever takes them all wins.`),
      naming(name, go),
      h('div', null, primary(started ? 'Sit down' : 'Deal me in', go, () => joining() || !nameOf(name()))),
      h('p', { class: 'note' }, 'New to poker? Tap Hint when it’s your turn.'),
    ),
  );
}

export function friendScreen(room: string): Child {
  if (!ROOM_ID.test(room)) {
    const { friend } = settings.peek();
    if (!friend) return create();
    // The address changes, and with it the screen.
    queueMicrotask(() => location.replace(`#friend-${friend.room}`));
    return null;
  }
  const mine = (): Friendly | undefined => (settings.peek().friend?.room === room ? settings.peek().friend : undefined);
  const link = connect(room, () => {
    const f = mine();
    return f?.making ? { t: 'make', key: key(), name: settings.peek().name ?? '', size: f.size } : { t: 'hello', key: key() };
  });
  /** What the screen is about. The game itself changes all the time, and the table keeps up by itself. */
  const what = computed(() => {
    const a = link.answer();
    const line = link.line();
    if (line === 'elsewhere' || line === 'outdated') return line;
    if (!a) return line;
    return a.t === 'room' ? (a.view.deal ? 'table' : 'lobby') : a.t;
  });
  let before: string | undefined;
  effect(() => {
    const now = what();
    // Everyone's here. Whoever's holding this phone may have put it down.
    if (before === 'lobby' && now === 'table') buzz();
    before = now;
  });
  effect(() => {
    const a = link.answer();
    if (!a) return;
    untracked(() => {
      if (a.t === 'room') {
        const next: Friendly = { room, size: a.view.size, line: lineOf(a.view) };
        if (JSON.stringify(next) !== JSON.stringify(settings.peek().friend)) change({ friend: next });
      } else if ((a.t === 'ended' || a.t === 'gone') && mine()) change({ friend: undefined });
    });
  });
  /** Gets up for good. */
  const leave = () => {
    link.send({ t: 'end' });
    change({ friend: undefined });
    location.hash = '#today';
  };
  const again = () => primary('Start a new game', go('#friend'));
  const computer = () => primary('Play the computer', go('#today'));
  return () => {
    switch (what()) {
      case 'opening':
      case 'open':
        return h('div', { class: 'page' }, head('Play with friends'), slow());
      case 'lobby': {
        let latest = untracked(link.answer) as Seated;
        return untracked(() => lobby(computed(() => {
          const a = link.answer();
          return (a?.t === 'room' ? (latest = a) : latest).view;
        }), link, leave));
      }
      case 'free':
        return untracked(() => invited(link.answer() as Extract<Answer, { t: 'free' }>, (name) => link.send({ t: 'join', key: key(), name })));
      case 'table':
        return table(room, link, leave);
      case 'elsewhere':
        return notice('This game is open in another tab', null, primary('Play here', () => link.take()));
      case 'outdated':
        return notice('Overhand has been updated', h('p', null, 'Load it again to carry on. Your game is kept.'), primary('Load again', () => location.reload()));
      case 'full':
        return link.answer()?.t === 'full'
          ? notice('This game is full', h('p', null, 'If you’re one of the players, open the link in the same browser as before.'), computer())
          : notice('Too many games today', h('p', null, 'Friend games open again tomorrow.'), computer());
      case 'ended':
        return notice('This game has ended', h('p', null, 'It was ended by one of the players.'), again());
      case 'gone':
        return notice('This game is over', h('p', null, 'A link stops working a day after the last move.'), again());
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

function table(room: string, link: Connection, leave: () => void): Child {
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
    return untracked(() => roundOf(room, view().deal as Dealt, view().people));
  });
  const hand = computed(() => handAt(round()));
  const down = computed(() => link.line() !== 'open');
  const lost = lasting(down, BLINK);
  const longLost = lasting(down, LONG);
  /** Everyone who isn't connected, by place. A string, so that it only changes when they do. */
  const absent = computed(() => (down() ? '' : seated().here.flatMap((here, p) => (here || !p ? [] : [p])).join()));
  const settled = lasting(() => absent() !== '', GLANCE);
  const longAway = lasting(() => absent() !== '', PATIENCE);
  const away = computed(() => (settled() ? absent() : ''));
  const gone = (place: number): boolean => away().split(',').includes(String(place));
  const nameOfPlace = (place: number): string => view().people[place]?.name ?? '';
  const two = (): boolean => view().people.length === 2;
  /** Whether it's your turn to do something. */
  const yours = (): boolean => hand().toAct === YOU && !round().watching;
  const dealt = signal<number | undefined>(undefined);
  const looking = signal(false);
  const sizing = signal(false);
  const advice = signal<Judgement | undefined>(undefined);
  /** What's been tapped and not heard back about. */
  const sent = signal<string | undefined>(undefined);
  const note = computed(() => {
    const now = hand();
    return now.over || !yours() ? undefined : noteFor(now, settings().told);
  });
  const helper = helpers({ sizing, note });
  const arrived = arrivals();
  let stop: (() => void) | undefined;
  let left = false;
  let last: Round | undefined;
  onCleanup(() => {
    left = true;
    stop?.();
  });

  /** Kept with your other hands, with the coach's view of your choices. */
  const store = async (r: Round) => {
    if (r.watching || hands.peek().some((p) => p.id === r.id)) return;
    // What was done for you while you were away isn't yours to learn from.
    const auto = untracked(view).deal?.auto ?? [];
    const turns = yourTurns(r).filter((i) => !auto.includes(i));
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
          dealt.set(last && now.showdown && !r.actions.length ? 0 : undefined);
          if (dealt.peek() !== undefined) stop = runOut(dealt);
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
      if (!yours()) return;
      buzz();
      void ask(r, r.actions.length).then((j) => {
        if (!left && round() === r) advice.set(j);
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
  // A tap that was lost along the way can be made again.
  effect(() => {
    if (down()) sent.set(undefined);
  });

  const look = () => flipRanking(looking);
  const finished = (): boolean => { round(); return untracked(() => isFinished(view().deal as Dealt)); };
  /** Whoever the next hand is waiting for, besides you. */
  const others = (): Person[] => {
    const { people, deal: d } = view();
    const left = d ? chipsIn(d, people.length) : [];
    return people.filter((p, i) => i && !p.ready && !p.skipped && (finished() || left[i]));
  };
  const out = (): boolean => !finished() && (round().watching || (hand().over && !hand().finalStacks()[YOU]));

  const trouble = (): Child => {
    if (link.line() === 'full') return h('p', { role: 'status' }, 'Friend games are full for today. Yours is kept, and carries on tomorrow.');
    if (longLost()) return h('p', { role: 'status' }, 'No connection. Your game is kept.');
    if (lost()) return h('p', { class: 'muted', role: 'status' }, 'Connecting again…');
    return null;
  };
  /** Someone's gone, and it matters. Kept below everything on your turn, so that nothing moves under your finger. */
  const missing = (): Child => {
    if (!away()) return null;
    const people = view().people;
    if (two()) return [h('p', { role: 'status' }, `${nameOfPlace(1)} is away. The game waits for them.`), longAway() ? h('div', { class: 'actions' }, quiet('close', 'End this game', leave)) : null];
    if (away().split(',').length === people.length - 1) return h('p', { role: 'status' }, 'Everyone else is away. The game waits for them.');
    const now = hand();
    const holding = now.over ? people.flatMap((p, i) => (gone(i) && others().includes(p) ? [i] : [])) : [view().deal?.who[now.toAct] ?? -1].filter((p) => p > 0 && gone(p));
    return holding.length ? h('p', { role: 'status' }, `${and(holding.map(nameOfPlace))} ${holding.length > 1 ? 'are' : 'is'} away. The game goes on without them in a moment.`) : null;
  };

  const over = (r: Round): Child => {
    const lines = details(r).join(' ');
    if (!finished()) return [h('h2', null, outcome(r)), lines ? h('p', null, lines) : null];
    const winner = hand().finalStacks().findIndex(Boolean);
    const { people } = view();
    const title = isYou(r, winner) ? (two() ? `You beat ${nameOfPlace(1)}!` : 'You beat everyone!') : `${r.names?.[winner]} has all the chips`;
    return [h('h2', null, title), h('p', null, `${outcome(r)}. ${lines}`), h('p', { class: 'tally' }, `Matches won: ${people.map((p, i) => `${i ? p.name : 'you'} ${p.won}`).join(', ')}.`)];
  };

  const panel = (): Child => {
    const now = hand();
    const r = round();
    const n = dealt();
    if (looking()) return ranking(now, boardOf(r).slice(0, n), look);
    if (n !== undefined) return watching(r, n);
    const sitting = (): Child => (out() ? h('p', { class: 'muted' }, 'You’re out until the next match. You can watch.') : null);
    if (now.over) return h('div', { class: 'stack' }, over(r), sitting, () => (!view().people[0]?.ready && !out() && !others().length ? h('p', { class: 'muted', role: 'status' }, two() ? `${nameOfPlace(1)} is ready.` : 'Everyone else is ready.') : null), trouble, missing);
    const lines = story(r);
    if (!yours()) return h('div', { class: 'stack' }, h('p', { class: 'story' }, lines.length ? lines.slice(-3).map((l) => h('span', null, l)) : h('span', null, 'New hand.')), h('p', { class: 'muted' }, () => (lost() ? null : `${r.names?.[now.toAct]}’s turn.`)), sitting, trouble, missing);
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
      const waiting = () => out() || Boolean(view().people[0]?.ready);
      const label = () => {
        if (!waiting()) return finished() ? 'Play again' : 'Next hand';
        const names = others();
        return names.length > 2 ? `Waiting for ${names.length} others` : `Waiting for ${and(names.map((p) => p.name))}`;
      };
      return [finished() ? quiet('close', two() || view().host ? 'End this game' : 'Leave', leave) : null, primary(label, next, () => waiting() || down())];
    }
    if (!yours()) return null;
    const off = () => down() || Boolean(sent());
    if (sizing()) return sizer(now, choose, () => sizing.set(false), off);
    return acts(now, off, choose, raise);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return batch(() => { sizing.set(false); looking.set(false); });
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || sizing.peek() || looking.peek() || dealt.peek() !== undefined) return;
    const now = untracked(hand);
    const turn = untracked(yours);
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
    document.title = document.visibilityState === 'hidden' && untracked(yours) ? 'Your turn, Overhand' : title;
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
      const out = felt({ round: r, fresh: first ? fresh : 0, paid: first ? paid : 0, dealt: n, made: r.watching ? undefined : helper.made(now), away: (view().deal?.who ?? []).flatMap((p, i) => (p && (gone(p) || view().people[p]?.skipped) ? [i] : [])) });
      first = false;
      return out;
    };
  };
  const spoken = (): string => {
    const now = hand();
    if (dealt() !== undefined) return 'All in. The cards are being dealt.';
    if (now.over) return `${outcome(round())}.`;
    return yours() ? yourTurn(round()) : '';
  };
  return h(
    'div',
    { class: 'study play' },
    h('div', { class: 'study-head' }, h('div', { class: 'bar-top' }, iconLink('back', 'Leave the table', '#today'), h('h1', null, () => (two() ? `You and ${nameOfPlace(1)}` : `You and ${view().people.length - 1} friends`)), h('span', { class: 'count' }, () => `Hand ${view().deal?.count}`), iconButton('order', 'What beats what', look, looking))),
    h('div', { class: 'study-board' }, board),
    h('div', { class: 'study-side' }, panel),
    buttonBar(buttons, () => { round(); sizing(); looking(); dealt(); }),
    h('p', { class: 'unseen', 'aria-live': 'polite' }, spoken),
  );
}
