// A card is a number: rank * 4 + suit, with the two as rank 0 and the ace as 12.
export type Card = number;

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';
export const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
const RANK_NAMES = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'] as const;

export const rankOf = (c: Card): number => c >> 2;
export const suitOf = (c: Card): number => c & 3;
export const rankName = (rank: number): string => RANK_NAMES[rank] ?? '';
export const rankPlural = (rank: number): string => (rank === 4 ? 'sixes' : `${rankName(rank)}s`);
export const cardName = (c: Card): string => `${rankName(rankOf(c))} of ${SUIT_NAMES[suitOf(c)]}`;
/** What's printed on the card: 10, not T. */
export const rankMark = (rank: number): string => (rank === 8 ? '10' : (RANKS[rank] ?? ''));

/** "Ah Kd" to cards. Throws on anything that isn't a card. */
export function parse(text: string): Card[] {
  return text.split(' ').filter(Boolean).map((t) => {
    const rank = RANKS.indexOf(t[0] ?? '');
    const suit = SUITS.indexOf(t[1] ?? '');
    if (t.length !== 2 || rank < 0 || suit < 0) throw new Error(`Not a card: ${t}`);
    return rank * 4 + suit;
  });
}

export const DECK: readonly Card[] = Array.from({ length: 52 }, (_, i) => i);
export const without = (seen: readonly Card[]): Card[] => DECK.filter((c) => !seen.includes(c));

/** Every two-card holding, numbered 0 to 1325. */
export const COMBOS = 1326;
export const FIRST = new Uint8Array(COMBOS);
export const SECOND = new Uint8Array(COMBOS);
const INDEX = new Uint16Array(52 * 52);
for (let a = 0, i = 0; a < 52; a++) {
  for (let b = a + 1; b < 52; b++, i++) {
    FIRST[i] = a;
    SECOND[i] = b;
    INDEX[a * 52 + b] = INDEX[b * 52 + a] = i;
  }
}
export const comboOf = (a: Card, b: Card): number => INDEX[a * 52 + b] as number;

/** The 13 by 13 chart: pairs on the diagonal, same suit above it, two suits below. */
export function chartCell(a: Card, b: Card): number {
  const hi = 12 - Math.max(rankOf(a), rankOf(b));
  const lo = 12 - Math.min(rankOf(a), rankOf(b));
  return suitOf(a) === suitOf(b) ? hi * 13 + lo : lo * 13 + hi;
}
