import { describe, expect, it } from 'vitest';
import { DECK, parse, without } from '../src/core/cards.ts';
import { actionLabel, habitOf, praise, reasons } from '../src/core/explain.ts';
import { CALL, DUEL, FOLD, Hand, replay, type Action, type Start } from '../src/core/hand.ts';
import { enough, equity, judge, strong, verdict, type Judgement } from '../src/core/judge.ts';
import { coming } from '../src/core/outs.ts';
import { OPENING, openingCards, openingMove } from '../src/core/opening.ts';
import { decide, FRIEND, PLAYERS, STEADY } from '../src/core/players.ts';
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
  // Every hint there can be, one-on-one, at the big table and with friends.
  it.each(['robin', 'noor', 'kit', 'alex', 'sam', 'friend', 'four', 'six'])('always shows its reasons, short, with numbers, and never against its own bar: %s', (who) => {
    const random = seeded(23);
    const size = who === 'six' ? 6 : who === 'four' ? 4 : 2;
    const friend = who === 'friend';
    const others = size > 2 ? Object.values(PLAYERS).slice(0, size - 1) : friend ? [FRIEND] : [PLAYERS[who as keyof typeof PLAYERS]];
    const styles = [undefined, ...others.map((o) => o.style)];
    let asked = 0;
    for (let g = 0; g < 9; g++) {
      const start = { stacks: styles.map(() => (size > 2 ? 200 : DUEL)), button: g % size, cards: draw(DECK, size * 2 + 5, random) };
      const hand = new Hand(start);
      const actions: Action[] = [];
      while (!hand.over) {
        if (hand.toAct === 0) {
          const j = judge({ start, actions, styles, guess: friend });
          const about = { rival: size === 2 ? 'Ann' : undefined, guess: friend };
          const best = j.options.find((o) => o.action === j.best)!;
          // As a hint, and when it stops you or looks back at what you did.
          for (const taken of [undefined, ...j.options.map((o) => o.action)]) {
            const { fill, held, mark, thoughts } = reasons(hand, j, { ...about, taken });
            const all = thoughts.map((t) => t.join(': ')).join(' / ');
            asked++;
            expect(thoughts.length, all).toBeLessThanOrEqual(4);
            expect(thoughts.length + (mark === undefined ? 0 : 1), `more than one thing to go on: ${all}`).toBeGreaterThanOrEqual(2);
            expect(all).toMatch(/\d|almost/);
            expect(all).not.toMatch(/NaN|undefined/);
            for (const [name, says] of thoughts) {
              expect(name.length, name).toBeLessThanOrEqual(13);
              expect(says.length, says).toBeLessThanOrEqual(54);
            }
            for (const x of [fill, held, mark ?? 0]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1 + 1e-9); }
            expect(held).toBeLessThanOrEqual(fill + 1e-9);
            if (taken !== undefined || mark === undefined) continue;
            // When the bar says one thing and the advice another, it has to say why.
            if (j.best === CALL && fill < mark || j.best === FOLD && fill >= mark) expect(all).toMatch(/But: /);
          }
          if (hand.toCall && best.action > 0 && !strong(best) && hand.board.length) {
            // Raising with nothing has to pay for itself, and isn't tried on a friend.
            expect(friend).toBe(false);
            expect(best.folds).toBeGreaterThan(enough(j, best.action));
          }
        }
        const a = decide(hand, hand.toAct ? styles[hand.toAct]! : { ...STEADY, loose: 0.5 }, hand.board.length ? strengths(hand.board) : undefined, random);
        actions.push(a);
        hand.act(a);
      }
    }
    expect(asked).toBeGreaterThan(15);
  });
  it('agrees with what each warm-up hand is there to show', () => {
    const play = (n: number) => {
      const start = { stacks: [DUEL, DUEL], button: OPENING[n]!.button, cards: openingCards(n) };
      const hand = new Hand(start);
      const log: Action[] = [];
      const seen: { street: number; toCall: number; j: Judgement }[] = [];
      while (!hand.over) {
        let a = openingMove(n, hand);
        if (hand.toAct === 0) {
          const j = judge({ start, actions: log, styles: [undefined, PLAYERS.robin.style] });
          seen.push({ street: hand.street, toCall: hand.toCall, j });
          a = CALL;
        }
        log.push(a);
        hand.act(a);
      }
      return { seen, left: hand.finalStacks()[0]! };
    };
    const [aces, nothing, flush] = [play(0), play(1), play(2)];
    // Aces: bet, and checking is a mistake.
    expect(aces.seen[1]!.j.best).toBeGreaterThan(0);
    expect(verdict(aces.seen[1]!.j, CALL).mistake).toBe(true);
    expect(aces.left).toBeGreaterThan(DUEL);
    // Nothing: check, and any bet is a mistake.
    for (const { j } of nothing.seen.slice(1)) {
      expect(j.best).toBe(CALL);
      for (const o of j.options) if (o.action > 0) expect(verdict(j, o.action).mistake).toBe(true);
    }
    expect(nothing.left).toBeLessThan(DUEL);
    // Four hearts: paying 4 is right and folding isn't. Then the flush comes.
    expect(flush.seen[1]!.toCall).toBe(4);
    expect(verdict(flush.seen[1]!.j, CALL).mistake).toBe(false);
    expect(verdict(flush.seen[1]!.j, FOLD).mistake).toBe(true);
    expect(flush.seen[2]!.j.best).toBeGreaterThan(0);
    expect(flush.left).toBeGreaterThan(DUEL);
  });
  it('never looks at the other player’s cards', () => {
    const a = ask('Ts Td 9c 4d 2c 7d 9h Js 3c', [6, CALL, CALL]).j;
    const b = ask('Ts Td Ac Ah 2c 7d 9h Js 3c', [6, CALL, CALL]).j;
    expect(Math.abs(a.chance - b.chance)).toBeLessThan(0.03);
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
  it('always has something to say, and names the habit', () => {
    const { j, hand } = ask('7s 2d 9c 4d 2c 7h 9h Js 3c', [8], 'noor', 1);
    expect(reasons(hand, j).thoughts.length).toBeGreaterThan(1);
    expect(habitOf(hand, CALL, FOLD)).toBe('loose');
    expect(actionLabel(hand, CALL)).toBe('Call 6');
  });
  it('stops an all-in that risks far more than it could win, and says so', () => {
    const { j, hand } = ask('Kd 7h 9c 4d 2c 7s 9h Js 3c', [], 'noor');
    const all = judge({ start: { stacks: [200, 200], button: 0, cards: parse('Kd 7h 9c 4d 2c 7s 9h Js 3c') }, actions: [], styles: [undefined, PLAYERS.noor.style], also: 200 });
    expect(j.best).toBeGreaterThan(0);
    expect(verdict(all, 200)).toMatchObject({ mistake: true, oversized: true });
    expect(reasons(hand, all, { rival: 'Noor', taken: 200 }).thoughts.slice(1)).toEqual([['Your bet', 'risk 199 to win 3'], ['Instead', expect.stringMatching(/^risk \d to win 3$/)]]);
  });
  it('never stops anyone for not bluffing, or for betting when ahead', () => {
    const random = seeded(4);
    let missed = 0;
    for (let g = 0; g < 10; g++) {
      const who = [PLAYERS.alex, PLAYERS.noor][g % 2]!;
      const start = { stacks: [DUEL, DUEL], button: g % 2, cards: draw(DECK, 9, random) };
      const hand = new Hand(start);
      const actions: Action[] = [];
      while (!hand.over) {
        if (hand.toAct === 0) {
          const j = judge({ start, actions, styles: [undefined, who.style] });
          const best = j.options.find((o) => o.action === j.best)!;
          if (best.action > 0 && best.called! < 0.5 && !hand.toCall) {
            expect(verdict(j, CALL).mistake).toBe(false);
            missed += Number(verdict(j, CALL).missed);
          }
          for (const o of j.options) if (o.action > 0 && o.called! >= 0.5 && verdict(j, o.action).mistake) expect(verdict(j, o.action).oversized).toBe(true);
        }
        const a = decide(hand, hand.toAct ? who.style : STEADY, hand.board.length ? strengths(hand.board) : undefined, random);
        actions.push(a);
        hand.act(a);
      }
    }
    expect(missed).toBeGreaterThan(0);
  });
  it('folds weak hands at a full table, and never stops anyone from folding them', () => {
    const styles = [undefined, ...Object.values(PLAYERS).map((p) => p.style)];
    for (const two of ['Qd 8c', 'Jd 9c', 'Jd 2c', 'Kd 7c']) {
      const mine = parse(two);
      const start = { stacks: Array.from({ length: 6 }, () => 200), button: 3, cards: [...mine, ...without(mine).slice(0, 15)] };
      const j = judge({ start, actions: [], styles });
      expect(j.best, two).toBe(FOLD);
      expect(verdict(j, FOLD).mistake).toBe(false);
    }
  });
  it('raises good cards first in at a full table, whatever the sums say', () => {
    const styles = [undefined, ...Object.values(PLAYERS).map((p) => p.style)];
    for (const two of ['7s 7d', 'Ks Ts', 'Ah Td', 'Js Jd', 'Qd Th']) {
      const mine = parse(two);
      const j = judge({ start: { stacks: Array.from({ length: 6 }, () => 200), button: 3, cards: [...mine, ...without(mine).slice(0, 15)] }, actions: [], styles });
      expect(j.best, two).toBeGreaterThan(0);
    }
  });
  it('never calls a losing choice good, or as good as another', () => {
    const at = (cards: string, actions: Action[], who: keyof typeof PLAYERS, taken: Action, stacks = [40, 40], button = 1) => {
      const start = { stacks, button, cards: parse(cards) };
      const hand = replay(start, actions);
      const j = judge({ start, actions, styles: [undefined, PLAYERS[who].style], also: taken });
      return { v: verdict(j, taken), j, said: praise(hand, j, taken) };
    };
    // Four-two, all in before the flop.
    expect(at('4d 2c As Kd 9c 8c 3h Js 5d', [40], 'kit', CALL).v.mistake).toBe(true);
    // One more chip to see the flop is never much of a mistake.
    const cheap = at('9h 7s As Kd 9c 8c 3h Js 5d', [], 'kit', CALL, [40, 40], 0);
    expect(cheap.v.mistake).toBe(false);
    expect(cheap.v.taken.worth).toBeGreaterThanOrEqual(-1);
    // Ace high, all in for 38 to win 4.
    expect(at('As 7h 4c 4d Th Qd 8s 2c 3d', [CALL, CALL], 'kit', 38).v).toMatchObject({ mistake: true, oversized: true });
  });
  it.each(['robin', 'noor', 'kit', 'sam'] as const)('says only what’s true of every choice, against %s', (who) => {
    const random = seeded(12);
    for (let g = 0; g < 4; g++) {
      const start = { stacks: [DUEL, DUEL], button: g % 2, cards: draw(DECK, 9, random) };
      const hand = new Hand(start);
      const actions: Action[] = [];
      while (!hand.over) {
        if (hand.toAct === 0) {
          const j = judge({ start, actions, styles: [undefined, PLAYERS[who].style] });
          for (const o of j.options) {
            const v = verdict(j, o.action);
            const said = v.mistake ? undefined : praise(hand, j, o.action);
            if (said) expect(said.split(' ').length, said).toBeLessThanOrEqual(6);
            if (said?.endsWith('was better.')) expect(v.cost).toBeGreaterThan(1);
            if (said?.startsWith('Good')) expect(Math.sign(v.best.action)).toBe(Math.sign(o.action));
            if (o.action > 0 && o.action === j.best && !o.strong && hand.board.length) {
              expect(hand.high, 'no bluffing at a bet').toBe(0);
              expect(o.folds).toBeGreaterThanOrEqual(0.2);
            }
          }
        }
        const a = decide(hand, hand.toAct ? PLAYERS[who].style : STEADY, hand.board.length ? strengths(hand.board) : undefined, random);
        actions.push(a);
        hand.act(a);
      }
    }
  });
  it('knows the odds when every card is face up', () => {
    const at = (a: string, b: string, board = '') => equity([parse(a), parse(b)], parse(board));
    expect(at('As Ad', 'Ks Kd')).toBeGreaterThan(0.78);
    expect(at('As Ad', 'Ks Kd')).toBeLessThan(0.86);
    expect(at('As Ad', 'Ks Kh', '2c 3d 7h 9s 9d')).toBe(1);
    // A six makes the same straight for both.
    expect(at('As Ad', 'Ks Kh', '2c 3d 4h 5s')).toBeCloseTo(42 / 44, 1);
    expect(at('As Kd', '9h 8h', 'Kh 4h 2c Js')).toBeCloseTo(35 / 44, 6);
    expect(at('2s 3d', 'As Ad', 'Ah Ac Kd Kh Qs')).toBe(0);
  });
  it('talks about the players who are really left', () => {
    const styles = [undefined, ...Object.values(PLAYERS).map((p) => p.style)];
    const at = (two: string, button: number, actions: Action[], stacks = Array.from({ length: 6 }, () => 200)) => {
      const mine = parse(two);
      const start = { stacks, button, cards: [...mine, ...without(mine).slice(0, 15)] };
      const j = judge({ start, actions, styles });
      const hand = replay(start, actions);
      return { j, all: [reasons(hand, j).thoughts.flat(), ...j.options.map((o) => (verdict(j, o.action).mistake ? reasons(hand, j, { taken: o.action }).thoughts.flat() : praise(hand, j, o.action)))].join(' | ') };
    };
    // Everyone folds to your small blind: one player left, and no raise.
    const blinds = at('Kh 7c', 5, [FOLD, FOLD, FOLD, FOLD]);
    expect(blinds.j.players).toBe(2);
    expect(blinds.j.loose).toBe(false);
    expect(blinds.all).not.toMatch(/\d players|Your cards|After a raise/);
    // A raise and a call, with the blinds to come: never "few players" or "only one".
    expect(at('Ah Qd', 0, [FOLD, 6, CALL]).all).not.toMatch(/few players|only one/);
    // Nobody has chips left to bet, so nobody can ask for more.
    const last = judge({ start: { stacks: [40, 10], button: 1, cards: parse('Jh Ts As Kd 9c 8c 3h 2s 5d') }, actions: [10], styles: [undefined, PLAYERS.sam.style] });
    const hand = replay({ stacks: [40, 10], button: 1, cards: parse('Jh Ts As Kd 9c 8c 3h 2s 5d') }, [10]);
    for (const best of [FOLD, last.best]) expect(reasons(hand, { ...last, best }).thoughts.join()).not.toMatch(/again/);
  });
  it('raises Kit with nothing when folding is all Kit will do, and says what it hangs on', () => {
    const question = { start: { stacks: [60, 60], button: 1, cards: parse('Qs 6d Td Jc 8h 2d Ah 5c 7s') }, actions: [CALL, CALL, CALL, 3], styles: [undefined, PLAYERS.kit.style] };
    const [j, hand] = [judge(question), replay(question.start, question.actions)];
    expect(j.best).toBeGreaterThan(0);
    expect(reasons(hand, j, { rival: 'Kit' }).thoughts.map(([about]) => about)).toEqual(['You win', 'To call', 'But', 'If you raise']);
    expect(reasons(hand, j, { rival: 'Kit' }).thoughts[3]![1]).toMatch(/^Kit (usually folds|folds often enough)$/);
    expect(judge({ ...question, guess: true }).best).toBeLessThanOrEqual(CALL);
    // At the big table it's how good your two cards are that counts.
    const six = { start: { stacks: Array.from({ length: 6 }, () => 200), button: 3, cards: [...parse('7s 2d'), ...without(parse('7s 2d')).slice(0, 15)] }, actions: [], styles: [undefined, ...Object.values(PLAYERS).map((p) => p.style)] };
    expect(reasons(replay(six.start, []), judge(six)).thoughts).toEqual([['Your cards', expect.stringMatching(/^beat /)], ['6 players', expect.stringMatching(/^need to beat \d in 10$/)]]);
    // Nobody knows how a friend plays, and the hint doesn't pretend to.
    expect(reasons(hand, j, { rival: 'Ann', guess: true }).thoughts[3]![1]).toMatch(/^a careful player (usually folds|folds often enough|may fold)/);
  });
});
