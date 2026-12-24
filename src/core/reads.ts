// What the others could be holding, worked out from what they did. Their real
// cards are never looked at.
import { COMBOS, comboOf, FIRST, rankOf, SECOND, type Card } from './cards.ts';
import { kindOf, score } from './evaluate.ts';
import { CALL, FOLD, Hand, PREFLOP, type Action, type Start } from './hand.ts';
import { lean, spotOf, type Style } from './players.ts';
import { PREFLOP_RANK, strengths, type Strengths } from './strength.ts';

/** How likely each holding is, adding up to 1. */
export type Read = Float64Array;

export function normalise(read: Read): Read {
  let sum = 0;
  for (const w of read) sum += w;
  if (sum > 0) for (let i = 0; i < read.length; i++) read[i] = (read[i] as number) / sum;
  return read;
}

export function removeCards(read: Read, cards: readonly Card[]): void {
  const gone = new Uint8Array(52);
  for (const c of cards) gone[c] = 1;
  for (let i = 0; i < COMBOS; i++) if (gone[FIRST[i] as number] || gone[SECOND[i] as number]) read[i] = 0;
}

/** Go through the hand so far, keeping what fits and fading what doesn't. */
export function readTable(start: Start, actions: readonly Action[], styles: readonly (Style | undefined)[], viewer = 0): (Read | undefined)[] {
  const hand = new Hand(start);
  const reads = styles.map((s, i) => (s && i !== viewer ? new Float64Array(COMBOS).fill(1) : undefined));
  const out = new Float64Array(2);
  let table: Strengths | undefined;
  let street = PREFLOP;
  for (const action of actions) {
    if (hand.street !== street) {
      street = hand.street;
      table = strengths(hand.board);
    }
    const read = reads[hand.toAct];
    const style = styles[hand.toAct];
    if (read && style && action !== FOLD) {
      const spot = spotOf(hand);
      for (let i = 0; i < COMBOS; i++) {
        if (!read[i]) continue;
        const rank = (table?.rank ?? PREFLOP_RANK)[i] as number;
        lean(spot, style, rank, table?.outs[i] ?? 0, out);
        const [fold, raise] = out as unknown as [number, number];
        read[i] = (read[i] as number) * Math.max(0.002, action === CALL ? 1 - fold - raise : raise);
      }
    }
    hand.act(action);
  }
  const seen = [...hand.hole(viewer), ...hand.board];
  return reads.map((r, i) => {
    if (!r || hand.folded[i]) return undefined;
    removeCards(r, seen);
    return normalise(r);
  });
}

export interface Group {
  readonly name: string;
  readonly share: number;
}

type Place = (a: Card, b: Card) => number;

/** Kinds of holding anyone can picture, and which of them two cards are. */
export function kindsOf(board: readonly Card[]): { readonly names: readonly string[]; readonly place: Place } {
  if (!board.length) {
    return {
      names: ['Pair of tens or higher', 'Smaller pair', 'Two high cards', 'An ace and a small card', 'Something else'],
      place: (a, b) => {
        const [hi, lo] = [Math.max(rankOf(a), rankOf(b)), Math.min(rankOf(a), rankOf(b))];
        if (hi === lo) return hi >= 8 ? 0 : 1;
        return lo >= 8 ? 2 : hi === 12 ? 3 : 4;
      },
    };
  }
  const { outs } = strengths(board);
  const more = board.length < 5;
  // A pair lying in the middle belongs to everyone, so it doesn't count as theirs.
  const middle = middleKind(board);
  const [strong, medium] = middle === 0 ? ['Two pair or better', 'A pair'] : middle === 1 ? ['Three of a kind or better', 'A pair of their own'] : ['Better than the middle', undefined];
  const names = [strong, ...(medium ? [medium] : []), ...(more ? ['One card from a straight or flush'] : []), middle ? 'Only what’s in the middle' : more ? 'Nothing yet' : 'Nothing'];
  return {
    names,
    place: (a, b) => {
      const kind = kindOf(score([a, b, ...board]));
      if (kind > middle + (medium ? 1 : 0)) return 0;
      if (medium && kind === middle + 1) return 1;
      return more && (outs[comboOf(a, b)] as number) >= 4 ? names.length - 2 : names.length - 1;
    },
  };
}

/** A read in words anyone can picture. */
export function groupsOf(read: Read, board: readonly Card[]): Group[] {
  const { names, place } = kindsOf(board);
  const sums = names.map(() => 0);
  for (let i = 0; i < COMBOS; i++) {
    if (!read[i]) continue;
    const k = place(FIRST[i] as number, SECOND[i] as number);
    sums[k] = (sums[k] as number) + (read[i] as number);
  }
  return names.map((name, k) => ({ name, share: sums[k] as number }));
}

/** What the middle makes by itself. */
function middleKind(board: readonly Card[]): number {
  if (board.length === 5) return kindOf(score(board));
  const counts = [...new Set(board.map(rankOf))].map((r) => board.filter((c) => rankOf(c) === r).length);
  const most = Math.max(...counts);
  return most === 4 ? 7 : most === 3 ? 3 : counts.filter((n) => n === 2).length;
}

/** How often this read is ahead of your cards right now. */
export function aheadOf(read: Read, hole: readonly [Card, Card], board: readonly Card[]): number {
  const { score: scores } = strengths(board);
  const mine = scores[comboOf(...hole)] as number;
  let ahead = 0;
  for (let i = 0; i < COMBOS; i++) if (read[i] && (scores[i] as number) > mine) ahead += read[i] as number;
  return ahead;
}
