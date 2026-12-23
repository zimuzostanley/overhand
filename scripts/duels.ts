// One-on-one, do the computer players live up to what the app says about them?
// And how long is a match? node scripts/duels.ts
import { DECK } from '../src/core/cards.ts';
import { CALL, FOLD, Hand, PREFLOP } from '../src/core/hand.ts';
import { decide, PLAYERS, STEADY } from '../src/core/players.ts';
import { draw, seeded } from '../src/core/random.ts';
import { strengths } from '../src/core/strength.ts';

const random = seeded(3);
const share = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1, b))}%`;
console.table(Object.values(PLAYERS).map(({ name, style, chips }) => {
  const n = { hands: 0, foldsFirst: 0, faced: 0, folds: 0, open: 0, bets: 0, air: 0 };
  const lengths: number[] = [];
  let won = 0;
  const matches = 150;
  for (let g = 0; g < matches; g++) {
    let stacks: number[] = [chips, chips];
    let count = 0;
    while (stacks[0]! > 0 && stacks[1]! > 0 && count < 500) {
      const hand = new Hand({ stacks, button: (g + count) % 2, blind: 2 * 2 ** Math.floor(count / 10), cards: draw(DECK, 9, random) });
      n.hands++;
      while (!hand.over) {
        const table = hand.street === PREFLOP ? undefined : strengths(hand.board);
        const me = hand.toAct;
        const a = decide(hand, me ? style : STEADY, table, random);
        if (me && hand.street === PREFLOP && a === FOLD) n.foldsFirst++;
        if (me && table && hand.high) { n.faced++; if (a === FOLD) n.folds++; }
        if (me && table && !hand.high) { n.open++; if (a !== CALL) n.bets++; }
        hand.act(a);
      }
      stacks = hand.finalStacks();
      count++;
    }
    lengths.push(count);
    if (!stacks[1]) won++;
  }
  lengths.sort((a, b) => a - b);
  return { name, 'folds before flop': share(n.foldsFirst, n.hands), 'folds to a bet': share(n.folds, n.faced), 'bets when checked to': share(n.bets, n.open), 'steady wins match': share(won, matches), 'hands, middle half': `${lengths[matches >> 2]} to ${lengths[(matches * 3) >> 2]}` };
}));
