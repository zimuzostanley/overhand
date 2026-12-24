import { describe, expect, it } from 'vitest';
import { DECK, parse } from '../src/core/cards.ts';
import { amountsMean, choices, worked } from '../src/core/explain.ts';
import { CALL, FOLD, Hand, RIVER, type Start } from '../src/core/hand.ts';
import { draw, seeded } from '../src/core/random.ts';

const deal = (stacks: number[], holes: string, board = '2c 7d 9h Js 3c', button = 0): Start => ({ stacks, button, cards: parse(`${holes} ${board}`) });

describe('a hand', () => {
  it('starts left of the big blind, and lets the big blind act last', () => {
    const h = new Hand(deal([200, 200, 200], 'As Ad Ks Kd Qs Qd'));
    expect([h.smallBlind, h.bigBlind, h.toAct, h.pot]).toEqual([1, 2, 0, 3]);
    h.act(CALL).act(CALL);
    expect([h.street, h.toAct, h.toCall, h.canRaise]).toEqual([0, 2, 0, true]);
    h.act(CALL);
    expect([h.street, h.toAct, h.board.length]).toEqual([1, 1, 3]);
  });
  it('asks for nothing more when the other player is all in for less', () => {
    expect(new Hand(deal([39, 1], 'As Ad Ks Kd')).showdown).toBe(true);
    expect(new Hand(deal([1, 39], 'As Ad Ks Kd')).showdown).toBe(true);
    expect(new Hand(deal([39, 2], 'As Ad Ks Kd')).toCall).toBe(1);
  });
  it('never bets more than anyone could match', () => {
    const h = new Hand(deal([60, 20], 'As Ad Ks Kd'));
    expect([h.maxRaise, h.everything]).toEqual([20, 60]);
    // An older hand with every chip bet comes out the same.
    h.act(60).act(CALL);
    expect(h.finalStacks()).toEqual([80, 0]);
    expect(new Hand(deal([60, 20], 'As Ad Ks Kd')).act(6).act(20).canRaise).toBe(false);
  });
  it('can be played with bigger blinds', () => {
    const h = new Hand({ ...deal([40, 40], 'As Ad Ks Kd'), blind: 4 });
    expect([h.pot, h.toCall, h.minRaise]).toEqual([6, 2, 8]);
    h.act(CALL).act(CALL);
    expect(h.minRaise).toBe(4);
  });
  it('has the button post the small blind and act first with two players', () => {
    const h = new Hand(deal([200, 200], 'As Ad Ks Kd'));
    expect([h.smallBlind, h.toAct]).toEqual([0, 0]);
    h.act(CALL).act(CALL);
    expect(h.toAct).toBe(1);
  });
  it('makes a raise at least as big as the one before', () => {
    const h = new Hand(deal([200, 200, 200], 'As Ad Ks Kd Qs Qd'));
    expect(h.minRaise).toBe(4);
    h.act(10);
    expect(h.minRaise).toBe(18);
    expect(() => h.act(17)).toThrow();
  });
  it('doesn’t let a short all-in reopen the betting', () => {
    const h = new Hand(deal([200, 200, 15], 'As Ad Ks Kd Qs Qd'));
    h.act(10).act(CALL).act(15);
    expect([h.toAct, h.toCall, h.canRaise]).toEqual([0, 5, false]);
  });
  it('gives the pot to the last player left, without showing cards', () => {
    const h = new Hand(deal([200, 200, 200], '2s 3d Ks Kd Qs Qd'));
    h.act(10).act(FOLD).act(FOLD);
    expect([h.over, h.showdown, h.finalStacks()]).toEqual([true, false, [203, 199, 198]]);
  });
  it('makes side pots for shorter stacks', () => {
    const h = new Hand(deal([50, 100, 200], 'As Ad Ks Kd Qs Qd'));
    h.act(50).act(100).act(CALL);
    expect(h.pots()).toEqual([{ amount: 150, winners: [0] }, { amount: 100, winners: [1] }]);
    expect(h.finalStacks()).toEqual([150, 100, 100]);
  });
  it('hands back chips nobody could match', () => {
    const h = new Hand(deal([200, 50], '4s 5d Ks Kd'));
    h.act(200).act(CALL);
    expect(h.finalStacks()).toEqual([150, 100]);
  });
  it('splits a pot, odd chip to the left of the button', () => {
    const h = new Hand(deal([200, 200, 200], 'As Kd Ah Kc 2s 3d', 'Qc Jd 9h 8s 4c'));
    h.act(5).act(CALL).act(CALL);
    while (!h.over) h.act(CALL);
    expect(h.finalStacks()).toEqual([202, 203, 195]);
  });
  it('asks nobody once all but one are all in', () => {
    const h = new Hand(deal([200, 20, 200], 'As Ad Ks Kd Qs Qd'));
    h.act(FOLD).act(20).act(CALL);
    expect([h.over, h.showdown]).toEqual([true, true]);
  });
  it('never makes or loses a chip, whatever happens', () => {
    const random = seeded(3);
    for (let g = 0; g < 20_000; g++) {
      const n = 2 + (g % 5);
      const stacks = Array.from({ length: n }, () => 1 + Math.floor(random() * 60));
      const h = new Hand({ stacks, button: g % n, cards: draw(DECK, n * 2 + 5, random) });
      let steps = 0;
      while (!h.over) {
        const r = random();
        if (++steps > 200) throw new Error('Never ends');
        if (h.canRaise && r < 0.35) h.act(h.minRaise + Math.floor(random() * (h.maxRaise - h.minRaise + 1)));
        else h.act(h.toCall && r > 0.8 ? FOLD : CALL);
        expect(h.street === RIVER ? h.board.length : 5).toBe(5);
      }
      const end = h.finalStacks();
      expect(end.reduce((a, b) => a + b)).toBe(stacks.reduce((a, b) => a + b));
      expect(Math.min(...end)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('what the buttons do', () => {
  const start = deal([40, 40], 'As Ad Ks Kd');
  const at = (...actions: number[]) => choices(actions.reduce((h, a) => h.act(a), new Hand(start)), 'Robin').map((c) => c.join(': '));
  it('says what comes next, for this very turn', () => {
    expect(at()).toEqual([
      'Fold: Give up this hand. You lose the 1 you’ve put in.',
      'Call 1: Pay 1 and stay in. If Robin checks, three shared cards come. If Robin raises, you choose again.',
      'Raise: Go higher than the bet so far. Robin must pay the same or fold. If Robin folds, you win the pot.',
    ]);
    expect(at(CALL)[0]).toBe('Check: Pay nothing and stay in. Then three shared cards come.');
    expect(at(CALL, CALL)[0]).toBe('Check: Pay nothing and stay in. If Robin checks too, the fourth shared card comes. If Robin bets, you choose again.');
    expect(at(CALL, CALL, CALL, CALL, CALL, CALL, CALL)[0]).toBe('Check: Pay nothing and stay in. Then the cards are shown, and the best five win.');
    expect(at(CALL, CALL)[1]).toBe('Bet: Be the first to put chips in. Robin must pay the same or fold. If Robin folds, you win the pot.');
    const sizes = (stacks: number[], ...actions: number[]) => amountsMean(actions.reduce((h, a) => h.act(a), new Hand(deal(stacks, 'As Ad Ks Kd'))), 'Robin');
    expect(sizes([40, 40]).map(([label]) => label)).toEqual(['Smallest', 'Usual', 'All in']);
    expect(sizes([40, 40]).at(-1)![1]).toBe('Every chip you have. If Robin folds, you win the pot. If Robin calls, there’s no more betting: the rest of the shared cards come at once, and the best five win. Lose, and you’re out of chips.');
    expect(sizes([60, 20]).at(-1)).toEqual(['The most', 'As much as Robin can match. If Robin folds, you win the pot. If Robin calls, there’s no more betting: the rest of the shared cards come at once, and the best five win. Lose, and you still have 40 chips.']);
    expect(at(40)).toEqual(['Fold: Give up this hand. You lose the 2 you’ve put in.', 'Call 38: Put in your last 38 and stay in. Then the rest of the shared cards come, and the best five win.']);
  });
  it('shows a way to work the chance out that agrees with the lesson', () => {
    const h = new Hand(deal([40, 40], 'Ah 7h Ks Kd', '9h 2h 4c Js 3c')).act(CALL).act(CALL).act(CALL);
    expect(worked(h, 0.5, 'Robin')[1]).toBe('You can get close yourself. 9 cards would make you a flush. Two cards are still to come, so count each of them four times: you’d get there about 36 times in 100. You can win without it too, so your real chance is higher.');
    expect(worked(h.act(CALL).act(CALL), 0.2, 'Robin')[1]).toBe('You can get close yourself. 9 cards would make you a flush. One card is still to come, so count each of them twice: you’d get there about 18 times in 100.');
  });
});
