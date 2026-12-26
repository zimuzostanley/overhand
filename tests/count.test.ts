import { describe, expect, it } from 'vitest';
import { cardName, parse } from '../src/core/cards';
import { beats, helps } from '../src/core/count';

const next = (hole: string, board = '') => helps(parse(hole), parse(board));
const now = (hole: string, board: string) => beats(parse(hole), parse(board))!;

describe('counting', () => {
  it('counts the cards that help, and how often one comes', () => {
    // Nine hearts, and an ace or a seven of any other suit.
    const flush = next('Ah 7h', '9h 2h 4c')!;
    expect(flush.kinds).toEqual([['pair', 6], ['flush', 9]]);
    expect([flush.unseen, flush.draws]).toEqual([47, 2]);
    expect(flush.chance).toBeCloseTo(1 - (32 * 31) / (47 * 46), 12);
    expect(next('Ah 7h', '9h 2h 4c Js')!.chance).toBeCloseTo(15 / 46, 12);
    expect(next('Ah 7h', '9h 2h 4c Js 3c')).toBeUndefined();
  });
  it('knows the numbers everyone quotes before the flop', () => {
    expect(next('As Kd')!.chance).toBeCloseTo(0.3243, 4);
    expect(next('8s 8d')!.kinds).toEqual([['three of a kind', 2]]);
    expect(next('8s 8d')!.chance).toBeCloseTo(0.1176, 4);
  });
  it('leaves out what a card would give everybody', () => {
    // A king pairs the middle for both of you. A ten or a five is yours alone.
    const cards = next('Ts 5d', 'Tc Kh 3s')!.cards.map(cardName);
    expect(cards).toEqual(expect.arrayContaining(['ten of hearts', 'five of clubs']));
    expect(cards.some((c) => /king|three/.test(c))).toBe(false);
    // But one in the middle that fills your hand up is yours.
    expect(next('Ts Kd', 'Tc Kh 3s')!.kinds).toEqual([['full house', 4]]);
  });
  it('counts every hand that beats yours', () => {
    // The best there is.
    expect(now('As Ks', 'Qs Js Ts 2d 3c')).toEqual({ ways: 990, ahead: 0, level: 0, kinds: [] });
    // Only the middle plays, so nobody can beat it and everyone is level.
    expect(now('2c 3d', 'As Ks Qs Js Ts')).toMatchObject({ ahead: 0, level: 990 });
    const aces = now('As Ad', 'Kh 7c 2d');
    expect(aces.ways).toBe(1081);
    // Sets of kings, sevens and twos: 3 ways each. Two pair from those three ranks: 9 ways each.
    expect(aces.kinds).toEqual([['Two pair', 27], ['Three of a kind', 9]]);
    expect([aces.ahead, aces.level]).toEqual([36, 1]);
  });
});
