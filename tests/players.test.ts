import { describe, expect, it } from 'vitest';
import { DECK } from '../src/core/cards.ts';
import { DUEL, FOLD, Hand } from '../src/core/hand.ts';
import { decide, PLAYERS, STEADY } from '../src/core/players.ts';
import { draw, seeded } from '../src/core/random.ts';
import { strengths } from '../src/core/strength.ts';

describe('one-on-one', () => {
  it('plays the way the app says', () => {
    const random = seeded(8);
    const of = (id: keyof typeof PLAYERS) => {
      const n = { faced: 0, folds: 0, open: 0, bets: 0 };
      for (let g = 0; g < 500; g++) {
        const hand = new Hand({ stacks: [DUEL, DUEL], button: g % 2, cards: draw(DECK, 9, random) });
        while (!hand.over) {
          const table = hand.board.length ? strengths(hand.board) : undefined;
          const a = decide(hand, hand.toAct ? PLAYERS[id].style : STEADY, table, random);
          if (hand.toAct && table) {
            if (hand.high) { n.faced++; if (a === FOLD) n.folds++; }
            else { n.open++; if (a > 0) n.bets++; }
          }
          hand.act(a);
        }
      }
      return { folds: n.folds / n.faced, bets: n.bets / n.open };
    };
    const [robin, noor, kit, alex] = [of('robin'), of('noor'), of('kit'), of('alex')];
    expect(robin.folds).toBeLessThan(0.2);
    expect(alex.folds).toBeGreaterThan(0.6);
    expect(noor.bets).toBeLessThan(0.4);
    expect(kit.bets).toBeGreaterThan(0.65);
  });
});
