// How good every possible holding is on a given board, all at once.
import { chartCell, COMBOS, FIRST, SECOND, type Card } from './cards.ts';
import { BITS, COMPLETES, scoreSuits } from './evaluate.ts';
import starting from '../../data/starting.json' with { type: 'json' };

export interface Strengths {
  /** Hand score, or -1 when a card is already on the board. */
  readonly score: Int32Array;
  /** The share of other holdings this one beats, 0 to 1. */
  readonly rank: Float32Array;
  /** Cards that would complete a straight or a flush. */
  readonly outs: Uint8Array;
}

/** Chance of winning against one to five random hands, for each cell of the 13 by 13 chart. */
export const STARTING: readonly (readonly number[])[] = starting;

const keys = new Float64Array(COMBOS);

/** Rank holdings by score; equal ones share the middle place. */
function rankAll(score: ArrayLike<number>): Float32Array {
  const rank = new Float32Array(COMBOS);
  let n = 0;
  for (let i = 0; i < COMBOS; i++) if ((score[i] as number) >= 0) keys[n++] = (score[i] as number) * 2048 + i;
  const sorted = keys.subarray(0, n).sort();
  for (let i = 0; i < n; ) {
    const s = Math.floor((sorted[i] as number) / 2048);
    let j = i;
    while (j < n && Math.floor((sorted[j] as number) / 2048) === s) j++;
    for (let k = i; k < j; k++) rank[(sorted[k] as number) % 2048] = (i + j) / 2 / n;
    i = j;
  }
  return rank;
}

export function strengths(board: readonly Card[]): Strengths {
  const suits = [0, 0, 0, 0];
  const onBoard = new Uint8Array(52);
  for (const c of board) {
    suits[c & 3] = (suits[c & 3] as number) | (1 << (c >> 2));
    onBoard[c] = 1;
  }
  const [a, b, c, d] = suits as [number, number, number, number];
  const boardRanks = a | b | c | d;
  const score = new Int32Array(COMBOS);
  const outs = new Uint8Array(COMBOS);
  const s = [0, 0, 0, 0];
  for (let i = 0; i < COMBOS; i++) {
    const x = FIRST[i] as number;
    const y = SECOND[i] as number;
    if (onBoard[x] || onBoard[y]) {
      score[i] = -1;
      continue;
    }
    s[0] = a;
    s[1] = b;
    s[2] = c;
    s[3] = d;
    s[x & 3] = (s[x & 3] as number) | (1 << (x >> 2));
    s[y & 3] = (s[y & 3] as number) | (1 << (y >> 2));
    const value = scoreSuits(s[0], s[1], s[2], s[3]);
    score[i] = value;
    if (board.length === 5 || value >= 4 << 20) continue;
    let flush = 0;
    for (const suit of [x & 3, y & 3]) if ((BITS[s[suit] as number] as number) === 4) flush = 9;
    const straight = 4 * (BITS[(COMPLETES[s[0] | s[1] | s[2] | s[3]] as number) & ~(COMPLETES[boardRanks] as number)] as number);
    outs[i] = flush && straight ? flush + (straight * 3) / 4 : flush + straight;
  }
  return { score, rank: rankAll(score), outs };
}

/** Two cards before the flop, ranked by how they do against both a few players and many. */
export const PREFLOP_RANK: Float32Array = (() => {
  const worth = new Float64Array(COMBOS);
  for (let i = 0; i < COMBOS; i++) {
    const row = STARTING[chartCell(FIRST[i] as number, SECOND[i] as number)] as readonly number[];
    worth[i] = Math.round(((row[0] as number) + 2.5 * (row[3] as number)) * 1e4);
  }
  return rankAll(worth);
})();
