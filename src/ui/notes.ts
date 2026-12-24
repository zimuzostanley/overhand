// Rules and words, offered when they matter. Nothing is shown until you ask.
import { kindOf, score } from '../core/evaluate.ts';
import { BIG_BLIND, FLOP, PREFLOP, RIVER, TURN, type Hand } from '../core/hand.ts';
import { coming } from '../core/outs.ts';
import { wordOf } from '../core/words.ts';
import { YOU } from './history.ts';

export interface Note {
  readonly id: string;
  /** The question it answers, on its button. */
  readonly name: string;
  readonly text: string;
  /** The story behind the word. */
  readonly story?: string;
}

const named = (id: string, name: string): Note => {
  const w = wordOf(id);
  return { id, name, text: w.means, story: w.story };
};

/** What's worth explaining at your turn: the most pressing thing not offered yet, or else whatever was offered longest ago. `told` is in order. */
export function noteFor(hand: Hand, told: readonly string[]): Note | undefined {
  const early = hand.street === PREFLOP;
  const made = early ? 0 : kindOf(score([...hand.hole(YOU), ...hand.board]));
  // With a price or cards to come to think about, the words can wait for a quieter turn.
  const quiet = early || (!hand.toCall && !coming(hand, YOU));
  const all: readonly (readonly [when: boolean, note: Note])[] = [
    [hand.toCall > 0 && hand.toCall === hand.stacks[YOU], named('all-in', 'What’s all in?')],
    [hand.blind > BIG_BLIND, { id: 'doubled', name: 'Why did the blinds go up?', text: 'The blinds have doubled, so sitting and waiting costs more. In a match they double every ten hands, so that it ends.' }],
    [hand.size > 2, { id: 'crowd', name: 'Why fold more here?', text: 'With more players at the table, somebody usually has something. Play fewer hands than you did one-on-one, and fold the rest.' }],
    [early && hand.high > hand.blind, { id: 'raised', name: 'What’s a raise?', text: 'A raise means you must pay more to stay in. Match it, raise again, or fold.' }],
    [!early && hand.toCall > 0, { id: 'price', name: 'What’s the bar?', text: 'The bar fills up to how often you’d win. The mark is how often you need to. Short of the mark, fold. Well past it, pay.' }],
    [quiet && made === 5, named('flush', 'What’s a flush?')],
    [quiet && made === 6, named('full', 'What’s a full house?')],
    [early, named('blinds', 'What’s a blind?')],
    [early, named('button', 'What’s the D?')],
    [quiet && hand.street === FLOP, named('flop', 'What’s the flop?')],
    [quiet && hand.street === TURN, named('turn', 'What’s the turn?')],
    [quiet && hand.street === RIVER, named('river', 'What’s the river?')],
    [quiet && !early, named('pot', 'What’s the pot?')],
    [early && hand.toCall > 0, named('call', 'What’s a call?')],
    [!early && !hand.toCall, named('bluff', 'What’s a bluff?')],
  ];
  const now = all.flatMap(([when, n]) => (when ? [n] : []));
  return now.sort((a, b) => told.indexOf(a.id) - told.indexOf(b.id))[0];
}
