// The table you play at.
import { comboOf, DECK } from '../core/cards.ts';
import { everyones, kindOf, makers, score } from '../core/evaluate.ts';
import { actionLabel, against as odd, amountsMean, because, choices, doing, missedBluff, praise as praiseFor, standing } from '../core/explain.ts';
import { BIG_BLIND, blindAt, BUY_IN, CALL, FOLD, Hand, PREFLOP, type Action } from '../core/hand.ts';
import { verdict, type Judgement } from '../core/judge.ts';
import { OPENING, openingCards, openingMove, type Beat } from '../core/opening.ts';
import { decide, PLAYERS, type PlayerId } from '../core/players.ts';
import { draw, fair } from '../core/random.ts';
import { PREFLOP_RANK, strengths } from '../core/strength.ts';
import { stayAwake } from './awake.ts';
import { ask, yourTurns } from './coach.ts';
import { batch, computed, effect, h, onCleanup, signal, untracked, type Child } from './dom.ts';
import { felt } from './felt.ts';
import { boardOf, handAt, hands, keep, mistakesIn, netOf, playerAt, YOU, type Played, type Round } from './history.ts';
import { counting, odds } from './insight.ts';
import { noteFor, type Note } from './notes.ts';
import { change, settings, type Match, type Seats, type Session } from './settings.ts';
import { acts, buttonBar, details, drawLine, flipRanking, holding, outcome, ranking, since, sizer, startLine, story, watching, yourTurn } from './table.ts';
import { against, iconButton, iconLink, primary, quiet, showAnswer, toggle } from './widgets.ts';

const ORDER: Readonly<Record<Seats, readonly PlayerId[]>> = { 4: ['robin', 'noor', 'kit'], 6: ['robin', 'noor', 'kit', 'alex', 'sam'] };
/** One-on-one, easiest to read first. */
export const RIVALS: readonly PlayerId[] = ['robin', 'noor', 'kit', 'alex', 'sam'];
const PAUSE = 800;
const PAUSE_OUT = 350;
/** Between cards when everyone is all in, and nothing's left but to watch. */
const SUSPENSE = 1300;
const short = (chips: number): boolean => chips < BUY_IN / 4;
/** Anyone down to a quarter of what they sat down with buys back up. */
const topUp = (chips: number): number => (short(chips) ? BUY_IN : chips);

/** The next hand at the big table. */
function deal(before: Session | undefined): Session {
  const players = ORDER[settings.peek().seats];
  const same = before?.players.length === players.length ? before : undefined;
  const size = players.length + 1;
  const stacks = same ? handAt(same.round).finalStacks().map(topUp) : Array.from({ length: size }, () => BUY_IN);
  const button = same ? (same.button + 1) % size : Math.floor(fair() * size);
  return { players, button, count: (same?.count ?? 0) + 1, bought: same ? same.bought + (stacks[YOU] as number) - (handAt(same.round).finalStacks()[YOU] as number) : BUY_IN, round: { id: crypto.randomUUID(), players, start: { stacks, button, cards: draw(DECK, size * 2 + 5, fair) }, actions: [] } };
}

/** The next hand against one player. Your very first match opens with a few arranged ones. */
function dealDuel(who: PlayerId, before: Session | undefined): Session {
  const players = [who];
  const session = (count: number, button: number, stacks: readonly number[], warmup?: number): Session => ({
    players, button, count, bought: 0, ...(warmup === undefined ? {} : { warmup }),
    round: { id: crypto.randomUUID(), players, start: { stacks, button, blind: warmup === undefined ? blindAt(count) : BIG_BLIND, cards: warmup === undefined ? draw(DECK, 9, fair) : openingCards(warmup) }, actions: [] },
  });
  const even = [PLAYERS[who].chips, PLAYERS[who].chips];
  const arranged = (n: number) => session(n + 1, (OPENING[n] as (typeof OPENING)[number]).button, even, n);
  if (!before) return who === 'robin' && !settings.peek().matches.robin ? arranged(0) : session(1, Math.floor(fair() * 2), even);
  if (before.warmup !== undefined) return before.warmup + 1 < OPENING.length ? arranged(before.warmup + 1) : session(1, 1, even);
  const stacks = handAt(before.round).finalStacks();
  return stacks.includes(0) ? session(1, 1 - before.button, even) : session(before.count + 1, 1 - before.button, stacks);
}

