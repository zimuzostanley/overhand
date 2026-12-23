// What beats what, always one tap away.
import { parse } from '../core/cards.ts';
import { KINDS } from '../core/evaluate.ts';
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

/** Strongest first. `mine` is the kind you hold now. */
export const orderList = (mine?: number): HTMLElement =>
  h('ol', { class: 'order' }, ROWS.map(([cards, how], kind) => h('li', { 'aria-current': kind === mine ? 'true' : undefined }, h('span', { class: 'order-text' }, h('b', null, KINDS[kind]), h('span', { class: 'note' }, kind === mine ? 'You have this now' : how)), cardRow(parse(cards)))).reverse());
