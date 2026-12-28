// The coach's words. Every number in them comes from the judgement; nothing is
// said that wasn't worked out for this exact hand.
import { CALL, FLOP, FOLD, Hand, PREFLOP, RIVER, type Action } from './hand.ts';
import { comboOf } from './cards.ts';
import { enough as pays, needed, sizes, strong, verdict, worthPlaying, type Judgement, type Option } from './judge.ts';
import { coming } from './outs.ts';
import { PREFLOP_RANK } from './strength.ts';

export const percent = (x: number): string => {
  const p = Math.round(x * 100);
  return x > 0 && p === 0 ? 'under 1%' : x < 1 && p === 100 ? 'over 99%' : `${p}%`;
};
export const chips = (n: number): string => `${n} ${n === 1 ? 'chip' : 'chips'}`;

/** A button's words: Fold, Check, Call 6, Bet 20, Raise to 40. */
export function actionLabel(hand: Hand, action: Action): string {
  if (action === FOLD) return 'Fold';
  if (action === CALL) return hand.toCall ? `Call ${hand.toCall}` : 'Check';
  if (action === hand.everything) return `All in, ${action}`;
  return hand.high ? `Raise to ${action}` : `Bet ${action}`;
}

/** The same, once done: "Kit raises to 8", or "You raise to 8". */
export function actionDone(hand: Hand, action: Action, name?: string): string {
  const s = name ? 's' : '';
  const who = name ?? 'You';
  if (action === FOLD) return `${who} fold${s}`;
  if (action === CALL) return hand.toCall ? `${who} call${s} ${hand.toCall}` : `${who} check${s}`;
  const all = action === hand.everything ? ', all in' : '';
  return hand.high ? `${who} raise${s} to ${action}${all}` : `${who} bet${s} ${action}${all}`;
}

/** The same as something to do: "raising to 40". */
export const doing = (hand: Hand, action: Action): string =>
  actionLabel(hand, action).replace(/^\w+/, (v) => ({ Fold: 'Folding', Check: 'Checking', Call: 'Calling', Bet: 'Betting', Raise: 'Raising', All: 'Going all' })[v] ?? v).replace(/^(Going all in), .*/, '$1');

/** A button by the name that's on it, and what comes of pressing it. */
export type Meaning = readonly [label: string, does: string];

/** What each button means right now, beyond the few words that are on it. */
export function choices(hand: Hand, name?: string): readonly Meaning[] {
  const { toAct: me, toCall, street, high } = hand;
  const paid = hand.paid[me] as number;
  const next = street === PREFLOP ? 'three shared cards come' : street === FLOP ? 'the fourth card comes' : street === RIVER ? 'you both show your cards' : 'the last card comes';
  const after = new Hand(hand).act(CALL);
  const then = after.over
    ? street === RIVER ? 'Then the cards are shown.' : 'Then the rest of the shared cards come.'
    : after.street !== street
      ? `Then ${next}.`
      : name
        ? `Then ${next}, unless ${name} ${toCall ? 'raises' : 'bets'}.`
        : `You choose again if anyone ${after.high ? 'raises' : 'bets'}.`;
  const list: Meaning[] = [];
  if (toCall) list.push(['Fold', paid ? `You lose the ${paid} you’ve put in.` : 'Costs nothing.']);
  list.push([actionLabel(hand, CALL), then]);
  if (hand.canRaise) list.push([high ? 'Raise' : 'Bet', `${name ? name : 'The others'} must match it or fold.`]);
  return list;
}

/** The sizes to bet or raise to, by name. */
export function amounts(hand: Hand): readonly (readonly [name: string, to: Action])[] {
  const { minRaise, maxRaise } = hand;
  const most = maxRaise === hand.everything ? 'All in' : 'The most';
  const [usual = minRaise, bigger = maxRaise] = sizes(hand);
  const all: readonly (readonly [string, number])[] = hand.high ? [['Smallest', minRaise], ['Usual', usual], [most, maxRaise]] : [['Half pot', usual], ['Full pot', bigger], [most, maxRaise]];
  // With few chips left, two of them can come to the same.
  return all.filter(([, n], at) => !all.slice(at + 1).some(([, m]) => m === n));
}

const SIZES: Readonly<Record<string, string>> = { Smallest: 'The least allowed.', Usual: 'What most players do.', 'Half pot': 'A normal bet.', 'Full pot': 'A big bet.' };

