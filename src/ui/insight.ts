// The coach's view, drawn: how often you win beside how often you need to, and
// what the others most likely hold.
import { against, countIt, percent, times } from '../core/explain.ts';
import type { Hand } from '../core/hand.ts';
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

/** Your chance taken apart: what one player could have, or each player when there are more. */
export function chanceTable(r: Round, hand: Hand, j: Judgement): Child {
  const [only, ...more] = j.versus;
  if (!only) return null;
  const alone = !more.length;
  const name = playerAt(r, only.seat).name;
  const rows: readonly (readonly [name: string, share: number | undefined, win: number])[] = alone
    ? only.groups.filter((g) => g.share >= 0.005).map((g) => [g.name, g.share, g.win])
    : j.versus.map((v) => [playerAt(r, v.seat).name, undefined, v.win]);
  const sum = countIt(hand, j.chance);
  const line = ([what, share, win]: (typeof rows)[number], last = false): Child =>
    h('tr', { class: last ? 'all' : undefined }, h('th', { scope: 'row' }, what), alone ? h('td', null, share === undefined ? '' : percent(share)) : null, h('td', null, h('div', null, h('b', null, percent(win)), h('i', { class: 'meter', style: `--share:${win * 100}%` }))));
  return h(
    'div',
    { class: 'worked answer' },
    h(
      'table',
      null,
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, alone ? `${name} could have` : 'Against'), alone ? h('th', { scope: 'col' }, 'How likely') : null, h('th', { scope: 'col' }, 'You’d win'))),
      h('tbody', null, rows.map((x) => line(x)), line([alone ? 'If you both stay in' : 'All of them at once', undefined, j.chance], true)),
    ),
    h('p', { class: 'note' }, `Nobody looks at ${alone ? `${name}’s` : 'their'} cards. These are all the cards ${alone ? name : 'they'} could have, and the ones that fit how ${alone ? `${name} has` : 'they’ve'} bet count for more.`),
    h('p', { class: 'note' }, 'Then the rest of the cards are dealt about 8,000 times, to see how often you’d win.'),
    sum ? h('p', null, `${sum} `, h('a', { href: '#lesson-outs' }, 'Practise counting')) : null,
  );
}
