// Why each hand is as rare as it is, counted one choice at a time, and where
// it came from. tests/why.test.ts deals every possible hand to check the sums.
import { DECK, rankOf, RANKS, suitOf, SUITS, type Card } from './cards.ts';
import type { Show } from './lessons.ts';

/** One number in the sum, and what it counts. */
export interface Term {
  readonly n: number;
  readonly what: string;
  readonly by?: '−' | '÷';
}
export interface Frame {
  readonly head: string;
  readonly say: string;
  readonly show: Show;
  /** The sum so far. */
  readonly sum?: readonly Term[];
}
/** A kind of hand, numbered as in KINDS, or the whole deck. */
export type Subject = number | 'deck';

export const HANDS = 2_598_960;
/** How many of all the hands are of each kind. */
export const WAYS = [1_302_540, 1_098_240, 123_552, 54_912, 10_200, 5_108, 3_744, 624, 40] as const;
/** Out of 10,000 deals, rounded. */
export const inTenThousand = (kind: number): number => Math.round(((WAYS[kind] as number) / HANDS) * 10_000);
export const worth = (sum: readonly Term[]): number => sum.reduce((all, { n, by }) => (by === '−' ? all - n : by === '÷' ? all / n : all * n), 1);

const text = (cards: readonly Card[]): string => cards.map((c) => `${RANKS[rankOf(c)]}${SUITS[suitOf(c)]}`).join(' ');
/** All four of each of these numbers. */
const numbers = (ranks: string): string => text(DECK.filter((c) => ranks.includes(RANKS[rankOf(c)] as string)));
const allBut = (ranks: string): string => text(DECK.filter((c) => !ranks.includes(RANKS[rankOf(c)] as string)));
const suited = (suit: string): string => text(DECK.filter((c) => SUITS[suitOf(c)] === suit));
const EVERY = text(DECK);
const side = (...cards: string[]): Show => ({ rows: cards.map((c) => ({ cards: c })), side: true });

const NUMBER: Term = { n: 13, what: 'numbers' };
const counted = (steps: readonly (readonly [head: string, say: string, show: Show, ...terms: Term[]])[]): Frame[] => {
  const sum: Term[] = [];
  return steps.map(([head, say, show, ...terms]) => ({ head, say, show, sum: [...sum, ...terms].slice(0, sum.push(...terms)) }));
};
const last = (kind: number, head: string, say: string): Frame => ({ head, say, show: { square: kind } });

