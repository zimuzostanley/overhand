import { describe, expect, it } from 'vitest';
import { CALL, FOLD } from '../src/core/hand';
import { judge } from '../src/core/judge';
import { decide, STEADY } from '../src/core/players';
import { seeded } from '../src/core/random';
import { act, awaited, back, chipsIn, finished, handIn, HIDDEN, join, nameOf, open, ready, seatOf, skip, stakeFor, start, viewOf, type Room } from '../src/core/room';
import { strengths } from '../src/core/strength';

const KEYS = ['k-ann', 'k-bo', 'k-cy', 'k-di', 'k-ed', 'k-flo'];
const NAMES = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'];
function begin(n: number, seed = 1): Room {
  const random = seeded(seed);
  let r = open(KEYS[0]!, NAMES[0]!, n) as Room;
  for (let i = 1; i < n; i++) r = join(r, KEYS[i]!, NAMES[i]!, random) as Room;
  return r;
}
const turn = (r: Room) => r.deal!.who[handIn(r.deal!).toAct] as number;
const go = (r: Room, action: number): Room => act(r, turn(r), r.deal!.id, r.deal!.actions.length, action) as Room;
const next = (r: Room, random = seeded(3)): Room => awaited(r).reduce((a, p) => ready(a, p, r.deal!.id, random) as Room, r);

