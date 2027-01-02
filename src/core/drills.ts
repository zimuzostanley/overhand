// Endless small questions, made up on the spot and answered by the same code
// that runs the table.
import { DECK, rankName, rankOf, rankPlural, without, type Card } from './cards.ts';
import { describe, kindOf, score } from './evaluate.ts';
import { draw, type Random } from './random.ts';

export type DrillKind = 'winner' | 'outs' | 'price' | 'ways';
export interface Drill {
  readonly ask: string;
  readonly options: readonly string[];
  readonly right: number;
  readonly why: string;
  readonly board?: readonly Card[];
  readonly hands?: readonly (readonly Card[])[];
  /** Cards to light up on the deck once answered. */
  readonly good?: readonly Card[];
  /** What the lit cards are, if they aren't ones that help. */
  readonly lit?: string;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function winner(random: Random): Drill {
  for (;;) {
    const cards = draw(DECK, 9, random);
    const board = cards.slice(4);
    const hands = [cards.slice(0, 2), cards.slice(2, 4)];
    const [a, b] = hands.map((h) => score([...h, ...board])) as [number, number];
    // Skip the dull ones, and keep the same kind on both sides coming up.
    if (Math.max(kindOf(a), kindOf(b)) < 1 || (kindOf(a) !== kindOf(b) && random() < 0.6)) continue;
    if (a === b && random() < 0.5) continue;
    const right = a > b ? 0 : a < b ? 1 : 2;
    const [x, y] = [describe(a), describe(b)];
    const why = right === 2
      ? `Both play ${x}, with the same five cards.`
      : x === y ? `Both have ${x}. The next highest card that differs decides it.` : `${capital(right ? y : x)}, against ${right ? x : y}.`;
    return { ask: 'Who wins?', options: ['First', 'Second', 'They share it'], right, why, board, hands };
  }
}

const OUTS = [4, 8, 9, 12, 15];

function outs(random: Random): Drill {
  const wanted = OUTS[Math.floor(random() * 4.5)] as number;
  for (;;) {
    const cards = draw(DECK, 5, random);
    const [a, b, ...board] = cards as [Card, Card, ...Card[]];
    if (kindOf(score(cards)) >= 3) continue;
    const makes = (c: Card): number => kindOf(score([...cards, c]));
    const good = without(cards).filter((c) => [4, 5, 8].includes(makes(c)));
    const count = good.length;
    if (count !== wanted) continue;
    const kinds = new Set(good.map((c) => (makes(c) === 4 ? 'straight' : 'flush')));
    const what = kinds.size > 1 ? 'a straight or a flush' : `a ${[...kinds][0]}`;
    const parts = count === 9 ? 'Thirteen of the suit, less the four you can see.' : count === 4 ? 'Only one number fits, and there are four of it.' : count === 8 ? 'Two numbers fit, four cards each.' : 'Nine for the flush, and the straight cards that aren’t already counted.';
    return { ask: `How many cards give you ${what}?`, options: OUTS.map(String), right: OUTS.indexOf(count), why: `${parts} ${count} of the 47 cards you can’t see is ${Math.round((count / 47) * 100)}% for the next one.`, board, hands: [[a, b]], good };
  }
}

function price(random: Random): Drill {
  for (;;) {
    const before = 20 + 10 * Math.floor(random() * 9);
    const bet = Math.round((before * ([0.25, 0.5, 0.75, 1][Math.floor(random() * 4)] as number)) / 5) * 5;
    const pot = before + bet;
    const need = bet / (pot + bet);
    const chance = Math.round(10 + random() * 35) / 100;
    if (!bet || Math.abs(chance - need) < 0.04) continue;
    const call = chance > need;
    return {
      ask: `The pot is ${pot} and you must pay ${bet} to call. You win ${Math.round(chance * 100)}% of the time, and there’s no betting after this.`,
      options: ['Fold', 'Call'],
      right: call ? 1 : 0,
      why: `${bet} out of a final pot of ${pot + bet} is ${Math.round(need * 100)}%. You win ${call ? 'more' : 'less'} often than that, so calling ${call ? 'makes' : 'loses'} ${Math.abs(Math.round(chance * (pot + bet) - bet))} chips on average.`,
    };
  }
}

const COUNTS = [3, 6, 9, 12, 16];

/** How many ways someone else can hold two cards, once you've seen five. */
function ways(random: Random): Drill {
  const pair = random() < 0.5;
  for (;;) {
    const cards = draw(DECK, 5, random);
    const [a, b] = draw(Array.from({ length: 13 }, (_, r) => r), 2, random).sort((x, y) => y - x) as [number, number];
    const left = (r: number) => without(cards).filter((c) => rankOf(c) === r);
    const [x, y] = [left(a), left(b)];
    const count = pair ? (x.length * (x.length - 1)) / 2 : x.length * y.length;
    // With none of them out it's 6 or 16 every time, so mostly skip those.
    if (!COUNTS.includes(count) || ((count === 6 && pair) || count === 16 ? random() < 0.8 : false)) continue;
    return {
      ask: pair ? `How many ways can they have two ${rankPlural(a)}?` : `How many ways can they have ${rankName(a)}-${rankName(b)}?`,
      options: COUNTS.map(String),
      right: COUNTS.indexOf(count),
      why: pair ? `There are ${x.length} ${rankPlural(a)} left. You can choose two of them ${count} ways.` : `${x.length} ${rankPlural(a)} and ${y.length} ${rankPlural(b)} are left. ${x.length} times ${y.length} is ${count}.`,
      board: cards.slice(2),
      hands: [cards.slice(0, 2)],
      good: pair ? x : [...x, ...y],
      lit: 'left',
    };
  }
}

export const makeDrill = (kind: DrillKind, random: Random): Drill => ({ winner, outs, price, ways })[kind](random);
