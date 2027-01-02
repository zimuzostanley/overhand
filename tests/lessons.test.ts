import { describe, expect, it } from 'vitest';
import { comboOf, parse, without, FIRST, SECOND, COMBOS } from '../src/core/cards.ts';
import { kindOf, score } from '../src/core/evaluate.ts';
import { makeDrill } from '../src/core/drills.ts';
import { BUY_IN, replay, type Start } from '../src/core/hand.ts';
import { ALL_FOLD, CAREFUL, FIRST_HAND, LAST_TO_ACT, LESSONS, SHORT_STACK, WILD, type Script } from '../src/core/lessons.ts';
import { PLAYERS } from '../src/core/players.ts';
import { aheadOf, groupsOf, readTable } from '../src/core/reads.ts';
import { seeded } from '../src/core/random.ts';
import { STARTING } from '../src/core/strength.ts';

const startOf = (s: Script): Start => ({ stacks: s.stacks ?? [BUY_IN, ...s.players.map(() => BUY_IN)], button: s.button, cards: parse(s.cards) });
const wins = (a: string, b: string, board = '') => Math.sign(score(parse(`${a} ${board}`)) - score(parse(`${b} ${board}`)));

describe('lessons', () => {
  it('have legal cards, legal hands and one right answer each', () => {
    for (const l of LESSONS) {
      expect(l.steps[0]?.show, l.id).toBeDefined();
      for (const s of l.steps) {
        if (s.turn) expect(s.turn.options[s.turn.right], l.id).toBeDefined();
        const show = s.show;
        if (show && 'rows' in show) {
          // Rows with no label are other ways to hold the same cards.
          const groups = [...show.rows.map((r) => parse(r.cards)), show.rows.filter((r) => r.label).flatMap((r) => parse(r.cards))];
          for (const all of groups) expect(new Set(all).size, l.id).toBe(all.length);
        }
        if (show && 'table' in show) {
          const cards = parse(show.table.cards);
          expect(cards.length).toBe(2 * (show.table.players.length + 1) + 5);
          expect(new Set(cards).size).toBe(cards.length);
          expect(show.at).toBeLessThanOrEqual(show.table.actions.length);
          replay(startOf(show.table), show.table.actions.slice(0, show.at));
        }
      }
    }
  });
  it('take one small step at a time, each with its own picture', () => {
    const words = (t: string) => t.split(/\s+/).length;
    for (const l of LESSONS) {
      l.steps.forEach((s, i) => {
        const where = `${l.id} ${i + 1}`;
        expect(words(s.say), where).toBeLessThanOrEqual(30);
        for (const line of s.say.split(/(?<=[.?!])\s/)) expect(words(line), `${where}: ${line}`).toBeLessThanOrEqual(20);
        expect(s.show, where).toBeDefined();
        expect(JSON.stringify(s.show), where).not.toBe(JSON.stringify(l.steps[i - 1]?.show));
        if (!s.turn && !('drill' in s.show!)) expect(s.head, where).toBeTruthy();
      });
    }
  });
  it('never uses a poker word before showing what it means', () => {
    const all = LESSONS.flatMap((l) => l.steps.map((s) => [s.head, s.turn?.ask, ...(s.turn?.options ?? []), s.say, JSON.stringify(s.show)].join(' ').toLowerCase()));
    // Each word, and the words that explain it in the step where it first turns up.
    for (const [word, meaning] of [['suit', 'shapes'], ['straight', 'nine, eight, seven'], ['flush', 'all hearts'], ['full house', 'three of one number'], ['kicker', 'beside'], ['blind', 'must pay first'], ['flop', 'three cards'], ['check', 'for free'], ['river', 'fifth card'], ['side pot', 'you put in 40'], ['outs', 'cards that help you'], ['bluff', 'nothing']] as const) {
      const first = all.find((t) => new RegExp(`\\b${word}`).test(t));
      expect(first, word).toContain(meaning);
    }
  });
  it('tells the first hand as it happens', () => {
    const at = (n: number) => replay(startOf(FIRST_HAND), FIRST_HAND.actions.slice(0, n));
    expect([at(0).toAct, at(1).toAct, at(2).toAct, at(4).street, at(4).toAct, at(7).street, at(10).street]).toEqual([3, 0, 1, 1, 1, 2, 3]);
    expect(at(12).pots()).toEqual([{ amount: 70, winners: [0] }]);
    expect([kindOf(at(12).scores()[0]!), kindOf(at(12).scores()[1]!)]).toEqual([1, 1]);
  });
  it('lets you act last after two checks', () => {
    const h = replay(startOf(LAST_TO_ACT), LAST_TO_ACT.actions.slice(0, 7));
    expect([h.toAct, h.street, h.toCall]).toEqual([0, 1, 0]);
  });
  it('gives you the pot when everyone folds', () => {
    const h = replay(startOf(ALL_FOLD), ALL_FOLD.actions);
    expect([h.over, h.showdown, h.pots()[0]?.winners]).toEqual([true, false, [0]]);
  });
  it('splits the pots the way the all-in lesson says', () => {
    const h = replay(startOf(SHORT_STACK), SHORT_STACK.actions);
    expect(h.pots()).toEqual([{ amount: 120, winners: [0] }, { amount: 120, winners: [1] }]);
  });
  it('names the right winners', () => {
    expect(kindOf(score(parse('As 2d 3h 4c 5s')))).toBe(4);
    expect(wins('9s 9d 9h 4c 4s', 'Ac Qc Tc 6c 2c')).toBe(1);
    expect(wins('Ks Kd 7h 4c 2s', '9s 9d Ah Qc Js')).toBe(1);
    expect(wins('Ks Kd Ah 7c 4s', 'Kh Kc Qd Js 9s')).toBe(1);
    expect(wins('Ac 3d', 'Ad Jc', 'As Kd Qh 8c 5s')).toBe(-1);
    expect(wins('Ac 3d', 'Ad 7c', 'As Kd Qh Jc 5s')).toBe(0);
  });
  it('gives true numbers for starting hands', () => {
    const [aces, sevenTwo] = [STARTING[0]!, STARTING[12 * 13 + 7]!];
    expect([aces[0], aces[4], sevenTwo[0]].map((x) => Math.round(x! * 100))).toEqual([85, 49, 35]);
    expect([STARTING[1 * 13 + 5]![0]!, STARTING[5 * 13 + 1]![0]!].map((x) => Math.round(x * 100))).toEqual([60, 58]);
    let gain = 0;
    for (let hi = 0; hi < 13; hi++) for (let lo = hi + 1; lo < 13; lo++) gain += (STARTING[hi * 13 + lo]![0]! - STARTING[lo * 13 + hi]![0]!) / 78;
    expect(gain).toBeGreaterThan(0.025);
    expect(gain).toBeLessThan(0.038);
  });
  it('gives true numbers for outs', () => {
    const twoTries = (outs: number) => Math.round((1 - ((47 - outs) / 47) * ((46 - outs) / 46)) * 100);
    expect([twoTries(9), twoTries(8), Math.round(900 / 47), Math.round(800 / 47), Math.round(400 / 47)]).toEqual([35, 31, 19, 17, 9]);
    const makes = (hand: string) => without(parse(hand)).filter((c) => kindOf(score([...parse(hand), c])) >= 4).length;
    expect([makes('Ah 7h Kh 9h 2c'), makes('9c 8d 7h 6s 2c'), makes('9c 8d 6h 5s Kc')]).toEqual([9, 8, 4]);
  });
  it('gives true prices', () => {
    const need = (bet: number, pot = 60) => Math.round((bet / (pot + 2 * bet)) * 100);
    expect([need(20), need(60), need(15), need(30), need(10)]).toEqual([20, 33, 17, 25, 13]);
    expect(Math.round((9 / 46) * 180 - 60)).toBe(-25);
    // The sizing lesson: nine hearts of 44 beat a pair of kings, and nothing else does.
    const [us, them, board] = ['As Kd', '9h 8h', 'Kh 4h 2c Js'];
    const left = without(parse(`${us} ${them} ${board}`));
    const lose = left.filter((c) => score([...parse(`${them} ${board}`), c]) > score([...parse(`${us} ${board}`), c]));
    expect([lose.length, left.length]).toEqual([9, 44]);
  });
  it('gives true numbers for luck', () => {
    const behind = (n: number) => {
      let [p, sum] = [0.4 ** n, 0];
      for (let k = 0; k < n / 2; k++) {
        sum += p;
        p *= ((n - k) / (k + 1)) * 1.5;
      }
      return sum;
    };
    expect(1 / behind(10)).toBeGreaterThan(5.5);
    expect(1 / behind(10)).toBeLessThan(6.5);
    expect(behind(100)).toBeLessThan(1 / 50);
  });
  it('shows reads that move the way the words say', () => {
    const read = (s: Script, n: number) => {
      const start = startOf(s);
      const hand = replay(start, s.actions.slice(0, n));
      const r = readTable(start, s.actions.slice(0, n), [undefined, PLAYERS[s.players[0]!].style])[1]!;
      return { groups: groupsOf(r, hand.board).map((g) => g.share), ahead: hand.board.length ? aheadOf(r, hand.hole(0), hand.board) : 0, count: r.filter((w) => w > 0).length };
    };
    const careful = [0, 1, 4, 7, 10].map((n) => read(CAREFUL, n));
    const wild = read(WILD, 10);
    console.log(careful.map((c) => [c.groups.map((g) => g.toFixed(2)).join(' '), c.ahead.toFixed(2)]), wild);
    expect(careful[0]!.count).toBe(1225);
    expect(careful[1]!.groups[4]!).toBeLessThan(careful[0]!.groups[4]! / 2);
    expect(careful[3]!.ahead).toBeGreaterThan(careful[2]!.ahead);
    expect(careful[4]!.ahead).toBeGreaterThan(0.5);
    expect(wild.groups.at(-1)!).toBeGreaterThan(careful[4]!.groups.at(-1)! + 0.1);
    expect(wild.groups.at(-1)!).toBeCloseTo(0.42, 1);
    expect(careful[2]!.groups[1]!).toBeGreaterThan(0.6);
    expect(careful[2]!.ahead).toBeLessThan(0.5);
  });
});

