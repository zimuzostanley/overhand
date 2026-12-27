// What the table says and the buttons under it, whoever you're playing.
import { comboOf, suitOf, type Card } from '../core/cards.ts';
import { beats, type Beats } from '../core/count.ts';
import { brief, describe, describeTwo, everyones, kicker, kindOf, score } from '../core/evaluate.ts';
import { actionDone, actionLabel, amounts, chips } from '../core/explain.ts';
import { CALL, FOLD, Hand, type Action } from '../core/hand.ts';
import { equity, foldsAtATable } from '../core/judge.ts';
import { coming } from '../core/outs.ts';
import { PREFLOP_RANK } from '../core/strength.ts';
import { effect, h, type Child, type Signal } from './dom.ts';
import { boardOf, handAt, isYou, known, nameAt, playerAt, YOU, type Round } from './history.ts';
import { orderList } from './order.ts';
import { iconButton } from './widgets.ts';

/** Your cards in words: what you hold now, not what you might get. */
export function holding(hand: Hand, seat = YOU, board: readonly Card[] = hand.board): string {
  const hole = hand.hole(seat);
  if (!board.length) return describeTwo(...hole);
  const all = score([...hole, ...board]);
  if (!kindOf(all)) return board.length < 5 ? 'nothing yet' : 'nothing';
  const text = describe(all);
  return everyones(all, hole) ? `${text}, but it’s in the middle, so everyone has it` : text;
}

/** What it costs to go on. */
export const priceLine = (hand: Hand): string => (hand.toCall ? `Pay ${hand.toCall} to stay in, or fold.` : 'Nobody has bet, so you can check for free, or bet.');

/** The suit you're one short of. */
function suitName(hand: Hand): string {
  const all = [...hand.hole(YOU), ...hand.board].map(suitOf);
  return ['spade', 'heart', 'diamond', 'club'][[0, 1, 2, 3].find((s) => all.filter((x) => x === s).length === 4) ?? 0] as string;
}

/** What you've got, for the top of the panel: a word on your two cards, and then the name of your hand. */
function heading(now: Hand): string {
  const { board } = now;
  const hole = now.hole(YOU);
  if (!board.length) {
    const rank = PREFLOP_RANK[comboOf(...hole)] as number;
    if (now.toAct === YOU && now.toCall && foldsAtATable(now)) return now.live === 2 ? 'Too weak to pay a raise' : rank > 0.5 ? `Too weak for ${now.live} players` : 'Weak cards';
    return rank > 0.88 ? 'Great cards' : rank > 0.68 ? 'Good cards' : rank > 0.4 ? 'So-so cards' : 'Weak cards';
  }
  const all = score([...hole, ...board]);
  if (!kindOf(all)) return board.length < 5 ? 'Nothing yet' : 'Nothing';
  const text = brief(all);
  return everyones(all, hole) ? `Everyone has ${text}` : text.replace(/^./, (c) => c.toUpperCase());
}

/** The one thing most worth knowing about it, counted from the cards alone. */
function fact(now: Hand): string {
  if (!now.board.length) {
    const tenth = Math.min(9, Math.round((PREFLOP_RANK[comboOf(...now.hole(YOU))] as number) * 10));
    return tenth ? `Better than ${tenth} in 10 hands.` : 'About as bad as it gets.';
  }
  const draw = coming(now, YOU);
  if (draw) return draw.what === 'a flush' ? `Any ${suitName(now)} makes a flush. ${draw.count} left.` : `${draw.count} cards make ${draw.what}.`;
  const { ways, ahead, level } = beats(now.hole(YOU), now.board) as Beats;
  if (level > ways / 2) return 'Level with most hands.';
  if (!ahead) return 'Nothing beats it.';
  const n = Math.round(((ways - ahead - level) / ways) * 10);
  return n <= 0 ? 'Almost every hand beats it.' : n >= 10 ? 'Beats almost every hand.' : `Beats ${n} in 10 hands.`;
}

/** Your cards in two short lines, the same whoever's turn it is. */
export const yourCards = (now: Hand): Child => (now.folded[YOU] ? null : [h('h2', null, heading(now)), h('p', null, fact(now))]);

/** The hand told back, a line for each thing that happened. */
function story(r: Round): string[] {
  const hand = new Hand(r.start);
  const lines: string[] = [];
  for (const a of r.actions) {
    const { street, toAct } = hand;
    lines.push(actionDone(hand, a, isYou(r, toAct) ? undefined : playerAt(r, toAct).name));
    hand.act(a);
    if (hand.street !== street && !hand.over) lines.push(['', 'The flop is dealt', 'The turn is dealt', 'The river is dealt'][hand.street] as string);
  }
  return lines;
}

/** Who won and what with, and nothing about how well you played. */
export function outcome(r: Round): string {
  const hand = handAt(r);
  const scores = hand.showdown ? hand.scores() : undefined;
  const main = hand.pots(scores)[0]?.winners ?? [];
  const w = main[0] as number;
  const name = (i: number) => nameAt(r, i);
  // Two flushes need telling apart, and one doesn't.
  const alike = scores?.some((x, i) => x >= 0 && !main.includes(i) && kindOf(x) === kindOf(scores[w] as number));
  const withWhat = scores ? ` with ${(alike ? describe : brief)(scores[w] as number)}` : hand.size > 2 ? '. Everyone else folded' : `. ${name(hand.folded[0] ? 0 : 1)} folded`;
  if (main.length > 1) return `${main.map(name).join(' and ')} share the pot${withWhat}`;
  return `${name(w)} ${isYou(r, w) ? 'win' : 'wins'}${withWhat}`;
}

