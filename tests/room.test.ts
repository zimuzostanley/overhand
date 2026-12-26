import { describe, expect, it } from 'vitest';
import { CALL, DUEL, FOLD, replay } from '../src/core/hand';
import { decide, STEADY } from '../src/core/players';
import { judge } from '../src/core/judge';
import { seeded } from '../src/core/random';
import { act, HIDDEN, join, open, ready, sideOf, viewOf, type Room, type Side } from '../src/core/room';
import { strengths } from '../src/core/strength';

const begin = (seed = 1): Room => join(open('ann'), 'bo', seeded(seed)) as Room;
const handOf = (r: Room) => replay(r.deal!.start, r.deal!.actions);
const turn = (r: Room) => handOf(r).toAct as Side;
const go = (r: Room, action: number): Room => act(r, turn(r), r.deal!.id, r.deal!.actions.length, action) as Room;

describe('a room for two', () => {
  it('seats two and no more', () => {
    const r = begin();
    expect(join(r, 'cy', seeded(1))).toBeUndefined();
    expect(join(open('ann'), 'ann', seeded(1))).toBeUndefined();
    expect([sideOf(r, 'ann'), sideOf(r, 'bo'), sideOf(r, 'cy')]).toEqual([0, 1, undefined]);
    expect(viewOf(open('ann'), 0)).toEqual({ ready: [false, false], won: [0, 0] });
  });
  it('takes a choice only from the player whose turn it is, once, and only if the rules allow it', () => {
    const r = begin();
    const [me, them] = [turn(r), (1 - turn(r)) as Side];
    expect(act(r, them, 1, 0, CALL)).toBeUndefined();
    expect(act(r, me, 2, 0, CALL)).toBeUndefined();
    for (const bad of [1, 3, 1.5, NaN, Infinity, -2, 9999, '4' as unknown as number]) expect(act(r, me, 1, 0, bad), String(bad)).toBeUndefined();
    const next = act(r, me, 1, 0, CALL) as Room;
    expect(next.deal!.actions).toEqual([CALL]);
    // The same tap sent twice after a bad connection.
    expect(act(next, me, 1, 0, CALL)).toBeUndefined();
    expect(ready(next, me, 1, seeded(1))).toBeUndefined();
  });
  it('deals again when both are ready, and swaps who deals', () => {
    const r = go(begin(), FOLD);
    const one = ready(r, 0, 1, seeded(2)) as Room;
    expect(one.deal!.id).toBe(1);
    expect([viewOf(one, 0).ready, viewOf(one, 1).ready]).toEqual([[true, false], [false, true]]);
    expect(ready(one, 0, 1, seeded(2))).toBeUndefined();
    const two = ready(one, 1, 1, seeded(2)) as Room;
    expect([two.deal!.id, two.deal!.count, two.deal!.start.button]).toEqual([2, 2, 1 - r.deal!.start.button]);
    expect(two.deal!.start.stacks).toEqual(handOf(r).finalStacks());
  });
  it('plays whole matches in which nobody is ever sent a card they shouldn’t see, and both agree on everything else', () => {
    const random = seeded(5);
    let r = begin(5);
    let shows = 0;
    let folds = 0;
    for (let hands = 0; hands < 400; hands++) {
      for (;;) {
        const full = handOf(r);
        for (const side of [0, 1] as const) {
          const v = viewOf(r, side);
          const { cards } = v.deal!.start;
          expect(cards.slice(0, 2)).toEqual(full.hole(side));
          expect(cards.slice(2, 4)).toEqual(full.showdown ? full.hole(1 - side) : [HIDDEN, HIDDEN]);
          const known = full.over && !full.showdown ? replay(r.deal!.start, r.deal!.actions.slice(0, -1)).board : full.board;
          expect(cards.slice(4).filter((c) => c !== HIDDEN)).toEqual(known);
          expect(JSON.stringify(v)).not.toMatch(/ann|bo/);
          const seen = replay(v.deal!.start, v.deal!.actions);
          expect(seen.toAct).toBe(full.over ? -1 : full.toAct === side ? 0 : 1);
          expect(seen.pot).toBe(full.pot);
          const chips = full.over ? full.finalStacks() : full.stacks;
          expect(full.over ? seen.finalStacks() : seen.stacks).toEqual(side ? [chips[1], chips[0]] : chips);
        }
        if (full.over) {
          if (full.showdown) shows++; else folds++;
          break;
        }
        r = go(r, decide(full, STEADY, full.board.length ? strengths(full.board) : undefined, random));
      }
      expect(r.deal!.start.stacks.reduce((a, b) => a + b)).toBe(DUEL * 2);
      r = ready(ready(r, 0, r.deal!.id, random) as Room, 1, r.deal!.id, random) as Room;
      if (r.deal!.count === 1) expect(r.deal!.start.stacks).toEqual([DUEL, DUEL]);
    }
    expect(shows).toBeGreaterThan(50);
    expect(folds).toBeGreaterThan(50);
    expect(r.won[0]).toBeGreaterThan(0);
    expect(r.won[1]).toBeGreaterThan(0);
  });
  it('gives the coach enough to go on, with the other cards hidden', () => {
    const r = go(go(begin(), CALL), CALL);
    const side = turn(r);
    const { start, actions } = viewOf(r, side).deal!;
    const hidden = judge({ start, actions, styles: [undefined, STEADY] });
    const full = r.deal!.start;
    const c = full.cards;
    const open = judge({ start: { ...start, cards: [...start.cards.slice(0, 2), ...(side ? c.slice(0, 2) : c.slice(2, 4)), ...c.slice(4)] }, actions, styles: [undefined, STEADY] });
    expect(hidden).toEqual(open);
  });
});
