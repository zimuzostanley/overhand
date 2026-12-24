// The coach's view, drawn: how often you win beside how often you need to, and
// what the others most likely hold.
import { against, times } from '../core/explain.ts';
import type { Judgement } from '../core/judge.ts';
import { h, type Child } from './dom.ts';
import { playerAt, type Round } from './history.ts';

/** Your chance as a bar, with a mark at the price. */
export const odds = (j: Judgement, words = against(j), more?: Child): HTMLElement =>
  h(
    'div',
    { class: 'odds' },
    h('div', { class: 'odds-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${j.chance * 100}%` }), h('b', { style: `left:${j.price * 100}%` })),
    h('p', null, words, more),
  );

const HAS: Readonly<Record<string, string>> = {
  'Pair of tens or higher': 'a high pair',
  'Smaller pair': 'a small pair',
  'An ace and a small card': 'an ace and a small card',
  'Something else': 'nothing special',
  'Better than the middle': 'more than what’s in the middle',
};
/** A group's name, to follow "has". */
const has = (name: string): string => HAS[name] ?? name.charAt(0).toLowerCase() + name.slice(1);

/** "Noor most likely has a pair", for whoever has done something to go on. */
export const likely = (r: Round, j: Judgement): Child =>
  j.reads.map(({ seat, groups }) => {
    const [first, second] = [...groups].sort((a, b) => b.share - a.share);
    if (!first) return null;
    const also = second && second.share > 0.2 ? `, or ${has(second.name)} (${times(second.share)})` : '';
    return h('p', null, `${playerAt(r, seat).name} most likely has ${has(first.name)} (${times(first.share)})${also}.`);
  });