/** What each size means. All in is the one with consequences, so it says what they are. */
export function amountsMean(hand: Hand): readonly Meaning[] {
  const left = hand.everything - hand.maxRaise;
  const paid = hand.paid[hand.toAct] as number;
  return amounts(hand).map(([label]) => [
    label,
    // A raise is said as a total, which surprises anyone who counts what's left in front of them.
    SIZES[label] ? `${SIZES[label]}${label === 'Smallest' && paid ? ` Counts the ${paid} you’ve put in.` : ''}` : `No more betting after this. Lose, and you${left ? ` keep ${left}` : '’re out'}.`,
  ]);
}

/** What a bad choice has in common with others like it. */
export type Habit = 'loose' | 'price' | 'folded' | 'passive' | 'pushy' | 'size';
/** The lesson for each. */
export const HABITS: Readonly<Record<Habit, string>> = { loose: 'start', price: 'price', folded: 'price', passive: 'bet', pushy: 'bet', size: 'size' };

export function habitOf(hand: Hand, taken: Action, best: Action): Habit {
  if (taken === FOLD) return 'folded';
  if (taken === CALL) return best > 0 ? 'passive' : hand.street === PREFLOP ? 'loose' : 'price';
  if (best > 0) return 'size';
  return best === FOLD && hand.street === PREFLOP ? 'loose' : 'pushy';
}

/** Out of ten, the way people say it. */
const tenths = (x: number): string => {
  const n = Math.round(x * 10);
  return n <= 0 ? 'almost never' : n >= 10 ? 'almost always' : `${n} in 10`;
};

/** Whether you're mostly hoping, and not ahead. */
const chasing = (hand: Hand, j: Judgement): boolean => j.held !== undefined && hand.street < RIVER && j.chance >= 0.15 && j.chance - j.held > j.held;

/** One thing to weigh, and what it comes to. */
export type Thought = readonly [about: string, says: string];

/** Why a choice is right, to be drawn: a bar, a mark on it, and a line for each thing it hangs on. */
export interface Reasons {
  /** How full the bar is: how often you win, or how many starting hands yours beats. */
  readonly fill: number;
  /** The part of it that isn't waiting for a card. */
  readonly held: number;
  /** How full it needs to be. */
  readonly mark?: number;
  /** The first goes with the bar. */
  readonly thoughts: readonly Thought[];
}

interface About {
  /** The only other player left. */
  readonly rival?: string | undefined;
  /** They're someone real, whose habits nobody knows. */
  readonly guess?: boolean;
  /** What was chosen, when it's that being talked about. */
  readonly taken?: Action | undefined;
}

/** With many players it's how good your two cards are that decides, and not how often you'd win. */
function table(hand: Hand, j: Judgement): Reasons | undefined {
  if (hand.street !== PREFLOP || !hand.toCall || (!j.loose && (hand.live < 3 || j.best <= 0))) return undefined;
  const fill = PREFLOP_RANK[comboOf(...hand.hole(hand.toAct))] as number;
  const mark = worthPlaying(hand);
  const [good, need] = [fill, mark].map((x) => Math.min(9, Math.round(x * 10))) as [number, number];
  const compared = good === need ? (fill >= mark ? 'just good enough' : 'not quite good enough') : `need to beat ${need} in 10`;
  return {
    fill,
    held: fill,
    mark,
    thoughts: [
      ['Your cards', good ? `beat ${good} in 10 hands` : 'beat almost nothing'],
      [hand.high > hand.blind ? 'After a raise' : `${hand.live} players`, compared],
      ...(j.best > 0 ? [['If you raise', 'fewer players stay to beat you'] as const] : []),
    ],
  };
}

