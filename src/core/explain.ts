// The coach's words. Every number in them comes from the judgement; nothing is
// said that wasn't worked out for this exact hand.
import { without } from './cards.ts';
import { kindOf, score } from './evaluate.ts';
import { BIG_BLIND, CALL, FOLD, PREFLOP, RIVER, type Action, type Hand } from './hand.ts';
import type { Judgement } from './judge.ts';
import { verdict } from './judge.ts';

const [STRAIGHT, FLUSH, STRAIGHT_FLUSH] = [4, 5, 8] as const;

export const percent = (x: number): string => {
  const p = Math.round(x * 100);
  return x > 0 && p === 0 ? 'under 1%' : x < 1 && p === 100 ? 'over 99%' : `${p}%`;
};
export const chips = (n: number): string => `${n} ${n === 1 ? 'chip' : 'chips'}`;

/** A button's words: Fold, Check, Call 6, Bet 20, Raise to 40. */
export function actionLabel(hand: Hand, action: Action): string {
  if (action === FOLD) return 'Fold';
  if (action === CALL) return hand.toCall ? `Call ${hand.toCall}` : 'Check';
  if (action === hand.maxRaise) return `All in, ${action}`;
  return hand.high ? `Raise to ${action}` : `Bet ${action}`;
}

/** The same, once done: "Kit raises to 8", or "You raise to 8". */
export function actionDone(hand: Hand, action: Action, name?: string): string {
  const s = name ? 's' : '';
  const who = name ?? 'You';
  if (action === FOLD) return `${who} fold${s}`;
  if (action === CALL) return hand.toCall ? `${who} call${s} ${hand.toCall}` : `${who} check${s}`;
  const all = action === hand.maxRaise ? ', all in' : '';
  return hand.high ? `${who} raise${s} to ${action}${all}` : `${who} bet${s} ${action}${all}`;
}

/** The same as something to do: "raising to 40". */
export const doing = (hand: Hand, action: Action): string =>
  actionLabel(hand, action).replace(/^\w+/, (v) => ({ Fold: 'Folding', Check: 'Checking', Call: 'Calling', Bet: 'Betting', Raise: 'Raising', All: 'Going all' })[v] ?? v).replace(/^(Going all in), .*/, '$1');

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

/** The cards still to come that would make you a straight or better, and what they'd make. */
export function coming(hand: Hand, seat: number): { readonly count: number; readonly what: string } | undefined {
  const board = hand.board;
  if (board.length < 3 || board.length > 4) return undefined;
  const mine = [...hand.hole(seat), ...board];
  if (kindOf(score(mine)) >= STRAIGHT) return undefined;
  const made = { straight: 0, flush: 0 };
  for (const c of without(mine)) {
    const after = score([...mine, c]);
    // One that lands for everybody is no help.
    if (kindOf(after) < STRAIGHT || (board.length === 4 && score([...board, c]) === after)) continue;
    if (kindOf(after) === STRAIGHT) made.straight++;
    else if (kindOf(after) === FLUSH || kindOf(after) === STRAIGHT_FLUSH) made.flush++;
  }
  const count = made.straight + made.flush;
  if (count < 4) return undefined;
  return { count, what: made.straight && made.flush ? 'a straight or a flush' : made.flush ? 'a flush' : 'a straight' };
}

/** A chance the way people say it: "about 3 times in 10". */
export function times(x: number): string {
  const n = Math.round(x * 10);
  return n <= 0 ? 'almost never' : n >= 10 ? 'almost always' : `about ${n} ${n === 1 ? 'time' : 'times'} in 10`;
}

/** To follow "you": "win about 3 times in 10", "almost never win". */
export function wins(x: number): string {
  const t = times(x);
  return t.startsWith('almost') ? `${t} win` : `win ${t}`;
}

/** Where you stand when there's nothing to pay, next to an even share. */
export function standing(j: Judgement): string {
  const share = j.chance * j.players;
  const k = share < 0.75 ? 0 : share < 1.2 ? 1 : share < 1.6 ? 2 : 3;
  if (j.players === 2) return `${['Probably behind', 'About even', 'Probably ahead', 'Well ahead'][k]}: you’d ${wins(j.chance)}.`;
  return `${['Less than your share', 'About your share', 'More than your share', 'Far more than your share'][k]}: with ${j.players} players, you’d ${wins(j.chance)}.`;
}

/** The chance beside the price, never closer than the words can tell apart. */
export function against(j: Judgement): string {
  const [win, need] = [Math.round(j.chance * 10), Math.round(j.price * 10)];
  const you = `You ${wins(j.chance)}, `;
  if (win === need) return `${you}${j.chance >= j.price ? 'just enough' : 'just too little'} for this price.`;
  return `${you}and ${need ? `need ${need}` : 'hardly need to'} at this price.`;
}

/** Why the best choice is best, in a breath or two. */
export function because(hand: Hand, j: Judgement, rival?: string): string {
  const { best } = verdict(j, CALL);
  const early = hand.street === PREFLOP;
  const last = hand.street === RIVER;
  const duel = hand.live === 2;
  const calls = rival ? `${rival} calls` : duel ? 'they call' : 'someone calls';
  const letsGo = rival ? `${rival} folds` : duel ? 'They fold' : 'Everyone folds';
  const enough = j.chance >= j.price;
  const raise = j.options.filter((o) => o.action > 0).sort((a, b) => b.worth - a.worth)[0];
  if (best.action === FOLD) {
    if (!enough) return against(j);
    if (early) return hand.high > BIG_BLIND ? 'These cards aren’t strong enough to pay a raise for, and you’d often have to pay again later.' : 'Weak cards mostly end up second best, and second best is what costs you.';
    return last ? 'It’s too close to be worth paying for.' : 'It looks close, but there’s more betting to come, and you’d have to pay again.';
  }
  if (best.action === CALL && j.toCall) {
    if (enough) return `${against(j)} ${early ? 'So it’s worth seeing more cards.' : 'So it’s worth paying.'}`;
    return last ? 'It’s so close that it hardly matters.' : `${against(j)} But you’ll win more chips when your card comes, and that makes up for it.`;
  }
  if (best.action === CALL) {
    if (!raise || (raise.called ?? 0) >= 0.5) return 'Checking is free, and a bet wouldn’t win you much more here.';
    return `Checking is free. If you bet and ${calls}, you’d ${(raise.called ?? 0) < 0.05 ? '' : 'only '}${wins(raise.called ?? 0)}.`;
  }
  const { called = 0, folds = 0 } = best;
  if (called > 0.5) return `Even when ${calls}, you ${wins(called)}. So get more chips in.`;
  const risk = best.action - (hand.bets[hand.toAct] as number);
  if (folds > risk / (risk + j.pot)) return `${letsGo} ${times(folds)}, and that alone makes it pay.`;
  if (folds < 0.1) return `${rival ?? 'Someone'} will nearly always call, and you ${wins(called)}. That’s enough to make it pay.`;
  return `It can win two ways. ${letsGo} ${times(folds)}, and otherwise you still ${wins(called)}.`;
}
