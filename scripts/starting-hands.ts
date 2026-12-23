// Writes data/starting.json: how often each starting hand wins against one to five random ones.
import { writeFileSync } from 'node:fs';
import { chartCell, DECK } from '../src/core/cards.ts';
import { score } from '../src/core/evaluate.ts';
import { seeded } from '../src/core/random.ts';

const DEALS = 400_000;
const random = seeded(7);
const out: number[][] = [];
for (let hi = 12; hi >= 0; hi--) {
  for (let lo = 12; lo >= 0; lo--) {
    // Above the diagonal: same suit. Below it: two suits.
    const [r1, r2] = [hi, lo];
    const mine = hi > lo ? [r1 * 4, r2 * 4] : [r1 * 4, r2 * 4 + 1];
    if (chartCell(mine[0]!, mine[1]!) !== out.length) throw new Error('Wrong cell');
    const deck = DECK.filter((c) => !mine.includes(c));
    const wins = [0, 0, 0, 0, 0];
    for (let d = 0; d < DEALS; d++) {
      for (let i = 0; i < 15; i++) {
        const j = i + Math.floor(random() * (deck.length - i));
        [deck[i], deck[j]] = [deck[j]!, deck[i]!];
      }
      const board = deck.slice(0, 5);
      const me = score([...mine, ...board]);
      let ties = 1;
      for (let k = 0; k < 5; k++) {
        const them = score([deck[5 + 2 * k]!, deck[6 + 2 * k]!, ...board]);
        if (them > me) break;
        if (them === me) ties++;
        wins[k]! += 1 / ties;
      }
    }
    out.push(wins.map((w) => Math.round((w / DEALS) * 1000) / 1000));
  }
}
writeFileSync('data/starting.json', `[\n${out.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
