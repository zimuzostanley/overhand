// What the coach says about well-known starting hands, over many hidden deals.
import { DECK, parse } from '../src/core/cards.ts';
import { BUY_IN, CALL, FOLD } from '../src/core/hand.ts';
import { judge, verdict } from '../src/core/judge.ts';
import { PLAYERS } from '../src/core/players.ts';
import { draw, seeded } from '../src/core/random.ts';

const size = Number(process.argv[2] ?? 6);
const all = Object.values(PLAYERS).map((p) => p.style);
const styles = [undefined, ...all].slice(0, size);
for (const [name, button] of [['first to act', size === 2 ? 0 : size - 3], ['dealer', 0]] as const) {
  for (const two of ['As Ad', 'Ks Kd', 'Qs Qd', 'As Ks', 'Ac Qd', '7s 7d', 'Ts 9s', 'Kc 9d', 'Ac 4d', '7c 2d', '3s 2s']) {
    const mine = parse(two);
    // Swap the suits round: the same hand, but a fresh set of deals.
    const answers = [0, 1, 2].map((turn) => {
      const cards = mine.map((c) => (c & ~3) | (((c & 3) + turn) & 3));
      const rest = draw(DECK.filter((c) => !cards.includes(c)), size * 2 + 3, seeded(turn));
      const start = { stacks: styles.map(() => BUY_IN), button, cards: [...cards, ...rest] };
      const actions = size > 3 && name === 'dealer' ? Array.from({ length: size - 3 }, () => FOLD) : [];
      const t = performance.now();
      const j = judge({ start, actions, styles });
      const v = verdict(j, CALL);
      return `${v.best.action === FOLD ? 'fold' : v.best.action === CALL ? 'CALL' : `raise ${v.best.action}`} (${j.options.map((o) => `${o.worth.toFixed(1)}±${o.doubt.toFixed(1)}`).join(' ')}) ${(performance.now() - t).toFixed(0)}ms`;
    });
    console.log(size, name.padEnd(12), two, answers.join('  |  '));
  }
}
