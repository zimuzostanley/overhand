// The coach's words. Every number in them comes from the judgement; nothing is
// said that wasn't worked out for this exact hand.
import { CALL, FLOP, FOLD, Hand, PREFLOP, RIVER, type Action } from './hand.ts';
import { enough as pays, needed, sizes, strong, verdict, type Judgement, type Option } from './judge.ts';
import { coming } from './outs.ts';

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

/** The chance beside the price, never closer than the words can tell apart. */
export function against(j: Judgement): string {
  const [win, need] = [Math.round(j.chance * 10), Math.round(j.price * 10)];
  const plain = win > 0 && win < 10;
  const you = win <= 0 ? 'You almost never win' : plain ? `You win about ${win} in 10` : 'You almost always win';
  if (win === need) return `${you}, just ${j.chance >= j.price ? 'enough' : 'too little'} for this price.`;
  return need ? `${you}. You need ${need}${plain ? '' : ' in 10'}.` : `${you}. That’s plenty at this price.`;
}

/** Out of ten, the way people say it. */
const tenths = (x: number): string => {
  const n = Math.round(x * 10);
  return n <= 0 ? 'almost never' : n >= 10 ? 'almost always' : `${n} in 10`;
};

/** Whether what a call costs is worth comparing with your chance. Before the flop it misleads, unless it's for everything. */
export const priced = (hand: Hand): boolean => hand.toCall > 0 && (hand.board.length > 0 || hand.toCall === hand.stacks[hand.toAct]);

/** Whether you're mostly hoping, and not ahead. */
export const chasing = (hand: Hand, j: Judgement): boolean => j.held !== undefined && hand.street < RIVER && j.chance >= 0.15 && j.chance - j.held > j.held;

/** One thing to weigh, and what it comes to. */
export type Thought = readonly [about: string, says: string];

/**
 * What the choice hangs on, one fact at a time: your chance, what a call needs,
 * and what a bet would do. `rival` is left out with a full table, and `guess`
 * is for someone real, whose habits nobody knows.
 */
export function weigh(hand: Hand, j: Judgement, { rival, guess = false, taken }: { readonly rival?: string | undefined; readonly guess?: boolean; readonly taken?: Action | undefined } = {}): readonly Thought[] {
  const chance = Math.round(j.chance * 10);
  const out: Thought[] = [['Your chance', `${tenths(j.chance)}${chasing(hand, j) ? ', mostly from new cards' : ''}`]];
  if (priced(hand)) {
    const need = needed(hand, j);
    const n = Math.round(need * 10);
    const close = n === chance;
    const why = need - j.price >= 0.07 && (j.again ?? 1) >= 0.3 ? `, ${rival ?? 'someone'} may bet again` : j.price - need >= 0.07 && coming(hand, hand.toAct) ? ', hitting it wins more' : '';
    out.push(['To call', `${close ? (j.chance >= need ? 'just enough' : 'not quite enough') : n <= 0 ? 'need very little' : n >= 10 ? 'need to win every time' : `need ${tenths(need)}`}${why}`]);
  }
  // The bet worth talking about: yours, the coach's, or else the likeliest to work.
  const bets = j.options.filter((o) => o.action > 0);
  const bet = bets.find((o) => o.action === taken) ?? bets.find((o) => o.action === j.best) ?? (j.toCall ? undefined : bets.sort((a, b) => b.worth - a.worth)[0]);
  if (bet && (taken === undefined || taken > 0 || j.best > 0)) {
    const { folds = 0, called = 0 } = bet;
    const who = guess ? 'a careful player' : rival ?? (j.players > 2 ? 'everyone' : 'the other player');
    const need = pays(j, bet.action);
    const [often, enough] = [Math.round(folds * 10), Math.max(1, Math.round(need * 10))];
    const chosen = bet.action === j.best;
    const does = often ? `${who} folds ${tenths(folds)}` : `${who} hardly ever folds`;
    // With a weak hand it's about whether they fold, and with a strong one about what happens when they don't.
    const says = strong(bet) || (!chosen && often >= enough)
      ? `you win ${tenths(called)} when called`
      : chosen && folds <= need
        ? `${does}, and new cards can help`
        : often === enough ? `${does}, just enough` : `${does}, need ${enough}${often ? '' : ' in 10'}`;
    out.push([hand.high ? 'If you raise' : 'If you bet', says]);
  }
  return out;
}

/** Why the best choice is best, in a breath. `taken` is what was chosen instead. */
export function because(hand: Hand, j: Judgement, rival?: string, taken?: Action): string {
  const best = taken === undefined ? (j.options.find((o) => o.action === j.best) as Option) : verdict(j, taken).best;
  const early = hand.street === PREFLOP;
  const duel = j.players === 2;
  const calls = rival ? `${rival} calls` : duel ? 'they call' : 'someone calls';
  const enough = j.chance >= j.price;
  const all = hand.toCall === hand.stacks[hand.toAct];
  const other = j.options.find((o) => o.action === taken && o.action > 0);
  const raise = other ?? j.options.filter((o) => o.action > 0).sort((a, b) => b.worth - a.worth)[0];
  if (taken !== undefined && verdict(j, taken).oversized) return `You’d risk ${taken - j.already} to win ${j.pot}.`;
  if (best.action === FOLD) {
    // Whether anyone could still make you pay again.
    const more = !all && hand.street !== RIVER && hand.stacks.some((s, i) => i !== hand.toAct && !hand.folded[i] && s > 0);
    if (early && more && j.players > 2) return 'With this many players, someone usually has better.';
    if (!enough) return against(j);
    if (!more) return 'Too close to be worth paying for.';
    if (early) return hand.high > hand.blind ? 'Too weak to pay a raise for.' : 'Weak cards lose more than they win.';
    return `${rival ?? 'Someone'} may well bet again, and you’d pay twice.`;
  }
  if (best.action === CALL && j.toCall) {
    if (other) return (other.called ?? 0) < 0.5 ? `If you raise and ${calls}, you’re likely behind.` : 'A raise wouldn’t win much more.';
    if (enough) return against(j);
    if (early) return duel ? 'Close, but worth a look against one player.' : 'Close, but strong enough to see more cards.';
    return hand.street === RIVER ? 'So close that it hardly matters.' : `${against(j)} But if your card comes, you’ll win more.`;
  }
  if (best.action === CALL) {
    const verb = hand.high ? 'raise' : 'bet';
    if (!raise || (raise.called ?? 0) >= 0.5) return `Checking is free, and a ${verb} wouldn’t win much more.`;
    if (j.chance >= 0.5) return duel && (raise.folds ?? 0) >= 0.25 ? 'Mostly better hands would call.' : `If you ${verb} and ${calls}, you’re likely behind.`;
    return 'You’re likely behind, and checking is free.';
  }
  const { called = 0, folds = 0 } = best;
  if (called >= 0.5) return 'You’re likely ahead. Get more chips in.';
  if (strong(best)) return 'With this many players, your cards win more than their share.';
  const risk = best.action - j.already;
  const often = rival ? `${rival} often folds` : duel ? 'They often fold' : 'Everyone often folds';
  if (folds > risk / (risk + j.pot)) return `${often} here.`;
  return `${rival ?? 'They'} may fold, and if not you can still win.`;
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
