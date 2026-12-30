import { describe, expect, it } from 'vitest';
import { parse } from '../src/core/cards.ts';
import { count, equity, evidence, hit, position, price, value } from '../src/core/study.ts';
import { fromTable } from '../src/ui/ask/topic.ts';
import { readLink } from '../src/ui/ask/computer.ts';
import type { Round } from '../src/ui/history.ts';

const spot = (hole: string, board: string) => position(parse(hole), parse(board))!;

describe('card-only coaching', () => {
  const round: Round = {
    id: 'secret', names: ['Alice', 'Bob'], players: ['friend'],
    start: { stacks: [40, 40], button: 0, cards: parse('Ah 7h 4c 3h Kh 9h 2c 8d Tc') },
    actions: [0, 0],
  };
  it('cannot depend on hidden cards, runout, names, actions or stacks', () => {
    const changed: Round = { ...round, names: ['C', 'D'], id: 'another',
      start: { ...round.start, stacks: [50, 80], cards: parse('Ah 7h Ac Ad Kh 9h 2c Qh Qd') }, actions: [6, 0] };
    const first = fromTable(round).cards!;
    expect(first).toEqual(spot('Ah 7h', 'Kh 9h 2c'));
    expect(fromTable(changed).cards).toEqual(first);
    const packet = JSON.stringify(evidence(first, equity(first)));
    expect(packet).not.toMatch(/secret|Alice|Bob|stacks|actions/);
  });
  it('never reveals folded-away or still animating cards, even when replaying', () => {
    expect(fromTable({ ...round, actions: [-1] }).cards?.board).toEqual([]);
    expect(fromTable({ ...round, actions: [0, 0, 2, -1] }).cards?.board).toEqual(parse('Kh 9h 2c'));
    for (const n of [0, 3, 4, 5]) {
      expect(fromTable({ ...round, actions: [40, 0] }, n).cards?.board).toEqual(round.start.cards.slice(4, 4 + n));
    }
    expect(fromTable({ ...round, watching: true })).toEqual({});
    expect(position([-1, -1], [])).toBeUndefined();
    expect(position(parse('Ah Ad'), parse('Ah 7d 5h'))).toBeUndefined();
    expect(position(parse('Ah Ad'), parse('4c'))).toBeUndefined();
  });
  it('the nine-heart draw agrees with enumerating all 1,081 runouts', () => {
    const { groups, unseen } = count(spot('Ah 7h', 'Kh 9h 2c'));
    const hearts = groups.get('Flush')!;
    expect(hearts.length).toBe(9);
    let hits = 0;
    for (let i = 0; i < unseen.length; i++) for (let j = 0; j < i; j++)
      if (hearts.includes(unseen[i]!) || hearts.includes(unseen[j]!)) hits++;
    expect(hits).toBe(378);
    expect(hit(47, 9, 2)).toBeCloseTo(hits / 1081, 12);
    expect(hit(46, 9, 1)).toBeCloseTo(9 / 46, 12);
    expect(hit(50, 6, 3)).toBeCloseTo(0.3243, 4);
    expect(hit(47, 0, 2)).toBe(0);
  });
  it('counts each draw once and handles straights, flushes and overlap', () => {
    const all = count(spot('8h 7h', '6h 5h 2s')).groups;
    const draws = ['Straight', 'Flush', 'Straight flush'].flatMap(k => all.get(k) ?? []);
    expect(draws.length).toBe(15);
    expect(new Set(draws).size).toBe(15);
    expect(all.get('Straight flush')).toHaveLength(2);
  });
  it('checks exact shares street by street, including all ties', () => {
    const flop = equity(spot('Ah Kh', 'Qh Jh Th'));
    expect(flop).toEqual({ share: 1, exact: { total: 1081 * 990, wins: 1081 * 990, ties: 0 } });
    expect(equity(spot('Ah Kh', 'Qh Jh Th 4s')).exact?.total).toBe(46 * 990);
    expect(equity(spot('2h 5d', 'As Ks Qs Js Ts'))).toEqual({ share: 0.5, exact: { total: 990, wins: 0, ties: 990 } });
    expect(equity(spot('Ac Ad', '')).share).toBeCloseTo(0.852, 2);
  });
  it('charges only the call, accounts for the bet once and permits a free check', () => {
    expect(price(60, 20)).toBe(0.25);
    expect(value(60, 20, 0.25)).toBe(0);
    expect(value(60, 20, 0.5)).toBe(20);
    expect(price(60, 0)).toBe(0);
    expect(fromTable({ ...round, actions: [] }).chips).toEqual({ pot: 3, call: 1 });
  });
  it('accepts the exact production setup link and refuses arbitrary endpoints', () => {
    expect(readLink('https://overhandpoker.pages.dev/#computer=sample.example.ts.net')).toBe('sample.example.ts.net');
    for (const address of ['http://localhost', 'sample.example.ts.net.attacker.net', 'https://example.com/#computer=sample.example.ts.net', '10.1.2.3', 'a.b.ts.net:8080'])
      expect(readLink(address)).toBe('');
  });
});