const HOW_RARE: Readonly<Record<Subject, readonly Frame[]>> = {
  deck: counted([
    ['Deal five cards', 'The first can be any of 52. That leaves 51 for the second, then 50, 49 and 48.', { pick: { from: EVERY, taken: 'Ts 6h Jd 2c 8c' } }, { n: 52, what: '1st' }, { n: 51, what: '2nd' }, { n: 50, what: '3rd' }, { n: 49, what: '4th' }, { n: 48, what: '5th' }],
    ['The order doesn’t matter', 'Five places for the first card, four for the next, then 3, 2 and 1. That’s 120 orders of one hand.', { rows: [{ cards: 'Ts 6h Jd 2c 8c' }, { cards: '8c Jd Ts 2c 6h' }] }, { n: 120, what: 'orders', by: '÷' }],
  ]),
  0: [
    ...counted([
      ['Five different numbers', 'Any five of the 13: 1,287 ways, just like picking five hearts. Ten of those are in a row, so leave them out.', { pick: { from: numbers('AQ963'), taken: '' } }, { n: 1277, what: 'sets of numbers' }],
      ['Mixed suits', 'Each card can be any of four suits: 4 × 4 × 4 × 4 × 4 is 1,024. Leave out the four that are all one suit.', { pick: { from: numbers('AQ963'), taken: 'Ah Qc 9d 6s 3h' } }, { n: 1020, what: 'mixes of suits' }],
    ]),
    last(0, 'Half of all deals', 'With so many ways to miss, nothing at all is the most common hand. So everything else beats it.'),
  ],
  1: [
    ...counted([
      ['Which number?', 'A pair can be twos, threes, or anything up to aces. That’s 13 choices. Say it’s kings.', { pick: { from: numbers('K'), taken: '' } }, NUMBER],
      ['Which two kings?', 'There are four in the deck. You can pick two of them in six ways.', side('Ks Kh', 'Ks Kd', 'Ks Kc', 'Kh Kd', 'Kh Kc', 'Kd Kc'), { n: 6, what: 'pairs' }],
      ['Why you multiply', 'Six pairs of kings, six pairs of queens, and so on. That’s 13 columns with six in each: 78 pairs.', { pairs: true }],
      ['Three other numbers', '12 × 11 × 10 ways. But these six are the same three cards, so divide by 6: 220.', side('9h 7c 4s', '9h 4s 7c', '7c 9h 4s', '7c 4s 9h', '4s 9h 7c', '4s 7c 9h'), { n: 220, what: 'sets of numbers' }],
      ['Any suits', 'Each of the three can be any of four suits. 4 × 4 × 4 is 64.', { pick: { from: numbers('974'), taken: '9h 7c 4s' } }, { n: 64, what: 'mixes of suits' }],
    ]),
    last(1, '42 deals in 100', 'The other three cards can be almost anything. That’s why pairs turn up all the time.'),
  ],
  2: [
    ...counted([
      ['Which two numbers?', 'Jacks and fours is the same as fours and jacks. So take 13 × 12 and halve it: 78.', { couples: ['J', '4'] }, { n: 78, what: 'two numbers' }],
      ['Which jacks, and which fours?', 'There are six ways to pick two jacks, and six ways to pick two fours.', { pick: { from: numbers('J4'), taken: 'Js Jd 4h 4c' } }, { n: 6, what: 'jacks' }, { n: 6, what: 'fours' }],
      ['One more card', 'Anything but another jack or four. That leaves 44.', { pick: { from: allBut('J4'), taken: 'As' } }, { n: 44, what: 'last card' }],
    ]),
    last(2, '1 deal in 21', 'With one pair, three cards are free. Here only one is. That makes it nine times rarer.'),
  ],
  3: [
    ...counted([
      ['Which number?', '13 choices again. Say it’s eights.', { pick: { from: numbers('8'), taken: '' } }, NUMBER],
      ['Which three eights?', 'Taking three of four means leaving one behind. So there are only four ways.', side('8s 8h 8d', '8s 8h 8c', '8s 8d 8c', '8h 8d 8c'), { n: 4, what: 'threes' }],
      ['Two other numbers', '12 × 11 ways. But these are the same two cards, so halve it: 66.', side('Kc 5s', '5s Kc'), { n: 66, what: 'two numbers' }],
      ['Any suits', 'Each of the two can be any of four suits. 4 × 4 is 16.', { pick: { from: numbers('K5'), taken: 'Kc 5s' } }, { n: 16, what: 'mixes of suits' }],
    ]),
    last(3, '1 deal in 47', 'If you hold a pair, only two cards in the deck make it three. More of them give you a second pair.'),
  ],
  4: [
    ...counted([
      ['Where does it start?', 'The top card can be anything from an ace down to a five. That’s only ten runs of numbers.', { ladder: true }, { n: 10, what: 'places' }],
      ['Any suit will do', 'Each card has four suits to choose from. Five times over, 4 × 4 × 4 × 4 × 4 is 1,024.', { pick: { from: numbers('98765'), taken: '9s 8d 7d 6c 5h' } }, { n: 1024, what: 'mixes of suits' }],
      ['Leave out the special ones', 'Ten runs in each of four suits makes 40 that are all one suit. They’re straight flushes, which are better.', { pick: { from: numbers('98765'), taken: '9c 8c 7c 6c 5c' } }, { n: 40, what: 'straight flushes', by: '−' }],
    ]),
    last(4, '1 deal in 255', 'Three of a kind can be made in five times as many ways. Here all five cards have to fit.'),
  ],
  5: [
    ...counted([
      ['Which suit?', 'Only four choices. Say it’s hearts.', { pick: { from: suited('h'), taken: '' } }, { n: 4, what: 'suits' }],
      ['Any five hearts', 'Count them like any deal: 13 × 12 × 11 × 10 × 9, divided by 120 orders, is 1,287.', { pick: { from: suited('h'), taken: 'Kh Jh 8h 5h 3h' } }, { n: 1287, what: 'fives' }],
      ['Leave out the special ones', 'Ten runs in each of four suits makes 40 that are in a row. They’re straight flushes, which are better.', { pick: { from: suited('h'), taken: '9h 8h 7h 6h 5h' } }, { n: 40, what: 'straight flushes', by: '−' }],
    ]),
    last(5, '1 deal in 509', 'A straight can be made in twice as many ways. Sharing a suit is harder than being in a row.'),
  ],
  6: [
    ...counted([
      ['Three of which number?', '13 choices. Say it’s tens.', { pick: { from: numbers('T'), taken: '' } }, { n: 13, what: 'three of' }],
      ['Which three tens?', 'Leave one of the four behind. Four ways.', side('Ts Th Td', 'Ts Th Tc', 'Ts Td Tc', 'Th Td Tc'), { n: 4, what: 'threes' }],
      ['Two of which number?', 'Any of the 12 that are left. Say it’s sixes.', { pick: { from: allBut('T'), taken: numbers('6') } }, { n: 12, what: 'two of' }],
      ['Which two sixes?', 'Six ways to pick two of the four. And now all five cards are used.', side('6s 6h', '6s 6d', '6s 6c', '6h 6d', '6h 6c', '6d 6c'), { n: 6, what: 'pairs' }],
    ]),
    last(6, '1 deal in 694', 'A flush needs one suit, but almost any five numbers. Here every card has to match another’s number.'),
  ],
  7: [
    ...counted([
      ['Which number?', '13 choices. Say it’s sevens.', { pick: { from: numbers('7'), taken: '' } }, NUMBER],
      ['Which four sevens?', 'All of them. There’s only one way to do that.', { pick: { from: '', taken: numbers('7') } }, { n: 1, what: 'four' }],
      ['One more card', 'Any of the other 48. It makes no difference which.', { pick: { from: allBut('7'), taken: 'Qs' } }, { n: 48, what: 'last card' }],
    ]),
    last(7, '1 deal in 4,165', 'You need every one of them, so there’s only one way. A full house can choose its three and its two.'),
  ],
  8: [
    ...counted([
      ['Where does it start?', 'Ten places, from an ace down to a five. The same as any straight.', { ladder: true }, { n: 10, what: 'places' }],
      ['Which suit?', 'Only four choices, because all five cards must share it.', { pick: { from: numbers('98765'), taken: '9c 8c 7c 6c 5c' } }, { n: 4, what: 'suits' }],
    ]),
    last(8, '1 deal in 64,974', 'You’d need six or seven squares like this to expect just one. So nothing beats it.'),
  ],
};

