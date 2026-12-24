// The coach's words. Every number in them comes from the judgement; nothing is
// said that wasn't worked out for this exact hand.
import { CALL, FLOP, FOLD, Hand, PREFLOP, RIVER, type Action } from './hand.ts';
import { sizes, strong, verdict, type Judgement, type Option } from './judge.ts';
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

/** What each button does right now, and what happens after it. */
export function choices(hand: Hand, name?: string): readonly (readonly [label: string, does: string])[] {
  const { toAct: me, toCall, street, high } = hand;
  const paid = hand.paid[me] as number;
  const next = street === PREFLOP ? 'three shared cards come' : street === FLOP ? 'the fourth shared card comes' : street === RIVER ? 'you both show your cards' : 'the last shared card comes';
  const after = new Hand(hand).act(CALL);
  const then = after.over
    ? street === RIVER ? 'Then the cards are shown, and the best five win.' : 'Then the rest of the shared cards come, and the best five win.'
    : after.street !== street
      ? `Then ${next}.`
      : name
        ? `If ${name} ${toCall ? 'checks' : 'checks too'}, ${next}. If ${name} ${after.high ? 'raises' : 'bets'}, you choose again.`
        : `If anyone after you ${after.high ? 'raises' : 'bets'}, you choose again.`;
  const pay = !toCall ? 'Pay nothing and stay in.' : toCall === hand.stacks[me] ? `Put in your last ${toCall} and stay in.` : `Pay ${toCall} and stay in.`;
  const them = name ? `${name} must pay the same or fold. If ${name} folds, you win the pot.` : 'Everyone else must pay the same or fold. If they all fold, you win the pot.';
  const list: [string, string][] = [];
  if (toCall) list.push(['Fold', `Give up this hand. ${paid ? `You lose the ${paid} you’ve put in.` : 'You’ve put nothing in, so it costs nothing.'}`]);
  list.push([actionLabel(hand, CALL), `${pay} ${then}`]);
  if (hand.canRaise) list.push([high ? 'Raise' : 'Bet', `${high ? `Go higher than ${name && high > hand.blind ? `${name}’s bet` : 'the bet so far'}.` : 'Be the first to put chips in.'} ${them}`]);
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

const SIZES: Readonly<Record<string, string>> = {
  Smallest: 'The least you’re allowed to raise to.',
  Usual: 'What most players would raise to.',
  'Half pot': 'Half of what’s in the middle. A normal bet.',
  'Full pot': 'As much as what’s in the middle. A big bet.',
};

/** What each size means. All in is the one with consequences, so it says what they are. */
export function amountsMean(hand: Hand, name?: string): readonly (readonly [label: string, does: string])[] {
  const left = hand.everything - hand.maxRaise;
  const end = hand.street === RIVER ? 'the cards are shown and the best five win' : 'the rest of the shared cards come at once, and the best five win';
  const all = name
    ? `${left ? `As much as ${name} can match.` : 'Every chip you have.'} If ${name} folds, you win the pot. If ${name} calls, there’s no more betting: ${end}. ${left ? `Lose, and you still have ${chips(left)}.` : 'Lose, and you’re out of chips.'}`
    : `${left ? 'As much as anyone can match.' : 'Every chip you have.'} You can’t be made to fold after that. ${left ? `Lose, and you still have ${chips(left)}.` : 'Lose, and you’re out of chips.'}`;
  return amounts(hand).map(([label]) => [label, SIZES[label] ?? all]);
}

/** Where a chance comes from, and how to get near it without a computer. */
export function worked(hand: Hand, chance: number, name?: string): readonly string[] {
  const who = name ? `${name}’s cards` : 'the other players’ cards';
  const draw = coming(hand, hand.toAct);
  const tries = hand.street === FLOP ? 4 : 2;
  const rough = draw ? draw.count * tries : 0;
  return [
    `The coach can’t see ${who} either. It tries thousands of cards they could be, finishes the hand each time, and counts how often you win.`,
    draw
      ? `You can get close yourself. ${draw.count} cards would make you ${draw.what}. ${tries === 4 ? 'Two cards are still to come, so count each of them four times' : 'One card is still to come, so count each of them twice'}: you’d get there about ${rough} times in 100.${chance * 100 > rough + 5 ? ' You can win without it too, so your real chance is higher.' : ''}`
      : 'Nobody can do that in their head. At a real table, think of which cards would beat you, and whether they’d bet like this with them.',
  ];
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

/** Where you stand when there's nothing to pay. */
export function standing(j: Judgement): string {
  if (j.players === 2) {
    const n = Math.round(j.chance * 10);
    return `${n >= 8 ? 'Well ahead' : n > 5 ? 'Probably ahead' : n === 5 ? 'About even' : 'Probably behind'}: you’d ${wins(j.chance)}.`;
  }
  const share = j.chance * j.players;
  return `You’d ${wins(j.chance)}. With ${j.players} players, that’s ${share < 0.75 ? 'not much' : share < 1.2 ? 'about average' : share < 1.6 ? 'good' : 'very good'}.`;
}

/** The chance beside the price, never closer than the words can tell apart. */
export function against(j: Judgement): string {
  const [win, need] = [Math.round(j.chance * 10), Math.round(j.price * 10)];
  if (win === need) return `You ${wins(j.chance)}, ${j.chance >= j.price ? 'just enough' : 'just too little'} for this price.`;
  return `You ${wins(j.chance)}. At this price ${need ? `you need ${need} in 10` : 'that’s plenty'}.`;
}

/** Why the best choice is best, in a breath or two. `taken` is what was chosen instead. */
export function because(hand: Hand, j: Judgement, rival?: string, taken?: Action): string {
  const best = taken === undefined ? (j.options.find((o) => o.action === j.best) as Option) : verdict(j, taken).best;
  const early = hand.street === PREFLOP;
  const duel = j.players === 2;
  const calls = rival ? `${rival} calls` : duel ? 'they call' : 'someone calls';
  const gone = rival ? `${rival} folds` : duel ? 'They fold' : 'Everyone folds';
  const enough = j.chance >= j.price;
  const all = hand.toCall === hand.stacks[hand.toAct];
  const other = j.options.find((o) => o.action === taken && o.action > 0);
  const raise = other ?? j.options.filter((o) => o.action > 0).sort((a, b) => b.worth - a.worth)[0];
  if (taken !== undefined && verdict(j, taken).oversized) return `You’d risk ${taken - j.already} to win ${j.pot}. ${doing(hand, best.action)} ${best.action > 0 ? 'does the job for less' : 'is better'}.`;
  if (best.action === FOLD) {
    // Whether anyone could still make you pay again.
    const more = !all && hand.street !== RIVER && hand.stacks.some((s, i) => i !== hand.toAct && !hand.folded[i] && s > 0);
    if (early && more && j.players > 2) return 'With this many players, somebody usually has better. Fold, and wait for stronger cards.';
    if (!enough) return against(j);
    if (!more) return 'It’s too close to be worth paying for.';
    if (early) return hand.high > hand.blind ? 'These cards aren’t strong enough to pay a raise for. You’d often have to pay again later.' : 'Weak cards mostly end up second best, and second best is what costs you.';
    return `The price is fine now, but ${rival ?? 'someone'} will often bet again, and you’d have to pay twice.`;
  }
  if (best.action === CALL && j.toCall) {
    if (other) return `If you raise and ${calls}, you’d ${wins(other.called ?? 0)}. Calling costs less and keeps you in.`;
    if (enough) return `${against(j)} ${early ? 'So it’s worth seeing more cards.' : 'So it’s worth paying.'}`;
    if (early) return duel ? 'It’s close, but there’s only one player to beat, so it’s worth a look.' : 'It’s close, but these cards are strong enough to see the flop.';
    return hand.street === RIVER ? 'It’s so close that it hardly matters.' : `${against(j)} But you’ll win more chips if your card comes, and that makes up for it.`;
  }
  if (best.action === CALL) {
    if (!raise || (raise.called ?? 0) >= 0.5) return `Checking is free, and a ${hand.high ? 'raise' : 'bet'} wouldn’t win you much more here.`;
    const verb = hand.high ? 'raise' : 'bet';
    const called = raise.called ?? 0;
    if (j.chance >= 0.5 && duel && (raise.folds ?? 0) >= 0.25) return `Checking is free. ${rival ?? 'They'} would fold the hands you beat, and when ${calls}, you’d ${called < 0.05 ? '' : 'only '}${wins(called)}.`;
return `Checking is free. If you ${verb} and ${calls}, you’d ${called >= 0.05 && called < j.chance - 0.1 ? 'only ' : ''}${wins(called)}.`;
  }
  const { called = 0, folds = 0 } = best;
  if (called >= 0.5) return `Even when ${calls}, you ${wins(called)}. So get more chips in.`;
  if (strong(best)) return `When ${calls}, you ${wins(called)}. With this many players, that’s worth a raise.`;
  const risk = best.action - j.already;
  if (folds > risk / (risk + j.pot)) return `${gone} ${times(folds)}, and that alone makes it worth it.`;
  return `It can win two ways. ${gone} ${times(folds)}, and otherwise you still ${wins(called)}.`;
}

/** What was right about a choice, short enough to read on the way to the next one. */
export function praise(hand: Hand, j: Judgement, action: Action, rival?: string): string | undefined {
  const v = verdict(j, action);
  const bet = hand.high ? 'raise' : 'bet';
  const other = doing(hand, v.best.action);
  if (j.loose && action !== FOLD) return 'Most good players fold cards like those at a full table.';
  if (action > 0) {
    if (v.best.action <= 0) {
      if (v.cost <= 1) return `That was close. ${other} was just as good.`;
      return strong(v.taken) ? undefined : `${other} would have been better. You were behind if ${rival ?? 'anyone'} called.`;
    }
    if (strong(v.taken)) return `Good ${bet}. You were probably ahead.`;
    return (v.taken.folds ?? 0) >= 0.5 ? `Good ${bet}. ${rival ? `${rival} often folds` : 'They often fold'} to that.` : undefined;
  }
  if (v.missed || (v.best.action !== action && v.cost > 1)) return missedBluff(j, action) || bluffing(j) ? undefined : `${other} would have been better.`;
  if (v.best.action !== action) return hand.street === PREFLOP && hand.high === hand.blind ? undefined : `That was close. ${other} was just as good.`;
  if (action === FOLD) return j.toCall && j.chance >= j.price ? (hand.street === RIVER || hand.street === PREFLOP ? 'Good fold. It was close.' : 'Good fold. There was probably more to pay later.') : hand.street === PREFLOP ? 'Good fold. Save your chips for better cards.' : 'Good fold. It cost too much for your chances.';
  if (hand.toCall) return j.chance >= j.price ? 'Good call. The price was right.' : 'Good call.';
  return hand.street > PREFLOP && j.chance * j.players < 0.9 ? 'Good check. There was nothing worth betting.' : undefined;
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
