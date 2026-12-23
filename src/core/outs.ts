// Cards still to come that would turn a hand into something big.
import { without } from './cards.ts';
import { kindOf, score } from './evaluate.ts';
import type { Hand } from './hand.ts';

const [STRAIGHT, FLUSH, STRAIGHT_FLUSH] = [4, 5, 8] as const;

/** The cards still to come that would make you a straight or better, and what they'd make. */
export function coming(hand: Hand, seat: number): { readonly count: number; readonly what: string } | undefined {
  const board = hand.board;
  if (board.length < 3 || board.length > 4) return undefined;
  const mine = [...hand.hole(seat), ...board];
  if (kindOf(score(mine)) >= STRAIGHT) return undefined;
  const made = { straight: 0, flush: 0 };
  for (const c of without(mine)) {
    const after = score([...mine, c]);
    // One that lands for everybody is no help.
    if (kindOf(after) < STRAIGHT || (board.length === 4 && score([...board, c]) === after)) continue;
    if (kindOf(after) === STRAIGHT) made.straight++;
    else if (kindOf(after) === FLUSH || kindOf(after) === STRAIGHT_FLUSH) made.flush++;
  }
  const count = made.straight + made.flush;
  if (count < 4) return undefined;
  return { count, what: made.straight && made.flush ? 'a straight or a flush' : made.flush ? 'a flush' : 'a straight' };
}