describe('drills', () => {
  it('always have a right answer', () => {
    const random = seeded(5);
    for (let i = 0; i < 300; i++) {
      for (const kind of ['winner', 'outs', 'price', 'ways'] as const) {
        const d = makeDrill(kind, random);
        expect(d.options[d.right]).toBeDefined();
        if (kind === 'winner') expect(wins2(d.hands![0]!, d.hands![1]!, d.board!)).toBe([1, -1, 0][d.right]);
        if (kind === 'ways') {
          const left = without([...d.hands![0]!, ...d.board!]);
          const ranks = [...new Set(d.good!.map((c) => c >> 2))];
          expect(d.good!.every((c) => left.includes(c))).toBe(true);
          const n = left.flatMap((a, x) => left.slice(x + 1).filter((b) => (ranks.length === 1 ? a >> 2 === ranks[0] && b >> 2 === ranks[0] : a >> 2 !== b >> 2 && ranks.includes(a >> 2) && ranks.includes(b >> 2)))).length;
          expect(Number(d.options[d.right]), d.ask).toBe(n);
        }
        if (kind === 'outs') expect(d.good!.length).toBe(Number(d.options[d.right]));
      }
    }
  });
  it('numbers every holding once', () => {
    for (let i = 0; i < COMBOS; i++) expect(comboOf(SECOND[i]!, FIRST[i]!)).toBe(i);
  });
});
const wins2 = (a: readonly number[], b: readonly number[], board: readonly number[]) => Math.sign(score([...a, ...board]) - score([...b, ...board]));
