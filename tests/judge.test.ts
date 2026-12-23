import { describe, expect, it } from 'vitest';
import { parse } from '../src/core/cards.ts';
import { actionLabel, habitOf, why } from '../src/core/explain.ts';
import { CALL, FOLD, replay, type Action, type Start } from '../src/core/hand.ts';
import { judge, verdict } from '../src/core/judge.ts';
import { PLAYERS } from '../src/core/players.ts';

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
    expect(why(hand, j)[0]).toMatch(/pays if you win more than|won’t stop/);
    expect(habitOf(hand, CALL, FOLD)).toBe('loose');
    expect(actionLabel(hand, CALL)).toBe('Call 6');
  });
});
