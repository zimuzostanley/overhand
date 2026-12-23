// The coach's words. Every number in them comes from the judgement; nothing is
// said that wasn't worked out for this exact hand.
import { without } from './cards.ts';
import { kindOf, score } from './evaluate.ts';
import { BIG_BLIND, CALL, FOLD, PREFLOP, RIVER, type Action, type Hand } from './hand.ts';
import type { Judgement, Option } from './judge.ts';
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

/** The price of staying in, said the same way everywhere. */
export const priceText = (toCall: number, pot: number): string => `You’d pay ${toCall} for a final pot of ${pot + toCall}, so calling pays if you win more than ${percent(toCall / (pot + toCall))} of the time.`;

/** Your chance beside an even share, before the flop. */
export const shareText = (j: Judgement): string => `If everyone stayed to the end you’d win about ${percent(j.chance)}. An even share between ${j.players} is ${percent(1 / j.players)}.`;

function whyRaise(hand: Hand, j: Judgement, best: Option): string {
  const risk = best.action - (hand.bets[hand.toAct] as number);
  const called = best.called ?? 0;
  const folds = best.folds ?? 0;
  const enough = risk / (risk + j.pot);
  if (called > 0.5) return `When someone calls, you still win ${percent(called)} of the time. Get chips in while you’re the favourite, and make them pay to see more cards.`;
  if (folds > enough) return `You put in ${risk} to win ${j.pot}, so this pays if ${others(hand)} more than ${percent(enough)} of the time. Here it’s about ${percent(folds)}.`;
  if (folds < 0.08) return `Someone will nearly always call, and then you win ${percent(called)} of the time${hand.live > 2 ? '. With several players paying in, that’s more than your share' : ''}.`;
  return `It can win in two ways: ${others(hand)} ${percent(folds)} of the time, and when they don’t, you still win ${percent(called)}.`;
}

/** Before the flop there's too much still to come for the price alone to settle it. */
function whyEarly(hand: Hand, j: Judgement, best: Option): string[] {
  const raised = hand.high > BIG_BLIND;
  if (best.action === FOLD) {
    const reason = raised ? 'Someone has raised, which usually means good cards, and you’d have to pay again to get to the end.' : 'Cards like these make small pairs and second-best hands. Folding costs nothing.';
    return [shareText(j), j.chance > 1 / j.players ? `That sounds fine, but it isn’t enough. ${reason}` : reason];
  }
  if (best.action > 0) return [shareText(j), whyRaise(hand, j, best)];
  return [shareText(j), j.toCall ? 'It’s cheap to see the flop, and now and then these cards turn into something big. If they don’t, let them go.' : 'You’re already in, so see the flop for free.'];
}

/** Why the best option is best, in a sentence or two. */
export function why(hand: Hand, j: Judgement): string[] {
  const { best } = verdict(j, CALL);
  const out: string[] = [];
  const raise = j.options.filter((o) => o.action > 0).sort((a, b) => b.worth - a.worth)[0];
  const win = `You win about ${percent(j.chance)}.`;
  const price = j.toCall ? priceText(j.toCall, j.pot) : '';
  const last = hand.street === RIVER;
  /** Chance less price, in whole points, so the words never argue with the numbers. */
  const spare = Math.round(j.chance * 100) - Math.round(j.price * 100);
  if (hand.street === PREFLOP) out.push(...whyEarly(hand, j, best));
  else if (best.action === FOLD) {
    if (spare < -1) out.push(`${price} ${win}`);
    else if (last) out.push(`${price} ${win} That’s too close to be worth paying for.`);
    else out.push(`${price} ${win} That looks like enough, but the betting isn’t over. You’ll often have to pay again or fold, and that eats up the gain.`);
  } else if (best.action === CALL && j.toCall) {
    out.push(`${price} ${win}`);
    if (spare < 0) out.push(last ? 'That’s about even, so it hardly matters.' : 'That’s short on its own. What makes up for it is the extra you win when your card comes.');
    if (raise && best.worth - raise.worth > 1) out.push((raise.called ?? 0) < 0.5 ? `Raising is worse: the hands that call leave you winning only ${percent(raise.called ?? 0)}.` : 'Raising would mostly chase away the hands you beat.');
  } else if (best.action === CALL) {
    if (raise) out.push(`If you bet ${raise.action}, ${others(hand)} ${percent(raise.folds ?? 0)} of the time. When someone stays, you win ${percent(raise.called ?? 0)}. Checking is free${last ? '.' : ' and shows you the next card.'}`);
    else out.push('Checking is free.');
  } else out.push(whyRaise(hand, j, best));

  const second = j.options.filter((o) => o !== best).sort((a, b) => b.worth - a.worth)[0];
  if (second && Math.abs(best.worth - second.worth) <= Math.max(0.5, Math.abs(best.worth) * 0.05)) out.push(`It’s close: ${actionLabel(hand, second.action).toLowerCase()} is about as good.`);
  return out;
}

/** Average gain or loss, for the list of options. */
export function worthText(worth: number): string {
  const n = Math.abs(worth) >= 10 ? Math.round(worth) : Math.round(worth * 10) / 10;
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0';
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

/** How your chance compares with an even share, in a word. */
export function standing(j: Judgement): string {
  const share = j.chance * j.players;
  return share < 0.8 ? 'Behind' : share < 1.15 ? 'About even' : share < 1.5 ? 'Ahead' : 'Well ahead';
}

/** Why the best choice is best, in one breath. `why` has the long version. */
export function because(hand: Hand, j: Judgement): string {
  const { best } = verdict(j, CALL);
  const win = percent(j.chance);
  const need = percent(j.price);
  const spare = Math.round(j.chance * 100) - Math.round(j.price * 100);
  const last = hand.street === RIVER;
  const raise = j.options.filter((o) => o.action > 0).sort((a, b) => b.worth - a.worth)[0];
  if (best.action === FOLD) {
    if (spare < 0) return `You win ${win} of the time, but at this price you need ${need}.`;
    if (hand.street === PREFLOP) return hand.high > BIG_BLIND ? 'A raise usually means good cards, and you’d have to pay again later.' : 'Weak cards mostly end up second best, and second best costs the most.';
    return last ? 'It’s too close to be worth paying for.' : 'It looks close, but there’s more betting to come, and you’d have to pay again.';
  }
  if (best.action === CALL && j.toCall) {
    if (spare >= 0) return `You win ${win} of the time and only need ${need}. That’s a good price.`;
    return last ? 'It’s about even, so either choice is fine.' : `You win ${win} and need ${need}. It’s a little short, but you’ll win extra when your card comes.`;
  }
  if (best.action === CALL) {
    if (!raise || (raise.called ?? 0) >= 0.5) return 'Checking is free, and a bet wouldn’t win you much more here.';
    return `Checking is free. If you bet and they call, you’d only win ${percent(raise.called ?? 0)} of the time.`;
  }
  const { called = 0, folds = 0 } = best;
  const they = hand.live === 2 ? 'they' : 'everyone';
  if (called > 0.5) return `Even when ${hand.live === 2 ? 'they call' : 'someone calls'}, you win ${percent(called)} of the time. So get more chips in.`;
  const risk = best.action - (hand.bets[hand.toAct] as number);
  if (folds > risk / (risk + j.pot)) return `${they === 'they' ? 'They fold' : 'Everyone folds'} about ${percent(folds)} of the time, and that alone makes it pay.`;
  return `Sometimes ${they} fold${they === 'they' ? '' : 's'}. When ${they === 'they' ? 'they don’t' : 'someone stays'}, you still win ${percent(called)}.`;
}
