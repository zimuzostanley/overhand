// The table: who sits where, what they've put in, and the cards.
import type { Card } from '../core/cards.ts';
import { bestFive, KINDS, kindOf, score } from '../core/evaluate.ts';
import { chips } from '../core/explain.ts';
import { CALL, FOLD, Hand, OVER, PREFLOP } from '../core/hand.ts';
import type { Point } from '../core/lessons.ts';
import { cardBack, cardRow, cardSpace } from './cards.ts';
import { pile } from './chips.ts';
import { h, type Child } from './dom.ts';
import { boardOf, handAt, isYou, known, nameAt, YOU, type Round } from './history.ts';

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
  /** The cards that make your hand, outlined. */
  readonly made?: readonly Card[] | undefined;
  /** Seats whose players aren't connected. */
  readonly away?: readonly number[] | undefined;
  /** What a lesson is talking about, outlined. */
  readonly point?: Point | undefined;
}

/** Clockwise from your left. Up to three sit across the top; five wrap round the sides. */
const place = (seat: number, others: number): string => (others < 5 ? `top${seat}` : (['left', 'top1', 'top2', 'top3', 'right'][seat - 1] as string));

export function felt({ round, reveal = false, fresh = 0, paid = 0, dealt, made, away = [], point }: FeltView, tap?: (seat: number) => void): HTMLElement {
  const hand = handAt(round);
  const say = statuses(round);
  const waiting = dealt !== undefined;
  const board = boardOf(round).slice(0, dealt);
  const shown = hand.showdown;
  const winners = hand.over && !waiting ? new Set(hand.pots().flatMap((p) => p.winners)) : new Set<number>();
  const best = shown && !waiting ? [...winners].flatMap((w) => bestFive([...hand.hole(w), ...board])) : undefined;
  const final = hand.over && !waiting ? hand.finalStacks() : hand.stacks;

  const pointed = (what: number | string): boolean => (Array.isArray(point) ? point.includes(what) : point === what);

  /** What someone has, once the cards are up. */
  const has = (i: number): string => {
    const kind = kindOf(score([...hand.hole(i), ...board]));
    return kind ? (KINDS[kind] as string) : board.length < 5 ? 'Nothing yet' : 'Nothing';
  };

  const seat = (i: number): Child => {
    const you = isYou(round, i);
    const front = i === YOU;
    const out = hand.folded[i] as boolean;
    const open = you || ((reveal || (shown && !out)) && known(hand, i));
    const lit = best && !out ? (winners.has(i) ? best : []) : undefined;
    const cards = !open ? (out ? null : h('span', { class: 'cards' }, cardBack(), cardBack())) : cardRow(hand.hole(i), lit, 0, you ? made : undefined);
    const name = nameAt(round, i);
    const status = winners.has(i) ? `Wins ${wonBy(hand, i)}` : away.includes(i) && !out ? 'Away' : shown && !out && known(hand, i) ? has(i) : say[i];
    const text = h('span', { class: 'seat-text' }, h('span', { class: 'seat-name' }, h('span', null, name), i === hand.button ? h('i', { class: pointed('dealer') ? 'dealer point' : 'dealer', title: 'Dealer', 'aria-label': 'Dealer' }, 'D') : null), h('span', { class: 'seat-chips' }, you || hand.size === 2 ? chips(final[i] as number) : String(final[i])), h('span', { class: 'seat-say' }, status || '\u00a0'));
    const cls = ['seat', front ? 'you' : '', out ? 'out' : '', !point && hand.toAct === i ? 'acting' : '', !point && winners.has(i) ? 'won' : '', pointed(i) ? 'point' : ''].filter(Boolean).join(' ');
    const style = front || hand.size === 2 ? undefined : `grid-area:${place(i, hand.size - 1)}`;
    return you || !tap ? h('div', { class: cls, style }, text, cards) : h('button', { type: 'button', class: cls, style, title: `How ${name} plays`, onclick: () => tap(i) }, text, cards);
  };


  const pot = hand.pot - hand.unmatched;
  // Once it's won, it's in the winner's pile.
  const inPot = hand.over && !waiting ? 0 : pot;
  const duel = hand.size === 2;
  // One-on-one there's room for everyone's chips, all to the same scale so the piles can be compared.
  const heap = (chips: number, fresh = 0): SVGSVGElement => pile(chips, 4, 3, fresh, 'left');
  const thePot = h('div', { class: pointed('pot') ? 'pot point' : 'pot' }, duel ? heap(inPot, paid) : pile(inPot, 6, 2, paid), h('span', { class: hand.over && !waiting ? 'pot-text spent' : 'pot-text' }, `Pot ${pot}`));
  const shared = h(
    'div',
    { class: 'shared' },
    h('div', { class: 'middle-name' }, 'Shared cards'),
    h('div', { class: pointed('middle') ? 'middle point' : 'middle', role: 'group', 'aria-label': hand.street === PREFLOP ? 'No cards in the middle yet' : 'In the middle' }, [...cardRow(board, hand.street === OVER && best ? best : undefined, fresh, made).childNodes], Array.from({ length: 5 - board.length }, cardSpace)),
  );

  // Chips down the left, each beside the cards they go with: theirs, the pot, yours.
  if (duel) return h('div', { class: 'felt seats2' }, heap(final[1] as number), seat(1), thePot, shared, heap(final[YOU] as number), seat(YOU));
  return h('div', { class: `felt seats${hand.size}` }, h('div', { class: 'felt-top' }, hand.stacks.map((_, i) => (i === YOU ? null : seat(i))), thePot), shared, seat(YOU));
}

/** Remembers what was on the table, so that new cards and chips can arrive. */
export function arrivals(): { since(r: Round, dealt?: number): { readonly fresh: number; readonly paid: number }; clear(): void } {
  let cards = 0;
  let chips = 0;
  return {
    since(r, dealt) {
      const count = dealt ?? boardOf(r).length;
      const { pot } = handAt(r);
      const out = { fresh: Math.max(0, count - cards), paid: Math.max(0, pot - chips) };
      [cards, chips] = [count, pot];
      return out;
    },
    clear() {
      cards = chips = 0;
    },
  };
}
