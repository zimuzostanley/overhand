// The coach's view, drawn: how often you win beside how often you need to, and
// what anyone can count for themselves.
import { beats, helps, type Helps } from '../core/count.ts';
import { chasing, percent, priced, weigh } from '../core/explain.ts';
import type { Hand } from '../core/hand.ts';
import { needed, type Judgement } from '../core/judge.ts';
import { deckGrid } from './cards.ts';
import { h, type Child } from './dom.ts';
import { YOU } from './history.ts';

/** Your chance as a bar. When it's mostly from cards still to come, that part is lighter. The mark is how often a call needs to win. */
function chanceBar(hand: Hand, j: Judgement, need: number | undefined): HTMLElement {
  const held = chasing(hand, j) ? (j.held as number) : j.chance;
  return h(
    'div',
    { class: 'odds-bar', 'aria-hidden': 'true' },
    h('i', { style: `width:${held * 100}%` }),
    h('i', { class: 'later', style: `width:${(j.chance - held) * 100}%` }),
    need === undefined ? null : h('b', { style: `left:${need * 100}%` }),
  );
}

/** What to weigh, in order, with the answer last if it's wanted. */
export function reasoning(hand: Hand, j: Judgement, about: Parameters<typeof weigh>[2], answer?: Child): HTMLElement {
  const [chance, ...rest] = weigh(hand, j, about).map(([name, says]) => h('div', null, h('dt', null, name), h('dd', null, says)));
  return h('div', { class: 'weigh' }, h('dl', null, chance), chanceBar(hand, j, priced(hand) ? needed(hand, j) : undefined), h('dl', null, rest), answer);
}

/** The sum anyone can do in their head, when it comes out close enough to be worth knowing. */
function quickSum({ cards, draws, chance }: Helps): string {
  const [n, each] = [cards.length, draws * 2];
  return draws < 3 && Math.abs((n * each) / 100 - chance) <= 0.03 ? ` Quick way: ${n} × ${each} = ${n * each}%.` : '';
}

/** The cards that help you, picked out from the ones you can't see. */
function toCome(hand: Hand): Child {
  const found = helps(hand.hole(YOU), hand.board);
  if (!found) return null;
  const { cards, unseen, chance } = found;
  const says = `${cards.length} of ${unseen} cards help`;
  return [
    h('h3', null, 'Cards that help you'),
    cards.length ? deckGrid([...hand.hole(YOU), ...hand.board], (c) => (cards.includes(c) ? 'helps' : undefined), says) : null,
    h('p', null, cards.length ? `${says}. You’ll get one ${percent(chance)} of the time.${quickSum(found)}` : 'No single card gives you a better hand.'),
  ];
}

/** The hands that beat yours as things stand. */
function ahead(hand: Hand): Child {
  const found = beats(hand.hole(YOU), hand.board);
  if (!found) return null;
  const { ways, ahead: better, kinds } = found;
  const n = (x: number): string => x.toLocaleString('en');
  return [
    h('h3', null, 'Hands that beat you now'),
    better ? h('dl', { class: 'lines' }, kinds.map(([name, count]) => [h('dt', null, name), h('dd', null, n(count))])) : null,
    h('p', null, better ? `${n(better)} of ${n(ways)} possible hands.` : 'None.'),
  ];
}

/** Counted from the cards, with no guessing about anyone. */
export const counting = (hand: Hand): Child => h('div', { class: 'worked answer' }, toCome(hand), ahead(hand));