const TWENTY = 'As Ks Qs Js Ts Ah Kh Qh Jh Th Ad Kd Qd Jd Td Ac Kc Qc Jc Tc';
/** Only where there's something true to tell. Sources are in docs/words.md. */
const WHERE_FROM: Partial<Readonly<Record<Subject, readonly Frame[]>>> = {
  4: [
    { head: 'It means one after another', say: 'The cards run on with no gaps. In 1864 a rule book called it a “straight sequence”.', show: { rows: [{ cards: '9s 8d 7d 6c 5h' }] } },
    { head: 'It was let in late', say: 'That book said straights only counted in some places. People were still arguing about them in 1892.', show: { facts: [['Pairs and fours', '1820s'], ['Flushes', 'by 1845'], ['Straights', 'some, by 1864']] } },
  ],
  5: [
    { head: 'It probably means “flow”', say: 'It seems to go back to a Latin word for that. Card games used words like it long before poker.', show: { rows: [{ cards: 'Kh Jh 8h 5h 3h' }] } },
    { head: 'The first pack was too small', say: 'Poker began with 20 cards, so each suit had only five. You could make just four flushes.', show: { pick: { from: TWENTY, taken: 'Ah Kh Qh Jh Th' } } },
    { head: 'A bigger pack made room', say: 'In the 1830s more people began using all 52 cards, 13 in each suit. By 1845, flushes were in a rule book.', show: { pick: { from: EVERY, taken: suited('h') } } },
  ],
  6: [
    { head: 'It was just called “a full”', say: 'In the first poker game, it was the only hand that used all five cards. The others had cards to spare.', show: { rows: [{ label: 'Full', cards: 'Ts Td Th Kc Ks' }, { label: 'Three to use, two to spare', cards: 'Qs Qd Qh Ac Js', lit: 'Qs Qd Qh' }] } },
    { head: 'The “house” came later', say: 'People were saying “full house” by 1881. Nobody seems to have written down why.', show: { facts: [['A full', 'at first'], ['Full house', 'by 1881']] } },
  ],
  7: [
    { head: 'Four aces couldn’t lose', say: 'At first there was no better hand, and nobody else could have the same. If you had it, you’d won.', show: { rows: [{ cards: 'As Ah Ad Ac Kd', lit: 'As Ah Ad Ac' }] } },
  ],
  8: [
    { head: 'It was added to beat four aces', say: 'In 1864 some players wanted a hand above four of a kind. It was harder to get, and it meant no one was sure to win.', show: { rows: [{ label: 'Four aces', cards: 'As Ah Ad Ac Kd' }, { label: 'Beats it', cards: '9c 8c 7c 6c 5c' }] } },
  ],
};

export const ASIDES = { rare: HOW_RARE, past: WHERE_FROM } as const;
export type Aside = keyof typeof ASIDES;
