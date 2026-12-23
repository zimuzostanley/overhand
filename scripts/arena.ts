// Lets the computer players loose on each other and on the coach's advice, to
// check that they play like people and that good advice wins chips.
import { DECK, comboOf } from '../src/core/cards.ts';
import { BUY_IN, BIG_BLIND, FOLD, CALL, Hand, OVER, PREFLOP, type Action } from '../src/core/hand.ts';
import { judge, verdict } from '../src/core/judge.ts';
import { decide, PLAYERS, STEADY, type Style } from '../src/core/players.ts';
import { draw, seeded } from '../src/core/random.ts';
import { strengths } from '../src/core/strength.ts';

const [mode = 'bots', count = '20000', seed = '1'] = process.argv.slice(2);
const random = seeded(Number(seed));
const everyone = Object.values(PLAYERS);

if (mode === 'bots') {
  const seats: { name: string; style: Style }[] = [{ name: 'Steady', style: STEADY }, ...everyone];
  const s = seats.map(() => ({ won: 0, played: 0, raised: 0, bets: 0, checks: 0, folds: 0, faced: 0, down: 0, hands: 0 }));
  for (let g = 0; g < Number(count); g++) {
    const hand = new Hand({ stacks: seats.map(() => BUY_IN), button: g % 6, cards: draw(DECK, 17, random) });
    const [vp, pr] = [new Set<number>(), new Set<number>()];
    while (!hand.over) {
      const me = hand.toAct;
      const a = decide(hand, seats[me]!.style, hand.street === PREFLOP ? undefined : strengths(hand.board), random);
      if (hand.street === PREFLOP) {
        if (a > 0 || (a === CALL && hand.toCall)) vp.add(me);
        if (a > 0) pr.add(me);
      } else if (hand.high === 0) s[me]![a > 0 ? 'bets' : 'checks']++;
      else {
        s[me]!.faced++;
        if (a === FOLD) s[me]!.folds++;
      }
      hand.act(a);
    }
    hand.finalStacks().forEach((x, i) => {
      s[i]!.won += x - BUY_IN;
      s[i]!.hands++;
      if (vp.has(i)) s[i]!.played++;
      if (pr.has(i)) s[i]!.raised++;
      if (hand.showdown && !hand.folded[i]) s[i]!.down++;
    });
  }
  const pc = (a: number, b: number) => `${((100 * a) / b).toFixed(0)}%`;
  console.table(s.map((x, i) => ({ name: seats[i]!.name, bb100: ((x.won / BIG_BLIND / x.hands) * 100).toFixed(1), plays: pc(x.played, x.hands), raises: pc(x.raised, x.hands), bets: pc(x.bets, x.bets + x.checks), foldsToBet: pc(x.folds, x.faced), showdown: pc(x.down, x.hands) })));
} else {
  // The reader's seat follows the coach's best option every time.
  const styles = [undefined, ...everyone.map((p) => p.style)].slice(0, Number(process.argv[5] ?? 4));
  let won = 0;
  let steady = 0;
  const t0 = performance.now();
  let asked = 0;
  let slowest = 0;
  const tally: Record<string, number> = {};
  for (let g = 0; g < Number(count); g++) {
    const start = { stacks: styles.map(() => BUY_IN), button: g % styles.length, cards: draw(DECK, styles.length * 2 + 5, random) };
    for (const coach of [true, false]) {
      const hand = new Hand(start);
      const log: Action[] = [];
      const r = seeded(g);
      while (hand.street !== OVER) {
        const me = hand.toAct;
        const table = hand.street === PREFLOP ? undefined : strengths(hand.board);
        let a: Action;
        if (me === 0 && coach) {
          const t = performance.now();
          const j = judge({ start, actions: log, styles });
          slowest = Math.max(slowest, performance.now() - t);
          asked++;
          a = verdict(j, CALL).best.action;
          const kind = `${hand.street} ${a === FOLD ? 'fold' : a === CALL ? (hand.toCall ? 'call' : 'check') : a === hand.maxRaise ? 'all in' : 'raise'}`;
          tally[kind] = (tally[kind] ?? 0) + 1;
          if (mode === 'talk') console.log(g, 'street', hand.street, 'cards', hand.hole(0), 'rank', table?.rank[comboOf(...hand.hole(0))]?.toFixed(2), 'chance', j.chance.toFixed(2), 'price', j.price.toFixed(2), j.options.map((o) => `${o.action}:${o.worth.toFixed(1)}±${o.doubt.toFixed(1)}${o.folds === undefined ? '' : ` f${o.folds.toFixed(2)} c${o.called?.toFixed(2)}`}`).join(' | '));
        } else a = decide(hand, me === 0 ? STEADY : styles[me]!, table, r);
        log.push(a);
        hand.act(a);
      }
      const gain = hand.finalStacks()[0]! - BUY_IN;
      if (coach) won += gain;
      else steady += gain;
    }
  }
  console.log({ hands: Number(count), coachPerHand: won / Number(count), steadyPerHand: steady / Number(count), msPerQuestion: ((performance.now() - t0) / asked).toFixed(0), slowest: slowest.toFixed(0), tally });
}
