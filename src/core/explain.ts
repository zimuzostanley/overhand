// The coach's words. Every number in them comes from the judgement; nothing is
// said that wasn't worked out for this exact hand.
import { CALL, FOLD, PREFLOP, type Action, type Hand } from './hand.ts';
import type { Judgement, Option } from './judge.ts';
import { verdict } from './judge.ts';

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

/** What a bad choice has in common with others like it. */
export type Habit = 'loose' | 'price' | 'folded' | 'passive' | 'pushy' | 'size';
export const HABITS: Readonly<Record<Habit, { readonly title: string; readonly lesson: string }>> = {
  loose: { title: 'Playing weak cards', lesson: 'start' },
  price: { title: 'Paying too much to stay in', lesson: 'price' },
  folded: { title: 'Folding when staying in pays', lesson: 'price' },
  passive: { title: 'Not betting when you should', lesson: 'bet' },
  pushy: { title: 'Betting without a reason', lesson: 'bet' },
  size: { title: 'Betting the wrong amount', lesson: 'size' },
};

export function habitOf(hand: Hand, taken: Action, best: Action): Habit {
  if (taken === FOLD) return 'folded';
  if (taken === CALL) return best > 0 ? 'passive' : hand.street === PREFLOP ? 'loose' : 'price';
  if (best > 0) return 'size';
  return best === FOLD && hand.street === PREFLOP ? 'loose' : 'pushy';
}

const others = (hand: Hand): string => (hand.live === 2 ? 'the other player folds' : 'everyone folds');

function whyRaise(hand: Hand, j: Judgement, best: Option): string {
  const risk = best.action - (hand.bets[hand.toAct] as number);
  const called = best.called ?? 0;
  const folds = best.folds ?? 0;
  const enough = risk / (risk + j.pot);
  const fair = 1 / Math.max(2, hand.live);
  if (called > fair + 0.06 && called > 0.4) {
    return `When someone calls, you still win ${percent(called)} of the time. Get chips in while you’re the favourite, and make them pay to see more cards.`;
  }
  if (folds > enough) {
    return `You put in ${risk} to win ${j.pot}, so this pays if ${others(hand)} more than ${percent(enough)} of the time. Here it’s about ${percent(folds)}.`;
  }
  if (folds < 0.08) return `You win ${percent(called)} of the time when someone calls. With ${hand.live - 1 > 1 ? `${hand.live - 1} others` : 'one other player'} paying to stay in, that’s enough to make the pot bigger.`;
  return `It wins in two ways: ${others(hand)} ${percent(folds)} of the time, and when they don’t, you still win ${percent(called)}.`;
}

/** Why the best option is best, in a sentence or two. */
export function why(hand: Hand, j: Judgement): string[] {
  const { best } = verdict(j, CALL);
  const out: string[] = [];
  const raise = j.options.filter((o) => o.action > 0).sort((a, b) => b.worth - a.worth)[0];
  const call = j.options.find((o) => o.action === CALL) as Option;
  const pays = `Calling costs ${j.toCall} to win a pot of ${j.pot}, so it pays if you win more than ${percent(j.price)} of the time.`;
  if (best.action === FOLD) {
    if (j.chance < j.price) out.push(`${pays} You win about ${percent(j.chance)}.`);
    else out.push(`You’d win about ${percent(j.chance)} if the betting stopped here, and the price asks for ${percent(j.price)}. But it won’t stop: ${hand.street === PREFLOP ? 'cards like these are hard to play well later' : 'there’s more to pay before the end'}, and that turns a call into a loss.`);
  } else if (best.action === CALL && j.toCall > 0) {
    if (j.chance >= j.price) out.push(`${pays} You win about ${percent(j.chance)}.`);
    else out.push(`${pays} You win about ${percent(j.chance)}, a little short. What makes up for it is the extra you win later when your cards come in.`);
    if (raise && raise.worth < call.worth) out.push(`Raising is worse: when you’re called, you win only ${percent(raise.called ?? 0)}.`);
  } else if (best.action === CALL) {
    if (raise) out.push(`If you bet ${raise.action}, ${others(hand)} ${percent(raise.folds ?? 0)} of the time. The hands that stay leave you winning ${percent(raise.called ?? 0)}. Checking costs nothing and keeps the pot small.`);
    else out.push('Checking costs nothing.');
  } else out.push(whyRaise(hand, j, best));

  const second = j.options.filter((o) => o !== best).sort((a, b) => b.worth - a.worth)[0];
  if (second && !verdict(j, second.action).mistake) out.push(`It’s close. ${actionLabel(hand, second.action)} is nearly as good.`);
  return out;
}

/** Average gain or loss, for the list of options. */
export function worthText(worth: number): string {
  const n = Math.abs(worth) >= 10 ? Math.round(worth) : Math.round(worth * 10) / 10;
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0';
}
