import { describe, expect, it } from 'vitest';
import { parse } from '../src/core/cards.ts';
import { makers, bestFive, describe as words, kindOf, score, scoreSuits } from '../src/core/evaluate.ts';
import { strengths, STARTING } from '../src/core/strength.ts';

const s = (t: string) => score(parse(t));

describe('which hand wins', () => {
  it('counts every five-card hand exactly', () => {
    // The published counts for all 2,598,960 hands.
    const counts = new Array<number>(9).fill(0);
    const m = [0, 0, 0, 0];
    const go = (from: number, left: number): void => {
      if (!left) {
        const k = kindOf(scoreSuits(m[0]!, m[1]!, m[2]!, m[3]!));
        counts[k] = counts[k]! + 1;
        return;
      }
      for (let c = from; c <= 52 - left; c++) {
        m[c & 3]! ^= 1 << (c >> 2);
        go(c + 1, left - 1);
        m[c & 3]! ^= 1 << (c >> 2);
      }
    };
    go(0, 5);
    expect(counts).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
  });
  it('puts them in order, down to the last side card', () => {
    const order = ['As Kd 9h 7c 3s', '2s 2d 9h 7c 3s', '2s 2d Th 7c 3s', 'As Ad Kh 7c 3s', '3s 3d 2h 2c 4s', '2s 2d 2h 7c 3s', 'As 2d 3h 4c 5s', '2s 3d 4h 5c 6s', '2s 3s 4s 5s 7s', '2s 2d 2h 3c 3s', '2s 2d 2h 2c 3s', 'As 2s 3s 4s 5s', 'As Ks Qs Js Ts'];
    const scores = order.map(s);
    expect([...scores].sort((a, b) => a - b)).toEqual(scores);
    expect(new Set(scores).size).toBe(order.length);
  });
  it('uses the best five of seven', () => {
    expect(s('As Ad Kh Kc Qs Qd 2c')).toBe(s('As Ad Kh Kc Qs'));
    expect(s('2s 3d Ah Kh Qh Jh Th')).toBe(s('Ah Kh Qh Jh Th'));
    expect(s('9s 9d 9h 5c 5d 5h Ac')).toBe(s('9s 9d 9h 5c 5d'));
    expect(bestFive(parse('2s 7d Ah Kh Qh 3h Th'))).toEqual(parse('Ah Kh Qh 3h Th'));
  });
  it('picks out the cards that make a hand what it’s called', () => {
    const made = (hole: string, board = '') => makers(parse(hole), parse(board)).sort((a, b) => a - b);
    const cards = (text: string) => parse(text).sort((a, b) => a - b);
    expect(made('Ts 5d', 'Tc Kh 3s')).toEqual(cards('Ts Tc'));
    expect(made('Ts 5d', 'Tc Kh Ks 5h 2c')).toEqual(cards('Ts Tc Kh Ks'));
    expect(made('9s 8d', '7c 6h 5s Ad Ac')).toEqual(cards('9s 8d 7c 6h 5s'));
    expect(made('9s 9d', '9c Ah Kh')).toEqual(cards('9s 9d 9c'));
    expect(made('As 7d', 'Kc 9h 3s')).toEqual([]);
    expect(made('Ah 7h', 'Kh 9h 3s')).toEqual(cards('Ah 7h Kh 9h'));
    expect(made('8s 8d')).toEqual(cards('8s 8d'));
    expect(made('As Kd')).toEqual([]);
  });
  it('says it in words', () => {
    expect(['9s 9d Kh 7c 3s', '6s 6d Kh Kc 3s', '6s 6d 6h Kc Ks', 'As 2d 3h 4c 5s', '2s 3d 4h 5c 6s', '9h 8h 7h 6h 5h', 'Ah Kh Qh Jh Th'].map((t) => words(s(t)))).toEqual(['a pair of nines', 'two pair, kings and sixes', 'a full house, sixes over kings', 'a straight, ace to five', 'a straight, two to six', 'a straight flush, five to nine', 'a royal flush']);
  });
  it('ranks all holdings on a board the same way', () => {
    const t = strengths(parse('Kh 8h 3c'));
    const at = (h: string) => { const [a, b] = parse(h) as [number, number]; for (let i = 0, x = 0; x < 52; x++) for (let y = x + 1; y < 52; y++, i++) if ((x === a && y === b) || (x === b && y === a)) return i; return -1; };
    expect(t.rank[at('Ks Kd')]!).toBeGreaterThan(0.99);
    expect(t.outs[at('Ah 2h')]).toBe(9);
    expect(t.outs[at('Ts 9d')]).toBe(0);
    expect(strengths(parse('7h 8h 2c')).outs[at('Ts 9d')]).toBe(8);
    expect(strengths(parse('7h 8h 2c')).outs[at('Th 9h')]).toBe(15);
  });
  it('has the well-known chances for aces and for seven-two', () => {
    expect(STARTING[0]![0]).toBeCloseTo(0.852, 2);
    expect(STARTING[12 * 13 + 7]?.[0]).toBeDefined();
    expect(STARTING[12 * 13 + 7]![0]).toBeCloseTo(0.346, 2);
  });
});
