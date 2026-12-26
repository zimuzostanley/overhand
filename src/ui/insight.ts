// The coach's view, drawn: how often you win beside how often you need to, and
// what anyone can count for themselves.
import { beats, helps, type Helps } from '../core/count.ts';
import { against, percent } from '../core/explain.ts';
import type { Hand } from '../core/hand.ts';
import type { Judgement } from '../core/judge.ts';
import { deckGrid } from './cards.ts';
import { h, type Child } from './dom.ts';
import { YOU } from './history.ts';

/** Your chance as a bar, with a mark at the price. */
export const odds = (j: Judgement, words = against(j), more?: Child): HTMLElement =>
  h(
    'div',
    { class: 'odds' },
    h('div', { class: 'odds-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${j.chance * 100}%` }), h('b', { style: `left:${j.price * 100}%` })),
    h('p', null, words, more),
  );

/** The sum anyone can do in their head, when it comes out close enough to be worth knowing. */
function quickSum({ cards, draws, chance }: Helps): string | undefined {
  if (draws > 2) return undefined;
  const [n, each] = [cards.length, draws * 2];
  return Math.abs((n * each) / 100 - chance) <= 0.05 ? `Quick way: ${n} times ${each} is about ${n * each}%.` : undefined;
}

/** The cards that help you, picked out from the ones you can't see. */
function toCome(hand: Hand): Child {
  const found = helps(hand.hole(YOU), hand.board);
  if (!found) return null;
  const { cards, kinds, unseen, draws, chance } = found;
  const n = cards.length;
  const seen = [...hand.hole(YOU), ...hand.board];
  const as = (name: string): string => (/^(pair|straight|flush|full)/.test(name) ? `a ${name}` : name);
  const come = draws === 3 ? 'Three come next' : draws === 2 ? 'Two are still to come' : 'One is still to come';
  return [
    h('h3', null, 'Cards that help you'),
    n ? deckGrid(seen, (c) => (cards.includes(c) ? 'helps' : undefined), `${n} of the ${unseen} cards you can’t see help you`) : null,
    h('p', null, n ? kinds.length === 1 ? `${n} of the ${unseen} cards you can’t see would give you ${as(kinds[0]?.[0] ?? '')}.` : `${n} of the ${unseen} cards you can’t see would help: ${kinds.map(([name, count]) => `${count} for ${as(name)}`).join(', ')}.` : 'No single card would make you a better kind of hand.'),
    n ? h('p', null, `${come}, so you get one ${percent(chance)} of the time.`, ' ', quickSum(found)) : null,
  ];
}

/** The hands that beat yours as things stand. */
function ahead(hand: Hand): Child {
  const found = beats(hand.hole(YOU), hand.board);
  if (!found) return null;
  const { ways, ahead: better, level, kinds } = found;
  const n = (x: number): string => x.toLocaleString('en');
  return [
    h('h3', null, 'Hands that beat you now'),
    kinds.length ? h('dl', { class: 'lines' }, kinds.map(([name, count]) => [h('dt', null, name), h('dd', null, n(count))])) : null,
    h('p', null, `${better ? `That’s ${n(better)} of the ${n(ways)} two-card hands someone could have, or ${percent(better / ways)}.` : `None of the ${n(ways)} two-card hands someone could have beats you.`}${level ? ` Another ${n(level)} ${level === 1 ? 'is' : 'are'} level with you.` : ''}`),
    h('p', { class: 'note' }, `Your chance of winning is a different number, because ${hand.board.length < 5 ? 'more cards are coming and ' : ''}how people bet is a clue to what they have.`),
  ];
}

/** Counted from the cards, with no guessing about anyone. */
export const counting = (hand: Hand): Child => h('div', { class: 'worked answer' }, toCome(hand), ahead(hand), h('p', null, h('a', { href: '#lesson-outs' }, 'Practise counting')));