/** What the choice hangs on, one fact at a time: your chance, what a call needs, and what a bet would do. */
export function reasons(hand: Hand, j: Judgement, { rival, guess = false, taken }: About = {}): Reasons {
  const v = taken === undefined ? undefined : verdict(j, taken);
  const many = v?.oversized ? undefined : table(hand, j);
  if (many) return many;
  const chance = Math.round(j.chance * 10);
  const waiting = chasing(hand, j);
  const thoughts: Thought[] = [['You win', waiting ? `${tenths(j.chance)}, mostly from new cards` : `about ${tenths(j.chance)}`.replace('about almost', 'almost')]];
  const bar = { fill: j.chance, held: waiting ? (j.held as number) : j.chance, thoughts };
  if (v?.oversized) {
    const risk = (action: Action): string => (action === FOLD || (action === CALL && !j.toCall) ? 'risk nothing' : `risk ${action === CALL ? j.toCall : action - j.already} to win ${j.pot}`);
    thoughts.push(['Your bet', risk(v.taken.action)], ['Instead', risk(v.best.action)]);
    return bar;
  }
  const mark = j.toCall ? j.price : undefined;
  if (mark !== undefined) {
    const n = Math.round(mark * 10);
    const pays = j.chance >= mark;
    thoughts.push(['To call', n === chance ? (pays ? 'that’s just enough' : 'that’s not quite enough') : pays ? (n <= 0 ? 'you need very little' : `${tenths(mark)} is enough`) : `you need ${tenths(mark)}`]);
    // The price is only for now. What comes later can turn it round, and then that's the reason.
    const real = needed(hand, j);
    if (pays && j.chance < real) thoughts.push(['But', (j.again ?? 1) >= 0.3 ? `${rival ?? 'someone'} may bet again, costing more` : 'later bets will cost you more']);
    else if (!pays && j.chance >= real) thoughts.push(['But', coming(hand, hand.toAct) ? 'if your card comes, you win more' : 'you can win more later']);
  }
  // The bet worth talking about: yours, the coach's, or else the likeliest to work.
  const bets = j.options.filter((o) => o.action > 0);
  const bet = bets.find((o) => o.action === taken) ?? bets.find((o) => o.action === j.best) ?? (j.toCall ? undefined : bets.sort((a, b) => b.worth - a.worth)[0]);
  if (bet && (!j.toCall || taken === undefined || taken > 0 || j.best > 0)) thoughts.push([hand.high ? 'If you raise' : 'If you bet', betting(j, bet, guess ? 'a careful player' : rival ?? 'everyone')]);
  return mark === undefined ? bar : { ...bar, mark };
}

/** With a weak hand a bet is about whether they fold, and with a strong one about what happens when they don't. */
function betting(j: Judgement, bet: Option, who: string): string {
  const { folds = 0, called = 0 } = bet;
  const enough = folds > pays(j, bet.action);
  const chosen = bet.action === j.best;
  if (strong(bet)) {
    if (!chosen) return 'it hardly wins more';
    return called < 0.5 ? 'fewer players stay to beat you' : 'you win more chips';
  }
  if (enough) return chosen ? `${who} ${folds >= 0.5 ? 'usually folds' : 'folds often enough'}` : 'you usually lose if called';
  if (chosen) return folds >= 0.25 ? `${who} may fold, or new cards help` : 'new cards can help you win';
  return who === 'everyone' ? 'someone usually calls' : folds < 0.05 ? `${who} hardly ever folds` : `${who} doesn’t fold often enough`;
}

/** How a choice went, in two or three words. The reasons are in the hint, and in Hands. */
export function praise(hand: Hand, j: Judgement, action: Action): string | undefined {
  const v = verdict(j, action);
  const better = `${doing(hand, v.best.action).replace(/ (to )?\d+$/, '')} was better.`;
  if (j.loose && action !== FOLD) return 'Most good players fold those.';
  if (action > 0) {
    const good = `Good ${hand.high ? 'raise' : 'bet'}.`;
    if (v.best.action <= 0) return v.cost <= 1 || strong(v.taken) ? undefined : better;
    return strong(v.taken) || (v.taken.folds ?? 0) >= 0.5 ? good : undefined;
  }
  if (v.missed || (v.best.action !== action && v.cost > 1)) return missedBluff(j, action) || bluffing(j) ? undefined : better;
  if (v.best.action !== action) return undefined;
  if (action === FOLD) return 'Good fold.';
  if (hand.toCall) return 'Good call.';
  return hand.street > PREFLOP && j.chance * j.players < 0.9 ? 'Good check.' : undefined;
}

const bluffing = (j: Judgement): boolean => {
  const best = j.options.find((o) => o.action === j.best) as Option;
  return best.action > 0 && !strong(best);
};

/** Whether they fold so often that a bluff would clearly have paid. Worth pointing out, but only once. */
export function missedBluff(j: Judgement, action: Action): boolean {
  const v = verdict(j, action);
  return v.missed && action <= 0 && bluffing(j);
}
