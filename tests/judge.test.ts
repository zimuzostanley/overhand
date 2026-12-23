import { describe, expect, it } from 'vitest';
import { DECK, parse, without } from '../src/core/cards.ts';
import { actionLabel, because, coming, habitOf, why } from '../src/core/explain.ts';
import { CALL, FOLD, Hand, replay, RIVER, type Action, type Start } from '../src/core/hand.ts';
import { judge, verdict } from '../src/core/judge.ts';
import { decide, PLAYERS, STEADY } from '../src/core/players.ts';
import { draw, seeded } from '../src/core/random.ts';
import { strengths } from '../src/core/strength.ts';

const ask = (cards: string, actions: Action[], who: keyof typeof PLAYERS = 'noor', button = 0) => {
  const start: Start = { stacks: [200, 200], button, cards: parse(cards) };
  const j = judge({ start, actions, styles: [undefined, PLAYERS[who].style] });
  return { j, hand: replay(start, actions), best: verdict(j, FOLD).best.action };
};

describe('the coach', () => {
  it('raises aces and folds seven-two', () => {
    expect(ask('As Ad 9c 4d 2c 7d 9h Js 3c', []).best).toBeGreaterThan(0);
    const { j, best } = ask('7s 2d 9c 4d 2c 7h 9h Js 3c', [CALL, 8].slice(1), 'noor', 1);
    expect(best).toBe(FOLD);
    expect(j.chance).toBeLessThan(0.36);
  });
  it('works out the same chance as counting would', () => {
    // On the river with the best possible hand, nothing can go wrong.
    const { j } = ask('Ah Kh 9c 4d Qh Jh Th 2c 3c', [CALL, CALL, CALL, CALL, CALL, CALL, CALL], 'robin');
    expect(j.chance).toBeCloseTo(1, 6);
    expect(verdict(j, CALL)).toMatchObject({ mistake: true });
    expect(verdict(j, CALL).best.action).toBeGreaterThan(0);
  });
  it('never calls raising with aces or kings a mistake', () => {
    const styles = [undefined, ...Object.values(PLAYERS).map((p) => p.style)];
    for (const two of ['As Ad', 'Kh Kc']) {
      for (const seats of [4, 6]) {
        const mine = parse(two);
        const start = { stacks: Array.from({ length: seats }, () => 200), button: seats - 3, cards: [...mine, ...without(mine).slice(0, seats * 2 + 3)] };
        const j = judge({ start, actions: [], styles: styles.slice(0, seats) });
        expect(j.best, `${two} at ${seats}`).toBeGreaterThan(0);
        for (const o of j.options) if (o.action > 0) expect(verdict(j, o.action).mistake).toBe(false);
        expect(verdict(j, FOLD).mistake).toBe(true);
      }
    }
  });
  it('gives the same answer whatever is hidden', () => {
    const a = ask('As 7d 9c 4d 2c 7h 9h Js 3c', [6, CALL, CALL]).j;
    const b = ask('As 7d Kc Kd 2c 7h 9h 5d 8c', [6, CALL, CALL]).j;
    expect(a).toEqual(b);
  });
  it('counts the cards that would make a straight or a flush', () => {
    const at = (cards: string, streets: number) => coming(replay({ stacks: [200, 200], button: 0, cards: parse(cards) }, Array.from({ length: streets * 2 }, () => CALL)), 0);
    expect(at('Ah 7h 2s 2d Kh 9h 3c 4s 5d', 1)).toEqual({ count: 9, what: 'a flush' });
    expect(at('9c 8d 2s 2d 7h 6s Kc 4s Qd', 1)).toEqual({ count: 8, what: 'a straight' });
    expect(at('Qs Js 2h 2d Ts 9s 4d 3c 5h', 1)).toEqual({ count: 15, what: 'a straight or a flush' });
    expect(at('As Kd 2h 2d 9c 6s 3d Jh 5c', 1)).toBeUndefined();
    // Four in a row in the middle: the card at the top end is only yours if you hold it.
    expect(at('2c 3d 9s 9d 8h 7s 6d 5c Kh', 2)).toBeUndefined();
  });
  it('gives a short reason that agrees with the choice', () => {
    const random = seeded(23);
    const styles = [undefined, PLAYERS.kit.style];
    const kinds = new Set<string>();
    for (let g = 0; g < 100 && kinds.size < 4; g++) {
      const start = { stacks: [60, 60], button: g % 2, cards: draw(DECK, 9, random) };
      const hand = new Hand(start);
      const actions: Action[] = [];
      while (!hand.over) {
        const table = hand.board.length ? strengths(hand.board) : undefined;
        if (hand.toAct === 0) {
          const j = judge({ start, actions, styles });
          const text = because(hand, j);
          kinds.add(j.best === FOLD ? 'fold' : j.best > 0 ? 'raise' : hand.toCall ? 'call' : 'check');
          expect(text).not.toMatch(/NaN|undefined/);
          expect(text.split(' ').length, text).toBeLessThan(32);
          const [win, need] = [/You win (\d+)%/.exec(text)?.[1], /need (\d+)%/.exec(text)?.[1]].map(Number);
          if (win && need) expect(j.best === FOLD ? win! < need! : win! >= need! || /short|even/.test(text), text).toBe(true);
        }
        const a = decide(hand, hand.toAct ? PLAYERS.kit.style : STEADY, table, random);
        actions.push(a);
        hand.act(a);
      }
    }
  });
  it('never argues with its own numbers', () => {
    const random = seeded(11);
    const styles = [undefined, PLAYERS.robin.style, PLAYERS.kit.style, PLAYERS.sam.style];
    let seen = 0;
    for (let g = 0; g < 60; g++) {
      const start = { stacks: [200, 200, 200, 200], button: g % 4, cards: draw(DECK, 13, random) };
      const hand = new Hand(start);
      const actions: Action[] = [];
      while (!hand.over) {
        const table = hand.board.length ? strengths(hand.board) : undefined;
        if (hand.toAct === 0 && hand.toCall && hand.board.length) {
          const j = judge({ start, actions, styles });
          const text = why(hand, j).join(' ');
          seen++;
          const [need, have] = [Math.round(j.price * 100), Math.round(j.chance * 100)];
          if (j.best === FOLD && have >= need) expect(text).toMatch(/isn’t over|too close/);
          if (hand.street === RIVER) expect(text).not.toMatch(/when your card comes|isn’t over/);
          expect(text).not.toMatch(/NaN|undefined|only [5-9]\d%/);
        }
        const a = decide(hand, hand.toAct ? styles[hand.toAct]! : STEADY, table, random);
        actions.push(a);
        hand.act(a);
      }
    }
    expect(seen).toBeGreaterThan(8);
  }, 40_000);
  it('never looks at the other player’s cards', () => {
    const a = ask('Ts Td 9c 4d 2c 7d 9h Js 3c', [6, CALL, CALL]).j;
    const b = ask('Ts Td Ac Ah 2c 7d 9h Js 3c', [6, CALL, CALL]).j;
    expect(Math.abs(a.chance - b.chance)).toBeLessThan(0.03);
    expect(Math.abs(a.reads[0]!.groups[0]!.share - b.reads[0]!.groups[0]!.share)).toBeLessThan(1e-9);
  });
  it('gives the same answer twice', () => {
    const cards = 'Ts Td 9c 4d 2c 7d 9h Js 3c';
    expect(ask(cards, [6, CALL, CALL]).j).toEqual(ask(cards, [6, CALL, CALL]).j);
  });
  it('bluffs less against someone who won’t fold', () => {
    const cards = 'Qs Js 9c 4d Ts 9s 4c 2c 3h';
    const line = [6, CALL, CALL, CALL, CALL, CALL, CALL];
    const folds = (who: keyof typeof PLAYERS) => ask(cards, line, who).j.options.find((o) => o.action > 0)!.folds!;
    expect(folds('robin')).toBeLessThan(folds('alex') - 0.15);
  });
  it('knows which cards help', () => {
    const { j } = ask('Ah 7h 9c 4d Kh 9h 2c Js 3c', [6, CALL, CALL]);
    const by = new Map(j.next!.map((n) => [n.card, n.change]));
    expect(j.next).toHaveLength(47);
    expect(by.get(parse('4h')[0]!)!).toBeGreaterThan(0.2);
    expect(by.get(parse('4s')[0]!)!).toBeLessThan(0);
  });
  it('always has something to say, and names the habit', () => {
    const { j, hand } = ask('7s 2d 9c 4d 2c 7h 9h Js 3c', [8], 'noor', 1);
    expect(why(hand, j)[0]).toMatch(/An even share between 2 is 50%/);
    expect(habitOf(hand, CALL, FOLD)).toBe('loose');
    expect(actionLabel(hand, CALL)).toBe('Call 6');
  });
});
