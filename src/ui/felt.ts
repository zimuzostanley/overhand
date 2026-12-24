// The table: who sits where, what they've put in, and the cards.
import { bestFive } from '../core/evaluate.ts';
import { chips } from '../core/explain.ts';
import { CALL, FOLD, Hand, OVER, PREFLOP } from '../core/hand.ts';
import type { Point } from '../core/lessons.ts';
import { cardBack, cardRow, cardSpace } from './cards.ts';
import { pile } from './chips.ts';
import { h, type Child } from './dom.ts';
import { boardOf, handAt, playerAt, YOU, type Round } from './history.ts';

/** What each seat last did on this street. */
function statuses(r: Round): string[] {
  const hand = new Hand(r.start);
  const say = r.start.stacks.map(() => '');
  say[hand.smallBlind] = `Small blind ${hand.paid[hand.smallBlind]}`;
  say[hand.bigBlind] = `Big blind ${hand.paid[hand.bigBlind]}`;
  for (const a of r.actions) {
    const { toAct: me, street, toCall, high, everything } = hand;
    const allIn = a > 0 ? a === everything : a === CALL && toCall > 0 && toCall === hand.stacks[me];
    const said = a === FOLD ? 'Folded' : a === CALL ? (toCall ? `Calls ${toCall}` : 'Checks') : high ? `Raises to ${a}` : `Bets ${a}`;
    hand.act(a);
    if (hand.street !== street && !hand.over) say.forEach((s, i) => { if (s !== 'Folded' && !s.startsWith('All in')) say[i] = ''; });
    if (hand.street === street || a === FOLD || allIn || hand.over) say[me] = allIn ? `All in${a > 0 ? `, ${a}` : ''}` : said;
  }
  return say;
}

/** Chips a winner takes from the pot, without any that were only handed back. */
export function wonBy(hand: Hand, seat: number): number {
  const paid = hand.paid[seat] as number;
  const back = paid === Math.max(...hand.paid) ? hand.unmatched : 0;
  return (hand.finalStacks()[seat] as number) - (hand.stacks[seat] as number) - back;
}

export interface FeltView {
  readonly round: Round;
  /** Turn everyone's cards up. */
  readonly reveal?: boolean;
  /** Cards in the middle that weren't there a moment ago. */
  readonly fresh?: number;
  /** Chips in the pot that weren't there a moment ago. */
  readonly paid?: number;
  /** Everyone's all in and the rest is still being dealt: how many cards are out so far. */
  readonly dealt?: number | undefined;
  /** What a lesson is talking about, outlined. */
  readonly point?: Point | undefined;
}

/** Clockwise from your left. Up to three sit across the top; five wrap round the sides. */
const place = (seat: number, others: number): string => (others < 4 ? `top${seat}` : (['left', 'top1', 'top2', 'top3', 'right'][seat - 1] as string));

export function felt({ round, reveal = false, fresh = 0, paid = 0, dealt, point }: FeltView, tap?: (seat: number) => void): HTMLElement {
  const hand = handAt(round);
  const say = statuses(round);
  const waiting = dealt !== undefined;
  const board = boardOf(round).slice(0, dealt);
  const shown = hand.showdown;
  const winners = hand.over && !waiting ? new Set(hand.pots().flatMap((p) => p.winners)) : new Set<number>();
  const best = shown && !waiting ? [...winners].flatMap((w) => bestFive([...hand.hole(w), ...board])) : undefined;
  const final = hand.over && !waiting ? hand.finalStacks() : hand.stacks;

  const pointed = (what: number | string): boolean => (Array.isArray(point) ? point.includes(what) : point === what);

  const seat = (i: number): Child => {
    const you = i === YOU;
    const out = hand.folded[i] as boolean;
    const open = you || reveal || (shown && !out);
    const lit = best && !out ? (winners.has(i) ? best : []) : undefined;
    const cards = !open ? (out ? null : h('span', { class: 'cards' }, cardBack(), cardBack())) : cardRow(hand.hole(i), lit);
    const name = you ? 'You' : playerAt(round, i).name;
    const status = winners.has(i) ? `Wins ${wonBy(hand, i)}` : say[i];
    const text = h('span', { class: 'seat-text' }, h('span', { class: 'seat-name' }, name, i === hand.button ? h('i', { class: pointed('dealer') ? 'dealer point' : 'dealer', title: 'Dealer', 'aria-label': 'Dealer' }, 'D') : null), h('span', { class: 'seat-chips' }, you || hand.size === 2 ? chips(final[i] as number) : String(final[i])), h('span', { class: 'seat-say' }, status || '\u00a0'));
    const cls = ['seat', you ? 'you' : '', out ? 'out' : '', !point && hand.toAct === i ? 'acting' : '', !point && winners.has(i) ? 'won' : '', pointed(i) ? 'point' : ''].filter(Boolean).join(' ');
    const style = you ? undefined : `grid-area:${place(i, hand.size - 1)}`;
    return you || !tap ? h('div', { class: cls, style }, text, cards) : h('button', { type: 'button', class: cls, style, title: `How ${name} plays`, onclick: () => tap(i) }, text, cards);
  };

  // What the middle row is, and how much of it is still to come.
  const left = 5 - board.length;
  const middle = hand.over && !waiting ? 'Shared cards' : left === 5 ? 'Five shared cards will go here' : left ? `Shared cards, ${left} more to come` : 'Shared cards, all five';

  // One-on-one there's room for everyone's chips. A bigger table shows the pot's. Once it's won, it's in the winner's pile.
  const stack = (i: number): Child => (hand.size === 2 ? h('div', { class: `stack-of${i === YOU ? ' mine' : ''}` }, pile(final[i] as number, 4, 3)) : null);
  const pot = hand.pot - hand.unmatched;
  const inPot = hand.over && !waiting ? 0 : pot;
  // One-on-one the pot is 120 at most, so one row of stacks holds it, only as wide as it needs to be.
  const heap = hand.size === 2 ? pile(inPot, Math.max(1, Math.ceil(inPot / 10)), 1, paid) : pile(inPot, 6, 2, paid);

  return h(
    'div',
    { class: `felt seats${hand.size}` },
    h('div', { class: 'felt-top' }, hand.stacks.map((_, i) => (i === YOU ? null : [stack(i), seat(i)])), h('div', { class: pointed('pot') ? 'pot point' : 'pot' }, heap, h('span', { class: 'pot-text' }, 'Pot ', h('b', null, String(pot))))),
    h('div', { class: 'middle-name' }, middle),
    h('div', { class: pointed('middle') ? 'middle point' : 'middle', role: 'group', 'aria-label': hand.street === PREFLOP ? 'No cards in the middle yet' : 'In the middle' }, [...cardRow(board, hand.street === OVER && best ? best : undefined, fresh).childNodes], Array.from({ length: 5 - board.length }, cardSpace)),
    h('div', { class: 'your-row' }, stack(YOU), seat(YOU)),
  );
}