/** One-on-one, the cards that were folded are turned up too. A real game wouldn't show you. */
function reveal(r: Round): string | undefined {
  const hand = handAt(r);
  if (hand.size !== 2 || hand.showdown) return undefined;
  const board = boardOf(r);
  const name = playerAt(r, 1).name;
  const all = board.length ? score([...hand.hole(1), ...board]) : 0;
  const theirs = kindOf(all) && everyones(all, hand.hole(1)) ? 'only what’s in the middle' : holding(hand, 1, board);
  const value = (seat: number) => (board.length ? score([...hand.hole(seat), ...board]) : (PREFLOP_RANK[comboOf(...hand.hole(seat))] as number));
  const [me, them] = [value(YOU), value(1)];
  if (hand.folded[YOU]) return `${name} had ${theirs}. ${them > me ? 'You were behind.' : them < me ? 'You were ahead, but you couldn’t know that.' : 'You were level.'}`;
  return `${name} had ${theirs}${them > me ? ', and folded the better hand!' : '.'}`;
}

/** No choice in it that was even slightly off. */
function clean(p: Played): boolean {
  return Object.entries(p.judged).every(([at, j]) => {
    const action = p.actions[Number(at)] as Action;
    const v = verdict(j, action);
    return !v.oversized && Math.sign(v.best.action) === Math.sign(action);
  });
}

/** You were ahead, didn't bet, and the next cards beat you: what a free card costs. */
function gaveAway(p: Played): string | undefined {
  const hand = handAt(p);
  if (hand.size !== 2 || !hand.showdown) return undefined;
  const end = hand.scores();
  if ((end[YOU] as number) >= (end[1] as number)) return undefined;
  const at = p.actions.findLastIndex((a, i) => {
    const then = handAt(p, i);
    const j = p.judged[i];
    if (!j || a !== CALL || then.toCall || then.board.length < 3 || then.board.length > 4) return false;
    const [me, them] = [0, 1].map((s) => score([...then.hole(s), ...then.board])) as [number, number];
    return me > them && j.best > 0 && verdict(j, a).mistake;
  });
  return at < 0 ? undefined : `You were ahead when you checked. That let ${playerAt(p, 1).name} see another card for free.`;
}

/** Your bluff, called one-on-one: the one moment that shows who not to bluff. */
function caught(r: Round): string | undefined {
  const hand = handAt(r);
  if (hand.size !== 2 || !hand.showdown || kindOf(hand.scores()[YOU] as number) > 0 || (hand.finalStacks()[YOU] as number) >= (r.start.stacks[YOU] as number)) return undefined;
  const at = r.actions.findLastIndex((_, i) => handAt(r, i).toAct === YOU);
  const { board } = handAt(r, at);
  return (r.actions[at] as number) > 0 && board.length ? `Your bluff got called. ${playerAt(r, 1).about}` : undefined;
}

/** Whether how someone plays is a reason for the coach's choice, and not an argument against it. */
function speaksFor(who: PlayerId, hand: Hand, best: Action, taken: Action): boolean {
  if (who === 'robin') return best > 0 || (taken > 0 && !hand.toCall);
  if (who === 'noor') return best === FOLD;
  if (who === 'kit') return hand.toCall > 0 && best === CALL && taken === FOLD;
  return false;
}