describe('a room', () => {
  it('starts by itself once everyone is here, and not before', () => {
    for (let n = 2; n <= 6; n++) {
      let r = open('a', 'Ann', n) as Room;
      for (let i = 1; i < n; i++) {
        expect(r.deal).toBeUndefined();
        r = join(r, KEYS[i]!, NAMES[i]!, seeded(n)) as Room;
      }
      expect(r.deal!.start.stacks).toEqual(Array(n).fill(stakeFor(n)));
      expect(join(r, 'late', 'Late', seeded(1))).toBeUndefined();
    }
    for (const bad of [0, 1, 7, 2.5, NaN, '3' as unknown as number]) expect(open('a', 'Ann', bad)).toBeUndefined();
    expect(turn(begin(2)), 'whoever just joined acts first').toBe(1);
  });
  it('can start short, if whoever made it says so, and lets a latecomer in at the next match', () => {
    let r = open('a', 'Ann', 4) as Room;
    expect(start(r, 0, seeded(1))).toBeUndefined();
    r = join(r, 'b', 'Bo', seeded(1)) as Room;
    expect(start(r, 1, seeded(1))).toBeUndefined();
    r = start(r, 0, seeded(1)) as Room;
    expect(r.deal!.who).toEqual([0, 1]);
    r = join(r, 'c', 'Cy', seeded(1)) as Room;
    expect(r.deal!.who).toEqual([0, 1]);
    const v = viewOf(r, 2);
    expect(v.deal!.who).toEqual([1, 2]);
    expect(v.deal!.start.cards.every((c) => c === HIDDEN)).toBe(true);
    const random = seeded(4);
    while (!finished(r.deal!)) {
      const hand = handIn(r.deal!);
      r = hand.over ? next(r, random) : go(r, hand.canRaise ? hand.maxRaise : CALL);
    }
    expect(awaited(r)).toEqual([0, 1, 2]);
    r = next(r, random);
    expect(r.deal!.who).toEqual([0, 1, 2]);
    expect(r.deal!.start.stacks).toEqual([100, 100, 100]);
  });
  it('cleans up names, and tells two of the same apart', () => {
    expect([' zim ', 'a\u0000b\n c', 'Bartholomew the Great', '', '   ', 'you', 'You two', 'Youssef', 5, 'éva', '😀 x'].map(nameOf)).toEqual(['Zim', 'A b c', 'Bartholomew', undefined, undefined, undefined, undefined, 'Youssef', undefined, 'Éva', '😀 x']);
    let r = open('a', 'Ann', 3) as Room;
    r = join(r, 'b', 'Ann', seeded(1)) as Room;
    r = join(r, 'c', 'Ann', seeded(1)) as Room;
    expect(r.seats.map((s) => s.name)).toEqual(['Ann', 'Ann 2', 'Ann 3']);
  });
  it('takes a choice only from the player whose turn it is, once, and only if the rules allow it', () => {
    for (const n of [2, 5]) {
      const r = begin(n);
      const me = turn(r);
      for (let p = 0; p < n; p++) if (p !== me) expect(act(r, p, 1, 0, CALL)).toBeUndefined();
      expect(act(r, me, 2, 0, CALL)).toBeUndefined();
      for (const bad of [1, 3, 1.5, NaN, Infinity, -2, 9999, '4' as unknown as number]) expect(act(r, me, 1, 0, bad), String(bad)).toBeUndefined();
      const one = act(r, me, 1, 0, CALL) as Room;
      expect(one.deal!.actions).toEqual([CALL]);
      expect(act(one, me, 1, 0, CALL), 'the same tap sent twice').toBeUndefined();
      expect(ready(one, me, 1, seeded(1))).toBeUndefined();
    }
  });
  it('deals again when everyone is ready, and passes the deal on', () => {
    let r = begin(3);
    const first = r.deal!.who[r.deal!.start.button] as number;
    r = go(go(r, FOLD), FOLD);
    const one = ready(r, 0, 1, seeded(2)) as Room;
    expect([one.deal!.id, awaited(one)]).toEqual([1, [1, 2]]);
    expect(ready(one, 0, 1, seeded(2))).toBeUndefined();
    expect(viewOf(one, 1).people.map((p) => p.ready)).toEqual([false, false, true]);
    const two = next(one);
    expect([two.deal!.id, two.deal!.count, two.deal!.who[two.deal!.start.button]]).toEqual([2, 2, (first + 1) % 3]);
    expect(two.deal!.start.stacks).toEqual(chipsIn(r.deal!, 3));
  });
  it('skips someone who’s away until they’re back, without ever paying for them', () => {
    expect(skip(begin(2), 0, seeded(1))).toBeUndefined();
    let r = begin(3);
    const away = turn(r);
    const others = [0, 1, 2].filter((p) => p !== away);
    r = skip(r, away, seeded(1)) as Room;
    expect(turn(r)).not.toBe(away);
    expect(r.deal!.actions).toEqual([FOLD]);
    expect(skip(r, away, seeded(1))).toBeUndefined();
    // The next hand doesn't wait for them, and a free look is taken.
    r = go(r, FOLD);
    expect(awaited(r)).toEqual(others);
    r = next(r);
    for (let i = 0; i < 12 && !handIn(r.deal!).over; i++) {
      expect(turn(r)).not.toBe(away);
      r = go(r, CALL);
    }
    r = back(r, away) as Room;
    expect(back(r, away)).toBeUndefined();
    expect(awaited(r)).toContain(away);
    // The last one it was waiting for goes away: the rest carry on.
    let w = go(go(begin(3), FOLD), FOLD);
    w = ready(ready(w, 0, 1, seeded(1)) as Room, 1, 1, seeded(1)) as Room;
    expect((skip(w, 2, seeded(1)) as Room).deal!.id).toBe(2);
  });
  it('plays whole matches in which nobody is ever sent a card they shouldn’t see, and all agree on everything else', () => {
    for (let n = 2; n <= 6; n++) {
      const random = seeded(n);
      let r = begin(n, n);
      let shows = 0;
      let folds = 0;
      let watched = 0;
      let matches = 0;
      for (let hands = 0; hands < 150; hands++) {
        for (;;) {
          const d = r.deal!;
          const full = handIn(d);
          const chips = chipsIn(d, n);
          expect(chips.reduce((a, b) => a + b) + (full.over ? 0 : full.pot)).toBe(n * stakeFor(n));
          for (let place = 0; place < n; place++) {
            const v = viewOf(r, place);
            const { start: s, who, actions } = v.deal!;
            const seen = handIn(v.deal!);
            if (!d.who.includes(place)) watched++;
            else expect(who[0]).toBe(0);
            expect(v.people[0]!.name).toBe(NAMES[place]);
            expect(JSON.stringify(v)).not.toContain('k-');
            who.forEach((p, i) => {
              const real = d.who.indexOf((p + place) % n);
              const open = p === 0 || (full.showdown && !full.folded[real]);
              expect(s.cards.slice(i * 2, i * 2 + 2)).toEqual(open ? full.hole(real) : [HIDDEN, HIDDEN]);
            });
            const known = full.over && !full.showdown ? handIn({ ...d, actions: d.actions.slice(0, -1) }).board : full.board;
            expect(s.cards.slice(who.length * 2).filter((c) => c !== HIDDEN)).toEqual(known);
            expect(actions).toEqual(d.actions);
            expect(seen.pot).toBe(full.pot);
            expect(full.over ? -1 : (who[seen.toAct]! + place) % n).toBe(full.over ? -1 : turn(r));
            const mine = chipsIn(v.deal!, n);
            expect(mine.map((_, i) => mine[(i - place + n) % n])).toEqual(chips);
          }
          if (full.over) {
            if (full.showdown) shows++; else folds++;
            break;
          }
          r = go(r, decide(full, STEADY, full.board.length ? strengths(full.board) : undefined, random));
        }
        if (finished(r.deal!)) matches++;
        r = next(r, random);
      }
      expect(r.won.reduce((a, b) => a + b)).toBe(matches);
      expect(shows).toBeGreaterThan(10);
      expect(folds).toBeGreaterThan(10);
      if (n > 2) expect(watched).toBeGreaterThan(0);
    }
  });
  it('gives the coach enough to go on, with the other cards hidden', () => {
    for (const n of [2, 4]) {
      let r = begin(n);
      while (handIn(r.deal!).board.length < 3) r = go(r, CALL);
      const place = turn(r);
      const styles = r.seats.map((_, i) => (i ? STEADY : undefined));
      const v = viewOf(r, place).deal!;
      const c = r.deal!.start.cards;
      const open = v.who.flatMap((p) => c.slice(((p + place) % n) * 2, ((p + place) % n) * 2 + 2));
      expect(judge({ start: v.start, actions: v.actions, styles })).toEqual(judge({ start: { ...v.start, cards: [...open, ...c.slice(n * 2)] }, actions: v.actions, styles }));
    }
  });
  it('knows whose seat is whose', () => {
    const r = begin(3);
    expect([seatOf(r, 'k-ann'), seatOf(r, 'k-cy'), seatOf(r, 'k-no')]).toEqual([0, 2, undefined]);
  });
});
