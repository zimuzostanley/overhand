// What beats what, always one tap away.
import { parse, rankOf, type Card } from '../core/cards.ts';
import { bestFive, KINDS, kindOf, makers, score } from '../core/evaluate.ts';
import { cardRow } from './cards.ts';
import { h } from './dom.ts';

const ROWS: readonly (readonly [cards: string, how: string])[] = [
  ['Ah Qc 9d 6s 3h', 'Half of all hands'],
  ['Ks Kd 9h 7c 4s', '42 in 100'],
  ['Js Jd 4h 4c As', '1 in 21'],
  ['8s 8d 8h Kc 5s', '1 in 47'],
  ['9s 8d 7d 6c 5h', '1 in 255'],
  ['Kh Jh 8h 5h 3h', '1 in 509'],
  ['Ts Td Th 6c 6s', '1 in 694'],
  ['7s 7d 7h 7c Qs', '1 in 4,165'],
  ['9c 8c 7c 6c 5c', '1 in 64,974'],
];

/** The cards that count, matching ones together and first. */
function tidy(cards: readonly Card[]): Card[] {
  const five = bestFive(cards);
  const alike = (c: Card): number => five.filter((d) => rankOf(d) === rankOf(c)).length;
  return five.sort((a, b) => alike(b) - alike(a) || rankOf(b) - rankOf(a));
}

/** Strongest first, with a line around the cards that make each one. The row you're on, even with only your own two cards, shows them in place of the example. */
export function orderList(yours?: readonly Card[], rarity = false): HTMLElement {
  const mine = yours && kindOf(score(yours));
  const row = (cards: readonly Card[], kind: number) => cardRow(cards, undefined, 0, kind ? makers(cards.slice(0, 2), cards.slice(2)) : cards.slice(0, 1));
  return h('ol', { class: 'order' }, ROWS.map(([cards, how], kind) => h('li', { 'aria-current': kind === mine ? 'true' : undefined }, h('span', { class: 'order-text' }, h('b', null, KINDS[kind]), kind === mine ? h('span', { class: 'note' }, 'You') : rarity ? h('span', { class: 'note' }, how) : null), row(yours && kind === mine ? tidy(yours) : parse(cards), kind))).reverse());
}
