// Which hand wins. A score is a plain number: the higher one takes the pot,
// equal ones share it. Bits 20 up are the kind of hand, then five ranks.
import { rankName, rankOf, rankPlural, suitOf, type Card } from './cards.ts';

export const KINDS = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'] as const;
export const kindOf = (score: number): number => score >> 20;

export const BITS = new Uint8Array(8192);
/** Top card of the best straight in a set of ranks, plus one; 0 for none. */
const STRAIGHT = new Uint8Array(8192);
/** The five highest ranks, four bits each. */
const TOP = new Uint32Array(8192);
/** Ranks that would complete a straight. */
export const COMPLETES = new Uint16Array(8192);

for (let m = 0; m < 8192; m++) {
  BITS[m] = (BITS[m >> 1] as number) + (m & 1);
  for (let high = 12; high >= 3; high--) {
    const need = high === 3 ? 0b1000000001111 : 0b11111 << (high - 4);
    if ((m & need) === need) {
      STRAIGHT[m] = high + 1;
      break;
    }
  }
  let left = 5;
  for (let r = 12; r >= 0 && left; r--) if (m & (1 << r)) TOP[m] = (TOP[m] as number) | (r << (4 * --left));
}
for (let m = 0; m < 8192; m++) {
  for (let r = 0; r < 13; r++) if ((STRAIGHT[m | (1 << r)] as number) > (STRAIGHT[m] as number)) COMPLETES[m] = (COMPLETES[m] as number) | (1 << r);
}

const high = (mask: number): number => 31 - Math.clz32(mask);

/** Score from the ranks held in each suit: five to seven cards. */
export function scoreSuits(a: number, b: number, c: number, d: number): number {
  const flush = (BITS[a] as number) > 4 ? a : (BITS[b] as number) > 4 ? b : (BITS[c] as number) > 4 ? c : (BITS[d] as number) > 4 ? d : 0;
  if (flush && STRAIGHT[flush]) return (8 << 20) | (((STRAIGHT[flush] as number) - 1) << 16);
  const ranks = a | b | c | d;
  const two = (a & b) | (c & d) | ((a | b) & (c | d));
  const three = (a & b & (c | d)) | (c & d & (a | b));
  const four = a & b & c & d;
  if (four) {
    const q = high(four);
    return (7 << 20) | (q << 16) | (high(ranks & ~(1 << q)) << 12);
  }
  if (three) {
    const t = high(three);
    const rest = two & ~(1 << t);
    if (rest) return (6 << 20) | (t << 16) | (high(rest) << 12);
  }
  if (flush) return (5 << 20) | (TOP[flush] as number);
  if (STRAIGHT[ranks]) return (4 << 20) | (((STRAIGHT[ranks] as number) - 1) << 16);
  if (three) {
    const t = high(three);
    return (3 << 20) | (t << 16) | (((TOP[ranks & ~(1 << t)] as number) >> 12) << 8);
  }
  if (two) {
    const p = high(two);
    const rest = two & ~(1 << p);
    if (rest) {
      const q = high(rest);
      return (2 << 20) | (p << 16) | (q << 12) | (high(ranks & ~(1 << p) & ~(1 << q)) << 8);
    }
    return (1 << 20) | (p << 16) | (((TOP[ranks & ~(1 << p)] as number) >> 8) << 4);
  }
  return TOP[ranks] as number;
}

export function score(cards: readonly Card[]): number {
  const s = [0, 0, 0, 0];
  for (const c of cards) s[suitOf(c)] = (s[suitOf(c)] as number) | (1 << rankOf(c));
  return scoreSuits(s[0] as number, s[1] as number, s[2] as number, s[3] as number);
}

/** The five cards that count. */
export function bestFive(cards: readonly Card[]): Card[] {
  const target = score(cards);
  const pick = (from: number, chosen: Card[]): Card[] | undefined => {
    if (chosen.length === 5) return score(chosen) === target ? chosen : undefined;
    for (let i = from; i <= cards.length - (5 - chosen.length); i++) {
      const found = pick(i + 1, [...chosen, cards[i] as Card]);
      if (found) return found;
    }
    return undefined;
  };
  return pick(0, []) ?? [...cards];
}

const rankAt = (s: number, place: number): number => (s >> (16 - 4 * place)) & 15;

/** Both ends of a straight. The ace is low below a five. */
const run = (top: number): string => `${rankName(top === 3 ? 12 : top - 4)} to ${rankName(top)}`;

/** A hand in words, to follow "you have". */
export function describe(s: number): string {
  const [first, second] = [rankAt(s, 0), rankAt(s, 1)];
  switch (kindOf(s)) {
    case 8:
      return first === 12 ? 'a royal flush' : `a straight flush, ${run(first)}`;
    case 7:
      return `four ${rankPlural(first)}`;
    case 6:
      return `a full house, ${rankPlural(first)} over ${rankPlural(second)}`;
    case 5:
      return `a flush, ${rankName(first)} high`;
    case 4:
      return `a straight, ${run(first)}`;
    case 3:
      return `three ${rankPlural(first)}`;
    case 2:
      return `two pair, ${rankPlural(first)} and ${rankPlural(second)}`;
    case 1:
      return `a pair of ${rankPlural(first)}`;
    default:
      return `${rankName(first)} high`;
  }
}

/** The same without the details, which the cards themselves show: "a straight", "two pair". */
export const brief = (s: number): string => describe(s).split(',')[0] as string;

/** The cards that make your hand what it's called: both tens of a pair, all five of a flush. With nothing yet, the four that are one short of a flush. */
export function makers(hole: readonly Card[], board: readonly Card[]): Card[] {
  const all = [...hole, ...board];
  const kind = kindOf(score(all));
  if (kind === 0) return board.length < 5 ? [0, 1, 2, 3].map((s) => all.filter((c) => suitOf(c) === s)).find((of) => of.length === 4) ?? [] : [];
  // Among the five that count, so a third pair stays out of it.
  const five = all.length < 5 ? all : bestFive(all);
  return [1, 2, 3, 7].includes(kind) ? five.filter((c) => five.some((d) => d !== c && rankOf(d) === rankOf(c))) : five;
}

/** Whether the pair or better is lying in the middle, with nothing of yours in it. */
export function everyones(s: number, hole: readonly Card[]): boolean {
  const kind = kindOf(s);
  if (![1, 2, 3, 7].includes(kind)) return false;
  const key = kind === 2 ? [rankAt(s, 0), rankAt(s, 1)] : [rankAt(s, 0)];
  return !hole.some((c) => key.includes(rankOf(c)));
}

/** The side card that separates two hands of the same words: "queen", or nothing. */
export function kicker(better: number, worse: number): string | undefined {
  if (better <= worse || describe(better) !== describe(worse)) return undefined;
  for (let p = 0; p < 5; p++) if (rankAt(better, p) !== rankAt(worse, p)) return rankName(rankAt(better, p));
  return undefined;
}

/** Two cards before the flop, in words. */
export function describeTwo(a: Card, b: Card): string {
  const [hi, lo] = [Math.max(rankOf(a), rankOf(b)), Math.min(rankOf(a), rankOf(b))];
  if (hi === lo) return `a pair of ${rankPlural(hi)}`;
  return `${rankName(hi)}-${rankName(lo)}, ${suitOf(a) === suitOf(b) ? 'same suit' : 'different suits'}`;
}