/** Which side card settled it, and any side pot. What everyone held is on their seat. */
export function details(r: Round): string[] {
  const hand = handAt(r);
  if (!hand.showdown) return [];
  const scores = hand.scores();
  const [main, ...side] = hand.pots(scores);
  const name = (i: number) => nameAt(r, i);
  const top = main?.winners[0] as number;
  const out = scores.flatMap((s, i) => {
    const by = s < 0 || main?.winners.includes(i) ? undefined : kicker(scores[top] as number, s);
    return by ? [`${name(i)} had the same, but ${isYou(r, top) ? 'your' : `${name(top)}’s`} ${by} wins.`] : [];
  });
  for (const p of side) out.push(`${p.winners.map(name).join(' and ')} won ${p.amount} on the side, from bets that shorter stacks couldn’t match.`);
  return out;
}

/** How much to bet, in place of the three buttons. Tapping one bets it. */
export function sizer(hand: Hand, done: (a: Action) => void, back: () => void, disabled: () => boolean = () => false): Child {
  return h('div', { class: 'acts sizer' }, iconButton('back', 'Back', back), amounts(hand).map(([name, n]) => h('button', { type: 'button', class: 'act', disabled, onclick: () => done(n) }, h('b', null, name), h('small', null, hand.high ? `to ${n}` : chips(n)))));
}

/** Everyone's all in: your chance as the cards come. What each has is on their seat. */
export function watching(r: Round, n: number): Child {
  const now = handAt(r);
  if (now.folded[YOU] || r.watching) return h('h2', null, 'All in');
  const x = equity(now.stacks.flatMap((_, i) => (now.folded[i] ? [] : [now.hole(i)])), boardOf(r).slice(0, n));
  const tenths = Math.round(x * 10);
  const says = x === 0 ? 'Nothing can save you now' : x === 1 ? 'You can’t lose from here' : tenths <= 0 ? 'You almost never win from here' : tenths >= 10 ? 'You almost always win from here' : `You win ${tenths} in 10 from here`;
  return h('div', { class: 'stack' }, h('h2', null, says), h('div', { class: 'odds-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${x * 100}%` })));
}

/** What beats what, with your row marked. */
export function ranking(now: Hand, board: readonly Card[], close: () => void): Child {
  const yours = now.folded[YOU] || !known(now, YOU) ? undefined : [...now.hole(YOU), ...board];
  return h('div', { class: 'stack' }, h('div', { class: 'bar-line' }, h('h2', null, 'What beats what'), iconButton('close', 'Close', close)), h('p', { class: 'note' }, 'Strongest first'), orderList(yours));
}

/** Opens or shuts that list, with your row in view. */
export function flipRanking(open: Signal<boolean>): void {
  open.set(!open.peek());
  if (open.peek()) requestAnimationFrame(() => document.querySelector('.order [aria-current]')?.scrollIntoView({ block: 'nearest' }));
  else document.querySelector('main')?.scrollTo({ top: 0 });
}

/** Fold, check or call, bet or raise. */
export function acts(now: Hand, disabled: () => boolean, choose: (a: Action) => void, raise: () => void): Child {
  const button = (label: string, means: string, go: () => void) => h('button', { type: 'button', class: 'act', disabled, onclick: go }, h('b', null, label), h('small', null, means));
  return h(
    'div',
    { class: 'acts' },
    now.toCall ? button('Fold', 'give up', () => choose(FOLD)) : null,
    button(actionLabel(now, CALL), now.toCall ? 'stay in' : 'free', () => choose(CALL)),
    now.canRaise ? button(now.high ? 'Raise' : 'Bet', now.high ? 'bet more' : 'put chips in', raise) : null,
  );
}

/** For screen readers: what happened, and what you have to choose about. */
export function yourTurn(r: Round): string {
  const now = handAt(r);
  const lines = story(r);
  return [...lines.slice(lines.findLastIndex((l) => l.startsWith('You ')) + 1), `Your turn. You have ${holding(now)}`, now.toCall ? `${now.toCall} to call` : 'You can check'].join('. ');
}

/** A second tap this soon was meant for the button that was there before. */
const DOUBLE_TAP = 300;

/** The row of buttons under the table. They're new each time, so the keyboard is kept beside them and not back at the top of the page. */
export function buttonBar(buttons: () => Child, changes: () => void): HTMLElement {
  const bar = h('div', { class: 'study-bar', tabindex: -1 }, buttons);
  let tapped = -Infinity;
  let keyed = false;
  bar.addEventListener('click', (e) => {
    keyed = e.detail === 0;
    if (!keyed && e.timeStamp - tapped < DOUBLE_TAP) e.stopPropagation();
    else tapped = e.timeStamp;
  }, true);
  effect(() => {
    changes();
    if (keyed) requestAnimationFrame(() => { if (document.activeElement === document.body) bar.focus({ preventScroll: true }); });
  });
  return bar;
}

/** Between cards when everyone is all in, and nothing's left but to watch. */
const SUSPENSE = 1300;

/** Everyone's all in: one card at a time, with the hands face up. Gives back a way to stop. */
export function runOut(dealt: Signal<number | undefined>): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const again = () => {
    timer = setTimeout(() => {
      const n = dealt.peek();
      if (n === undefined) return;
      dealt.set(n === 0 ? 3 : n < 5 ? n + 1 : undefined);
      if (n < 5) again();
    }, SUSPENSE);
  };
  again();
  return () => clearTimeout(timer);
}
