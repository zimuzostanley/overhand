// What can be counted from the cards alone: which ones still to come help you,
// and how many hands beat you now. Nothing about how anyone plays.
import { rankOf, without, type Card } from './cards.ts';
import { KINDS, kindOf, score } from './evaluate.ts';

const THREE = 3;

/** A name for each kind of hand, and how many cards or holdings make it. */
export type Tally = readonly (readonly [name: string, count: number])[];

const tally = (kinds: readonly number[], name: (kind: number) => string): Tally => [...new Set(kinds)].sort((a, b) => a - b).map((k) => [name(k), kinds.filter((x) => x === k).length]);

export interface Helps {
  readonly cards: readonly Card[];
  readonly kinds: Tally;
  /** How many cards you can't see. */
  readonly unseen: number;
  /** How many are still to come. */
  readonly draws: number;
  /** How often at least one of them turns up. */
  readonly chance: number;
}

/** The cards that would make you a better kind of hand, leaving out what they'd give everybody. */
export function helps(hole: readonly Card[], board: readonly Card[]): Helps | undefined {
  const draws = board.length ? 5 - board.length : 3;
  if (!draws) return undefined;
  const mine = [...hole, ...board];
  const now = kindOf(score(mine));
  const unseen = without(mine);
  const own = hole.map(rankOf);
  const shared = board.map(rankOf);
  const made = unseen.flatMap((card) => {
    const kind = kindOf(score([...mine, card]));
    // A second king in the middle is everyone's pair of kings.
    const everyones = kind <= THREE && shared.includes(rankOf(card)) && !own.includes(rankOf(card));
    return kind > now && !everyones ? [{ card, kind }] : [];
  });
  let none = 1;
  for (let i = 0; i < draws; i++) none *= (unseen.length - made.length - i) / (unseen.length - i);
  return { cards: made.map((m) => m.card), kinds: tally(made.map((m) => m.kind), (k) => (KINDS[k] as string).toLowerCase()), unseen: unseen.length, draws, chance: 1 - none };
}

const BETTER = ['Higher cards', 'A better pair', 'Better two pair', 'Better three of a kind', 'A higher straight', 'A higher flush', 'A better full house', 'Better four of a kind', 'A higher straight flush'] as const;

export interface Beats {
  /** Every two cards someone could have. */
  readonly ways: number;
  readonly ahead: number;
  readonly level: number;
  readonly kinds: Tally;
}

/** How many of the hands someone could have are better than yours, as things stand. */
export function beats(hole: readonly Card[], board: readonly Card[]): Beats | undefined {
  if (!board.length) return undefined;
  const mine = score([...hole, ...board]);
  const unseen = without([...hole, ...board]);
  const better: number[] = [];
  let level = 0;
  unseen.forEach((a, i) => {
    for (const b of unseen.slice(i + 1)) {
      const theirs = score([a, b, ...board]);
      if (theirs > mine) better.push(kindOf(theirs));
      else if (theirs === mine) level++;
    }
  });
  return { ways: (unseen.length * (unseen.length - 1)) / 2, ahead: better.length, level, kinds: tally(better, (k) => (k === kindOf(mine) ? (BETTER[k] as string) : (KINDS[k] as string))) };
}
