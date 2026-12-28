// The first three hands of the first match. The cards are arranged, and the app
// says so, so that each shows one thing: bet what's good, don't bet what isn't
// at someone who never folds, and weigh a price.
import { CALL, FLOP, type Action, type Hand } from './hand.ts';
import { parse, type Card } from './cards.ts';
import type { Point } from './lessons.ts';

/** One thing to notice, and where on the table it is. */
export interface Beat {
  readonly head: string;
  readonly say: string;
  readonly point?: Point;
  /** What each button does is listed instead of anything said. */
  readonly choices?: true;
}

interface Opening {
  readonly cards: string;
  readonly button: number;
  /** Robin's bet on the flop, when there is one. */
  readonly bets?: number;
  /** For each round of betting, one thing at a time. You choose after the last. */
  readonly beats: readonly [readonly Beat[], readonly Beat[], readonly Beat[], readonly Beat[]];
}

export const OPENING: readonly Opening[] = [
  {
    cards: 'As Kh 8s 7s Ad 8c 3h 5s 9d',
    button: 0,
    beats: [
      [
        { head: 'The bottom row is yours', say: 'You have an ace and a king. Only you can see them.', point: [0] },
        { head: 'The top row is Robin’s', say: 'Robin has two cards as well. They’re face down, so you have to guess.', point: [1] },
        { head: 'The middle row is for you both', say: 'Five cards will go here. Whoever makes the best five, from their own two and these, wins.', point: 'middle' },
        { head: 'They come a few at a time', say: 'First three, then one, then one more. Each time, you both choose again: stay in, bet, or give up.', point: 'middle' },
        { head: 'You’re playing for the pot', say: 'That’s the chips you’ve both bet so far. The winner takes them all.', point: 'pot' },
        { head: 'You’ve each paid a little already', say: 'You put in 1 and Robin put in 2. Everyone takes turns at this, so there’s always something to win. These payments are called blinds.', point: [0, 1] },
        { head: 'Three things you can do', say: '', choices: true },
        { head: 'Now you choose', say: 'Aces and kings are the highest cards, so you want to stay in.' },
      ],
      [
        { head: 'The first three shared cards', say: 'You and Robin can both use them. Two more will come, one at a time.', point: 'middle' },
        { head: 'You have a pair of aces', say: 'One ace is yours and the other is in the middle. Two that match are called a pair, and aces are the best pair there is.', point: [0] },
        { head: 'Robin checked. What will you do?', say: 'Checking means staying in without betting. You could check too. But your cards are good, so bet: Robin must then pay the same, or give up.' },
      ],
      [{ head: 'A fourth card', say: 'The five doesn’t help you, but you still have your pair of aces. Bet again?' }],
      [{ head: 'The fifth card, and the last', say: 'After this round of betting, you both show your cards and the best five win. You still have your aces.' }],
    ],
  },
  {
    cards: '7h 4c Kd 6d Ks 9d 2c Jh 3s',
    button: 1,
    beats: [
      [
        { head: 'The D has moved', say: 'It marks the dealer, and moves one player along after every hand. The blinds move too, so this time you paid the 2.', point: 'dealer' },
        { head: 'Not such good cards', say: 'A seven and a four. They’re low, and they don’t match.', point: [0] },
        { head: 'But staying in is free', say: 'It was your turn to pay 2, and Robin has paid 2 as well. So you can check, and see three more cards for nothing.' },
      ],
      [
        { head: 'Nothing here matches', say: 'A king, a nine and a two. None of them goes with your seven or your four.', point: 'middle' },
        { head: 'You could bet anyway', say: 'If Robin gave up, you’d win with nothing. That’s called a bluff. But Robin hardly ever gives up. Would it work?' },
      ],
      [{ head: 'Still nothing', say: 'The jack doesn’t help either. Checking is still free.' }],
      [{ head: 'Nothing at the end', say: 'You’ll probably lose this one. That’s fine, as long as it doesn’t cost you much.' }],
    ],
  },
  {
    cards: 'Ah 7h Kc Qd Kh 9h 2c 4h 6s',
    button: 0,
    bets: 4,
    beats: [
      [
        { head: 'Both your cards are hearts', say: 'Five cards with the same shape are called a flush. A flush beats a pair, and nearly everything else.', point: [0] },
        { head: 'Worth seeing more', say: 'You have two hearts, and five cards are still to come. Pay 1 more to match Robin and see the next three.' },
      ],
      [
        { head: 'Now you have four hearts', say: 'Two are yours and two are in the middle. One more makes a flush.', point: [0, 'middle'] },
        { head: 'But Robin bets 4', say: 'To stay in, you have to pay 4 too. Is that worth it?', point: [1] },
        { head: 'The bar can tell you', say: 'You’d pay 4 of a 12-chip pot. So you need to win one time in three: that’s the mark. The bar is how often you would. Hint shows this too.' },
      ],
      [
        { head: 'That’s your flush', say: 'The four of hearts makes five: two of yours and three in the middle.', point: [0, 'middle'] },
        { head: 'Now it’s your turn to bet', say: 'Robin hardly ever gives up, so good cards get paid.' },
      ],
      [{ head: 'The last card', say: 'The six changes nothing. You still have your flush. One more bet?' }],
    ],
  },
];

export const openingCards = (n: number): readonly Card[] => parse((OPENING[n] as Opening).cards);

/** Robin's part in them. */
export function openingMove(n: number, hand: Hand): Action {
  const bets = OPENING[n]?.bets;
  return bets && hand.street === FLOP && !hand.high && bets >= hand.minRaise && bets <= hand.maxRaise ? bets : CALL;
}
