// The first three hands of the first match. The cards are arranged, and the app
// says so, so that each shows one thing: bet what's good, don't bet what isn't
// at someone who never folds, and weigh a price.
import { CALL, FLOP, type Action, type Hand } from './hand.ts';
import { parse, type Card } from './cards.ts';

interface Opening {
  readonly cards: string;
  readonly button: number;
  /** Robin's bet on the flop, when there is one. */
  readonly bets?: number;
  /** What to notice, from the deal to the last card. */
  readonly say: readonly [string, string, string, string];
}

export const OPENING: readonly Opening[] = [
  {
    cards: 'As Kh 8s 7s Ad 8c 3h 5s 9d',
    button: 0,
    say: [
      'These two cards are yours, and only you can see them. You’ve paid 1 to play and Robin has paid 2. Pay 1 more to stay in, or raise, since an ace and a king are great cards.',
      'These three cards are for both of you. One is an ace, and so is one of yours: a pair of aces. Robin calls with almost anything, so make Robin pay.',
      'A fourth card, and another round of betting. You still have your aces.',
      'That’s the last card. After this round, the best five cards win.',
    ],
  },
  {
    cards: '7h 4c Kd 6d Ks 9d 2c Jh 3s',
    button: 1,
    say: [
      'New cards, and not good ones. But you’ve already paid 2 and Robin has matched it, so seeing more is free.',
      'None of these match your cards. You could still bet with nothing, hoping Robin folds. That’s a bluff. Would Robin fold?',
      'Still nothing.',
      'Nothing. Sometimes the best thing you can do is lose as little as possible.',
    ],
  },
  {
    cards: 'Ah 7h Kc Qd Kh 9h 2c 4h 6s',
    button: 0,
    bets: 4,
    say: [
      'Both your cards are hearts. Five cards of one suit are called a flush, and a flush beats almost everything.',
      'Four hearts now. Robin wants 4 chips to see the next card. The bar is how often you’d win, and the mark is how often you need to.',
      'A heart. That’s your flush. Now, who calls with almost anything?',
      'Last card, and you still have the flush. One more bet?',
    ],
  },
];

export const openingCards = (n: number): readonly Card[] => parse((OPENING[n] as Opening).cards);

/** Robin's part in them. */
export function openingMove(n: number, hand: Hand): Action {
  const bets = OPENING[n]?.bets;
  return bets && hand.street === FLOP && !hand.high && bets >= hand.minRaise && bets <= hand.maxRaise ? bets : CALL;
}
