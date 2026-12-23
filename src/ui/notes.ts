// Rules and words, told once, the first time they matter.
import { kindOf, score } from '../core/evaluate.ts';
import { BIG_BLIND, FLOP, PREFLOP, RIVER, TURN, type Hand } from '../core/hand.ts';
import { coming } from '../core/outs.ts';
import { wordOf } from '../core/words.ts';
import { YOU } from './history.ts';

export interface Note {
  readonly id: string;
  readonly text: string;
  /** The word it explains, and the story behind it. */
  readonly word?: string;
  readonly story?: string;
}

const named = (id: string): Note => {
  const w = wordOf(id);
  return { id, word: w.word, text: w.means, story: w.story };
};

/** What's worth explaining at your turn, most pressing first. */
export function noteFor(hand: Hand, told: readonly string[]): Note | undefined {
  const early = hand.street === PREFLOP;
  const made = early ? 0 : kindOf(score([...hand.hole(YOU), ...hand.board]));
  // With a price or cards to come to think about, the words can wait for a quieter turn.
  const quiet = early || (!hand.toCall && !coming(hand, YOU));
  const all: readonly (readonly [when: boolean, note: Note])[] = [
    [hand.toCall > 0 && hand.toCall === hand.stacks[YOU], named('all-in')],
    [hand.blind > BIG_BLIND, { id: 'doubled', text: 'The blinds have doubled, so sitting and waiting costs more. In a match they double every ten hands. Home tournaments do the same, or nobody would ever get to bed.' }],
    [hand.size > 2, { id: 'crowd', text: 'With more players at the table, somebody usually has something. Play fewer hands than you did one-on-one, and fold the rest.' }],
    [early && hand.high > hand.blind, { id: 'raised', text: 'A raise means you must pay more to stay in. Match it, raise again, or fold.' }],
    [!early && hand.toCall > 0, { id: 'price', text: 'The bar is how often you’d win. The mark is how often you need to, at this price. Short of the mark, fold. Well past it, pay.' }],
    [quiet && made === 5, named('flush')],
    [quiet && made === 6, named('full')],
    [early, named('blinds')],
    [early, named('button')],
    [quiet && hand.street === FLOP, named('flop')],
    [quiet && hand.street === TURN, named('turn')],
    [quiet && hand.street === RIVER, named('river')],
    [quiet && !early, named('pot')],
    [early && hand.toCall > 0, named('call')],
    [!early && !hand.toCall, named('bluff')],
  ];
  return all.find(([when, n]) => when && !told.includes(n.id))?.[1];
}
