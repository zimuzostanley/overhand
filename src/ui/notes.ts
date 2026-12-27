// Rules and words, offered when they matter. Nothing is shown until you ask.
import { kindOf, score } from '../core/evaluate.ts';
import { BIG_BLIND, FLOP, PREFLOP, RIVER, TURN, type Hand } from '../core/hand.ts';
import { coming } from '../core/outs.ts';
import { wordOf } from '../core/words.ts';
import { YOU } from './history.ts';

export interface Note {
  readonly id: string;
  readonly text: string;
}

const named = (id: string): Note => {
  const { word, means } = wordOf(id);
  return { id, text: `${word}: ${means.charAt(0).toLowerCase()}${means.slice(1)}` };
};

/** What's worth explaining at your turn: the most pressing thing not offered yet, or else whatever was offered longest ago. `told` is in order. */
export function noteFor(hand: Hand, told: readonly string[]): Note | undefined {
  const early = hand.street === PREFLOP;
  const made = early ? 0 : kindOf(score([...hand.hole(YOU), ...hand.board]));
  // With a price or cards to come to think about, the words can wait for a quieter turn.
  const quiet = early || (!hand.toCall && !coming(hand, YOU));
  const all: readonly (readonly [when: boolean, note: Note])[] = [
    [hand.toCall > 0 && hand.toCall === hand.stacks[YOU], named('all-in')],
    [hand.blind > BIG_BLIND, { id: 'doubled', text: 'The blinds have doubled, so waiting costs more.' }],
    [hand.size > 2, { id: 'crowd', text: 'The more players, the better your cards need to be.' }],
    [early && hand.high > hand.blind, { id: 'raised', text: 'After a raise, you must pay more to stay in.' }],
    [!early && hand.toCall > 0, { id: 'price', text: 'In a hint, the bar is how often you’d win. The mark is how often you need to.' }],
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
  const now = all.flatMap(([when, n]) => (when ? [n] : []));
  return now.sort((a, b) => told.indexOf(a.id) - told.indexOf(b.id))[0];
}
