// Rules, told once, the first time they matter.
import { BIG_BLIND, FLOP, PREFLOP, RIVER, TURN, type Hand } from '../core/hand.ts';
import { YOU } from './history.ts';

export interface Note {
  readonly id: string;
  readonly text: string;
}

/** What's worth explaining at your turn, most pressing first. */
export function noteFor(hand: Hand, told: readonly string[]): Note | undefined {
  const all: (Note & { readonly when: boolean })[] = [
    { id: 'all-in', when: hand.toCall > 0 && hand.toCall === hand.stacks[YOU], text: 'Calling here takes every chip you have. That’s going all in. You can’t be made to fold after that, and you can only win as much from each player as you put in.' },
    { id: 'crowd', when: hand.size > 2, text: 'With more players at the table, somebody usually has something. Play fewer hands than you did one-on-one, and fold the rest.' },
    { id: 'raised', when: hand.street === PREFLOP && hand.high > BIG_BLIND, text: 'A raise means you must pay more to stay in. Match it, raise again, or fold.' },
    { id: 'price', when: hand.street > PREFLOP && hand.toCall > 0, text: 'The bar is how often you win. The mark is how often you need to, for this price. If the bar gets past it, pay.' },
    { id: 'blinds', when: hand.street === PREFLOP, text: `Someone always pays 1 and someone 2 before the cards come. They’re called blinds, and you take turns. Without them you could wait for aces all day.` },
    { id: 'flop', when: hand.street === FLOP, text: 'These three cards are called the flop, and everyone shares them.' },
    { id: 'turn', when: hand.street === TURN, text: 'The fourth card is called the turn.' },
    { id: 'river', when: hand.street === RIVER, text: 'The fifth and last card is called the river.' },
  ];
  return all.find((n) => n.when && !told.includes(n.id));
}
