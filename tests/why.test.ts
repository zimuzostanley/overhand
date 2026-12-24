import { describe, expect, it } from 'vitest';
import { parse } from '../src/core/cards.ts';
import { kindOf, score } from '../src/core/evaluate.ts';
import { ASIDES, HANDS, WAYS, worth, type Frame } from '../src/core/why.ts';

const framesOf = (x: object): Frame[] => Object.values(x).flat() as Frame[];
/** The sum on the last step that has one. */
const total = (frames: readonly Frame[]) => worth(frames.findLast((f) => f.sum)!.sum!);

describe('how rare each hand is', () => {
  it('counts what dealing every possible hand counts', () => {
    const counts = WAYS.map(() => 0);
    for (let a = 0; a < 48; a++) for (let b = a + 1; b < 49; b++) for (let c = b + 1; c < 50; c++) for (let d = c + 1; d < 51; d++) for (let e = d + 1; e < 52; e++) counts[kindOf(score([a, b, c, d, e]))]!++;
    expect(counts).toEqual([...WAYS]);
    expect(counts.reduce((x, y) => x + y)).toBe(HANDS);
  }, 60_000);
  it('gets there with the sum it shows', () => {
    expect(total(ASIDES.rare.deck)).toBe(HANDS);
    WAYS.forEach((n, kind) => expect(total(ASIDES.rare[kind]!), String(kind)).toBe(n));
  });
  it('says how rare it is in numbers that are true', () => {
    WAYS.slice(2).forEach((n, i) => expect(ASIDES.rare[i + 2]!.at(-1)!.head).toBe(`1 deal in ${Math.round(HANDS / n).toLocaleString('en')}`));
    expect(Math.round((WAYS[1] / HANDS) * 100)).toBe(42);
    const times = (a: number, b: number) => (WAYS[a] as number) / (WAYS[b] as number);
    expect([times(1, 2), times(2, 3), times(3, 4), times(4, 5), times(6, 7)].map((x) => Math.round(x * 10) / 10)).toEqual([8.9, 2.3, 5.4, 2, 6]);
    expect(HANDS / WAYS[8] / 10_000).toBeCloseTo(6.5, 1);
  });
  it('is said one small thing at a time', () => {
    for (const f of [...framesOf(ASIDES.rare), ...framesOf(ASIDES.past)]) {
      expect(f.say.split(/\s+/).length, f.head).toBeLessThanOrEqual(30);
      for (const line of f.say.split(/(?<=[.?!])\s/)) expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(20);
      if ('pick' in f.show) expect(() => parse(`${(f.show as { pick: { from: string } }).pick.from}`)).not.toThrow();
    }
  });
});