/** `who` for a one-on-one match; left out, the big table. */
export function playScreen(who?: PlayerId): Child {
  const match = (): Match => (who && settings.peek().matches[who]) || { won: 0, lost: 0 };
  const table = settings.peek().session;
  const start = who ? (match().session ?? dealDuel(who, undefined)) : table && table.players.length === ORDER[settings.peek().seats].length ? table : deal(table);
  const rivalName = who && PLAYERS[who].name;
  const session = signal<Session>(start);
  const round = computed(() => session().round);
  const hand = computed(() => handAt(round()));
  const current = () => handAt(session.peek().round);
  const coached = settings.peek().coach === 'on';
  /** What you've asked to see this turn. */
  const asked = signal<'hint' | 'info' | 'buttons' | undefined>(undefined);
  /** Whether you've asked to have the cards counted. */
  const working = signal(false);
  const sizing = signal(false);
  /** Whether being shy with a good hand has been stopped in this match. After that it's only mentioned. */
  let reminded = false;
  /** Praise already given. Hearing it again teaches nothing. */
  const heard = new Set<string>();
  /** You've folded and would rather have the next hand. */
  let hurry = false;
  /** All in and cards still to come: how many are out. */
  const dealt = signal<number | undefined>(undefined);
  const looking = signal(false);
  /** How far through a warm-up hand's explanation you are, this turn. */
  const step = signal(0);
  const about = signal<number | undefined>(undefined);
  const advice = signal<Judgement | undefined>(undefined);
  /** The coach is checking a choice; nothing else can be pressed. */
  const checking = signal(false);
  /** A choice the coach stopped, not played yet. */
  const stopped = signal<{ readonly action: Action; readonly j: Judgement } | undefined>(undefined);
  /** What was right about your last choice. */
  const praise = signal<{ readonly text: string; readonly good: boolean } | undefined>(undefined);
  /** Whether you went ahead with a bad one this hand. */
  const insisted = signal(false);
  const result = signal<Played | undefined>(undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  let shownBoard = 0;
  let shownPot = 0;
  onCleanup(() => {
    gone = true;
    clearTimeout(timer);
  });

  const save = (next: Session) => change(who ? { matches: { ...settings.peek().matches, [who]: { ...match(), session: next } } } : { session: next });
  const set = (next: Session) => {
    session.set(next);
    save(next);
  };
  const act = (action: Action) => {
    const s = session.peek();
    batch(() => {
      asked.set(undefined);
      working.set(false);
      sizing.set(false);
      stopped.set(undefined);
      advice.set(undefined);
      step.set(0);
      const seen = boardOf(s.round).length;
      const next = { ...s, round: { ...s.round, actions: [...s.round.actions, action] } };
      if (handAt(next.round).showdown && seen < 5) dealt.set(seen);
      set(next);
    });
    carryOn();
    if (dealt.peek() !== undefined) runOut();
  };

  /** One card at a time, with both hands face up. */
  const runOut = () => {
    timer = setTimeout(() => {
      const n = dealt.peek();
      if (n === undefined) return;
      dealt.set(n === 0 ? 3 : n < 5 ? n + 1 : undefined);
      if (n < 5) runOut();
    }, SUSPENSE);
  };

  const note = computed((): Note | undefined => {
    const now = hand();
    return now.over || now.toAct !== YOU || session().warmup !== undefined ? undefined : noteFor(now, settings().told);
  });

  /** What a warm-up hand is showing you now, and whether there's more before you choose. */
  const beat = computed((): (Beat & { readonly more: boolean }) | undefined => {
    const warm = session().warmup;
    const now = hand();
    if (warm === undefined || now.over || now.toAct !== YOU) return undefined;
    const all = OPENING[warm]?.beats[now.street as 0 | 1 | 2 | 3] ?? [];
    const one = all[step()];
    return one && { ...one, more: step() < all.length - 1 };
  });

  /** Your choice. With the coach on, a costly one is stopped before anyone sees what it leads to. */
  const choose = async (action: Action) => {
    if (checking.peek() || stopped.peek()) return;
    const r = session.peek().round;
    const now = current();
    const told = untracked(note);
    let good: { text: string; good: boolean } | undefined;
    if (coached) {
      checking.set(true);
      const j = await ask(r, r.actions.length, action);
      if (gone || session.peek().round !== r) return;
      const v = verdict(j, action);
      // The first choice anyone ever makes isn't the moment to be told off.
      const learning = session.peek().warmup !== undefined && now.street === PREFLOP && action === CALL;
      const shy = v.mistake && action === CALL && v.best.action > 0 && session.peek().warmup === undefined;
      const again = shy && reminded;
      if (v.mistake && !learning && !again) {
        reminded ||= shy;
        batch(() => {
          checking.set(false);
          sizing.set(false);
          asked.set(undefined);
          looking.set(false);
          stopped.set({ action, j });
        });
        return;
      }
      const tip = `bluff-${who}`;
      const teach = rivalName && now.board.length && missedBluff(j, action) && !settings.peek().told.includes(tip);
      if (teach) change({ told: [...settings.peek().told, tip] });
      let text = teach ? `That’s safe. But ${rivalName} folds to a ${now.high ? 'raise' : 'bet'} here so often that even a bluff would pay.` : again ? `You could have ${now.high ? 'raised' : 'bet'} there. ${because(now, j, rivalName, action)}` : v.mistake ? undefined : praiseFor(now, j, action, rivalName);
      // Prices and close calls mean nothing until they've been explained.
      if (session.peek().warmup !== undefined && !/^Good (bet|raise|check)/.test(text ?? '')) text = undefined;
      if (text?.startsWith('Good')) {
        if (heard.has(text)) text = undefined;
        else heard.add(text);
      }
      good = text ? { text, good: text.startsWith('Good') || text.startsWith('That was close') } : undefined;
    }
    batch(() => {
      checking.set(false);
      praise.set(good);
      if (told) change({ told: [...settings.peek().told.filter((id) => id !== told.id), told.id] });
      act(action);
    });
  };
  const insist = () => {
    const s = stopped.peek();
    if (!s) return;
    batch(() => {
      praise.set(undefined);
      insisted.set(true);
      act(s.action);
    });
  };

  const carryOn = () => {
    const h = current();
    const s = session.peek();
    const r = s.round;
    if (h.over) return void finish(r);
    if (h.toAct === YOU) {
      void ask(r, r.actions.length).then((j) => {
        if (!gone && session.peek().round === r) advice.set(j);
      });
      return;
    }
    timer = setTimeout(() => {
      const strong = h.street === PREFLOP ? undefined : strengths(h.board);
      act(s.warmup === undefined ? decide(h, playerAt(r, h.toAct).style, strong, fair) : openingMove(s.warmup, h));
    }, hurry ? 0 : h.folded[YOU] ? PAUSE_OUT : PAUSE);
  };

  const finish = async (r: Round) => {
    const before = hands.peek().find((p) => p.id === r.id);
    if (before) return result.set(before);
    // Counted before anything has to wait, and marked, so it happens once however you leave.
    const m = match();
    const left = handAt(r).finalStacks();
    if (who && left.includes(0) && m.session?.round.id === r.id && m.session.warmup === undefined && !m.session.counted) {
      const done: Session = { ...m.session, counted: true };
      session.set(done);
      change({ matches: { ...settings.peek().matches, [who]: { won: m.won + (left[1] ? 0 : 1), lost: m.lost + (left[1] ? 1 : 0), session: done } } });
    }
    const turns = yourTurns(r);
    const judged = await Promise.all(turns.map((at) => ask(r, at, r.actions[at])));
    if (hands.peek().some((p) => p.id === r.id)) return;
    const played: Played = { ...r, at: Date.now(), judged: Object.fromEntries(turns.map((at, i) => [at, judged[i] as Judgement])), looked: false };
    keep(played);
    if (!gone && session.peek().round.id === r.id) result.set(played);
  };

  const nextHand = () => {
    batch(() => {
      result.set(undefined);
      about.set(undefined);
      praise.set(undefined);
      insisted.set(false);
      hurry = false;
      shownBoard = 0;
      shownPot = 0;
      step.set(0);
      set(who ? dealDuel(who, session.peek()) : deal(session.peek()));
    });
    carryOn();
  };

  /** One-on-one, when someone has all the chips. */
  const ended = (): 'won' | 'lost' | undefined => {
    const now = hand();
    if (!who || !now.over || session().warmup !== undefined) return undefined;
    const left = now.finalStacks();
    return !left[1] ? 'won' : !left[YOU] ? 'lost' : undefined;
  };
  const nextRival = who && RIVALS[RIVALS.indexOf(who) + 1];

  /** Whether it was you or the cards. */
  const luck = (p: Played): string | undefined => {
    const net = netOf(p);
    const wrong = mistakesIn(p).length > 0;
    const reckless = mistakesIn(p).some((m) => ['loose', 'price', 'pushy'].includes(m.habit));
    if (Math.abs(net) < handAt(p).blind * 5) return undefined;
    if (net < 0 && !wrong) return (clean(p) ? 'You played that well and still lost. That happens. Keep making the same choices.' : 'Some of that was close, and it went against you.');
    if (net > 0 && reckless) return 'You won, but you were lucky. Next time it’ll probably cost you.';
    return undefined;
  };

  const over = (): Child => {
    const now = hand();
    const r = round();
    const p = result();
    const end = ended();
    const left = now.finalStacks()[YOU] as number;
    const lines = [...details(r), reveal(r), caught(r), p ? gaveAway(p) : undefined].filter(Boolean).join(' ');
    const warm = session().warmup;
    return h(
      'div',
      { class: 'stack' },
      end === 'won' ? h('h2', null, `You beat ${playerAt(r, 1).name}!`) : end === 'lost' ? h('h2', null, `${playerAt(r, 1).name} has all your chips`) : null,
      end ? h('p', null, `${outcome(r)}.`) : h('h2', null, outcome(r)),
      lines ? h('p', null, lines) : null,
      caught(r) || (now.showdown && left < (r.start.stacks[YOU] as number) && praise()?.text.includes('ahead')) ? null : well(),
      insisted() || !coached ? (p && luck(p) ? h('p', null, luck(p)) : null) : p && netOf(p) < 0 && luck(p) ? h('p', null, luck(p)) : null,
      end === 'won' ? h('p', { class: 'learned' }, playerAt(r, 1).learned) : end === 'lost' ? h('p', null, 'One match is mostly luck. Play again: over a few, the better player comes out ahead.') : null,
      warm === 0 ? h('p', { class: 'learned' }, 'That was one hand of poker: from getting your cards to someone winning.') : null,
      warm === OPENING.length - 1 ? h('p', { class: 'learned' }, `That’s the warm-up. Next is a real match, with random cards. You each get ${PLAYERS[who ?? 'robin'].chips} chips, and you win by taking all of Robin’s.`) : null,
      !who && short(left) ? h('p', null, `${left ? `You’re down to ${left} chips` : 'You’re out of chips'}, so you’ll buy in again for the next hand.`) : null,
      p && !coached && mistakesIn(p).length ? h('div', { class: 'actions' }, quiet('show', 'See what went wrong', () => { location.hash = `#hand-${p.id}`; })) : null,
    );
  };

  const well = (): Child => (praise() ? h('p', { class: praise()?.good ? 'praise' : 'muted' }, praise()?.text) : null);

  /** You're out, so there's time to look at who's still in. */
  const watch = (r: Round): Child => {
    const now = handAt(r);
    const at = r.actions.findLastIndex((a, i) => a > 0 && handAt(r, i).toAct !== YOU);
    const seat = at < 0 ? -1 : handAt(r, at).toAct;
    return seat > 0 && !now.folded[seat] ? h('p', null, playerAt(r, seat).about) : null;
  };

  /** Who the other player is, when there's only one. */
  const opponent = (now: Hand, r: Round): string | undefined => (now.size === 2 ? playerAt(r, 1).name : undefined);
  /** Beside a chance: what can be counted. */
  const how = (): Child => [' ', h('button', { type: 'button', class: 'link', 'aria-expanded': String(working()), onclick: () => { working.set(!working.peek()); if (working.peek()) showAnswer(); } }, 'Count the cards')];
  const howAnswer = (now: Hand): Child => (working() ? counting(now) : null);
  const explained = (now: Hand, r: Round): Child =>
    h('dl', { class: 'choices answer' }, (sizing() ? amountsMean : choices)(now, opponent(now, r)).map(([label, does, then]) => h('div', null, h('dt', null, label), h('dd', null, does, then ? h('span', null, then) : null))));
  // Before the flop the price alone misleads, unless it's for everything.
  const priced = (now: Hand): boolean => now.toCall > 0 && (now.board.length > 0 || now.toCall === now.stacks[YOU]);
  const chanceShown = (now: Hand): boolean => priced(now) || (now.board.length > 0 && !beat());
  const chance = (now: Hand, j: Judgement | undefined): Child =>
    !j ? h('p', { class: 'note', role: 'status' }, 'Working out your chances…') : [now.toCall ? odds(j, odd(j), how()) : h('p', null, standing(j), how()), howAnswer(now)];
  const help = (now: Hand, r: Round, j: Judgement | undefined): Child => {
    const open = asked();
    const info = note();
    const flip = (what: 'hint' | 'info' | 'buttons') => () => {
      asked.set(open === what ? undefined : what);
      if (open !== what) showAnswer();
    };
    return [
      h('div', { class: 'actions' }, toggle('hint', 'Hint', open === 'hint', flip('hint')), info ? toggle('info', info.name, open === 'info', flip('info')) : null, toggle('ask', 'What do the buttons do?', open === 'buttons', flip('buttons'))),
      open === 'hint' ? (j ? h('div', { class: 'caption answer' }, h('strong', { class: 'good' }, actionLabel(now, j.best)), h('p', null, because(now, j, rivalName)), chanceShown(now) ? null : [h('p', null, how()), howAnswer(now)]) : h('p', { class: 'note answer', role: 'status' }, 'Thinking…')) : null,
      open === 'info' && info ? h('p', { class: 'say-note answer' }, info.text, info.story ? h('span', null, info.story) : null) : null,
      open === 'buttons' ? explained(now, r) : null,
    ];
  };

  const look = () => flipRanking(looking);

  const panel = (): Child => {
    const now = hand();
    const r = round();
    if (looking()) {
      return ranking(now, boardOf(r).slice(0, dealt()), look);
    }
    const seat = about();
    const them = seat === undefined ? null : h('p', { class: 'note about' }, playerAt(r, seat).about);
    const n = dealt();
    if (n !== undefined) return watching(r, n);
    if (now.over) return over();
    const lines = story(r);
    if (now.toAct !== YOU) {
      return h('div', { class: 'stack' }, h('p', { class: 'story' }, lines.length ? lines.slice(-3).map((l) => h('span', null, l)) : h('span', null, 'New hand.')), well(), now.folded[YOU] ? watch(r) : null, them);
    }
    const bad = stopped();
    if (bad) {
      const { best, oversized } = verdict(bad.j, bad.action);
      const why = because(now, bad.j, rivalName, bad.action);
      return h(
        'div',
        { class: 'stack', role: 'alert' },
        h('h2', null, oversized ? 'Wait. That’s far more than you need' : `Wait. ${doing(now, best.action)} is better`),
        bad.j.toCall && now.board.length && !oversized ? odds(bad.j, why) : h('p', null, why),
        who && now.board.length && speaksFor(who, now, best.action, bad.action) ? h('p', { class: 'muted' }, playerAt(r, 1).about) : null,
      );
    }
    const j = advice();
    const said = beat();
    if (said) {
      return h(
        'div',
        { class: 'stack', 'aria-live': 'polite' },
        step() ? null : well(),
        h('h2', null, said.head),
        said.choices ? explained(now, r) : h('p', null, said.say),
        said.more ? null : [priced(now) ? chance(now, j) : null, help(now, r, j)],
        them,
      );
    }
    return h(
      'div',
      { class: 'stack' },
      well(),
      since(lines),
      h('h2', null, `You have ${holding(now)}`),
      now.board.length ? null : h('p', null, startLine(now, j)),
      drawLine(now),
      chanceShown(now) ? chance(now, j) : null,
      them,
      help(now, r, j),
    );
  };

  const raise = () => {
    const now = current();
    if (now.minRaise === now.maxRaise) void choose(now.maxRaise);
    else sizing.set(true);
  };

  const buttons = (): Child => {
    const now = hand();
    if (looking() || dealt() !== undefined) return null;
    if (now.over) {
      const end = ended();
      if (end === 'won') return [quiet('retry', 'Play again', nextHand), primary(nextRival ? `Play ${PLAYERS[nextRival].name}` : 'Try the big table', () => { location.hash = nextRival ? `#match-${nextRival}` : '#table'; })];
      return primary(end ? 'Play again' : session().warmup === OPENING.length - 1 ? 'Start the match' : 'Next hand', nextHand);
    }
    if (now.toAct !== YOU) return now.folded[YOU] && !who ? quiet('forward', 'Skip to the end', () => { hurry = true; clearTimeout(timer); carryOn(); }) : null;
    if (beat()?.more) return primary('Next', () => step.set(step.peek() + 1));
    if (stopped()) return [against(`${actionLabel(now, stopped()?.action ?? CALL)} anyway`, insist), primary('Choose again', () => stopped.set(undefined))];
    if (sizing()) return sizer(now, (a) => void choose(a), () => sizing.set(false));
    return acts(now, checking, (a) => void choose(a), raise);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return batch(() => { sizing.set(false); looking.set(false); });
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || sizing.peek() || stopped.peek() || looking.peek() || untracked(beat)?.more || checking.peek() || dealt.peek() !== undefined) return;
    const now = current();
    const mine = now.toAct === YOU;
    if (e.key === 'f' && mine && now.toCall) void choose(FOLD);
    else if (e.key === 'c' && mine) void choose(CALL);
    else if (e.key === 'r' && mine && now.canRaise) raise();
    else if (e.key === 'n' && now.over && !ended()) nextHand();
  };
  addEventListener('keydown', onKey);
  onCleanup(() => removeEventListener('keydown', onKey));
  stayAwake();

  const board = () => {
    const r = round();
    const n = dealt();
    const count = n ?? boardOf(r).length;
    const fresh = Math.max(0, count - shownBoard);
    shownBoard = count;
    const { pot } = handAt(r);
    const paid = Math.max(0, pot - shownPot);
    shownPot = pot;
    const now = handAt(r);
    const made = asked() === 'hint' && !now.over && now.toAct === YOU ? makers(now.hole(YOU), now.board) : undefined;
    return felt({ round: r, fresh, paid, dealt: n, made, reveal: Boolean(who) && handAt(r).over, point: beat()?.point }, (seat) => about.set(about.peek() === seat ? undefined : seat));
  };
  // A new question starts at the top of its panel, not where the last one was left.
  effect(() => {
    round();
    stopped();
    untracked(() => document.querySelector('main')?.scrollTo({ top: 0 }));
  });
  const title = (): string => {
    const s = session();
    return s.warmup !== undefined ? `Warm-up ${s.warmup + 1} of ${OPENING.length}` : who ? `You and ${PLAYERS[who].name}` : `Hand ${s.count}`;
  };
  /** For screen readers, which miss words that arrive along with their box. */
  const spoken = (): string => {
    const now = hand();
    if (dealt() !== undefined) return 'All in. The cards are being dealt.';
    if (now.over) return `${outcome(round())}.`;
    if (now.toAct !== YOU || stopped()) return '';
    return yourTurn(round());
  };
  const bar = buttonBar(buttons, () => { round(); stopped(); sizing(); looking(); dealt(); step(); });
  // Keep the deal before anyone acts, or a reload would deal again.
  save(session.peek());
  carryOn();
  return h(
    'div',
    { class: 'study play' },
    h('div', { class: 'study-head' }, h('div', { class: 'bar-top' }, iconLink('back', 'Leave the table', '#today'), h('h1', null, title), h('span', { class: 'count' }, () => (who && session().warmup === undefined ? `Hand ${session().count}` : '')), iconButton('order', 'What beats what', look, looking))),
    h('div', { class: 'study-board' }, board),
    h('div', { class: 'study-side' }, panel),
    bar,
    h('p', { class: 'unseen', 'aria-live': 'polite' }, spoken),
  );
}
