// Math for a learner who knows exactly two cards plus what is on the table.
// Do not take a deal, opponent, or the rest of the deck as input.
import { cardName, chartCell, without, type Card } from './cards.ts';
import { beats, helps } from './count.ts';
import { bestFive, describe, describeTwo, KINDS, kindOf, score } from './evaluate.ts';
import { STARTING } from './strength.ts';

export interface Position {
  readonly hole: readonly [Card, Card];
  readonly board: readonly Card[];
}

export function position(hole: readonly Card[], board: readonly Card[]): Position | undefined {
  const known = [...hole, ...board];
  if (hole.length !== 2 || ![0, 3, 4, 5].includes(board.length) ||
      known.some(c => !Number.isInteger(c) || c < 0 || c > 51) || new Set(known).size !== known.length) return;
  return { hole: [hole[0]!, hole[1]!], board: [...board] };
}

export const street = (p: Position) => ['Preflop', '', '', 'Flop', 'Turn', 'River'][p.board.length]!;
export const pct = (fraction: number): string => (100 * fraction).toFixed(1) + '%';
export const price = (pot: number, call: number) => call / (pot + call);
export const value = (pot: number, call: number, share: number) => (pot + call) * share - call;

/** At least one of a fixed set, drawing without replacement. */
export function hit(total: number, marked: number, draws: number): number {
  let miss = 1;
  for (let i = 0; i < draws; i++) miss *= Math.max(0, total - marked - i) / (total - i);
  return 1 - miss;
}

export function count(p: Position) {
  const { hole, board } = p;
  const seen = [...hole, ...board];
  const next = helps(hole, board);
  const groups = new Map<string, Card[]>();
  for (const c of next?.cards ?? []) {
    const kind = KINDS[kindOf(score([...seen, c]))]!;
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind)!.push(c);
  }
  return {
    holding: board.length ? describe(score(seen)) : describeTwo(...hole),
    best: board.length ? bestFive(seen) : [],
    unseen: without(seen), next, groups, opponents: beats(hole, board),
  };
}

export interface Equity {
  readonly share: number;
  readonly exact?: { readonly wins: number; readonly ties: number; readonly total: number };
}

/** One uniformly random rival, no folds. Each possible final board leaves
 * the same number of pairs for the rival. Count ties for half the pot. */
export function equity({ hole, board }: Position): Equity {
  if (!board.length) return { share: STARTING[chartCell(...hole)]![0]! };
  const unseen = without([...hole, ...board]);
  let wins = 0, ties = 0, total = 0;
  function finish(rest: Card[]) {
    const shared = [...board, ...rest];
    const mine = score([...hole, ...shared]);
    const possible = unseen.filter(c => !rest.includes(c));
    const theirs = [...shared, 0, 0];
    for (let i = 0; i < possible.length; i++) {
      theirs[5] = possible[i]!;
      for (let j = 0; j < i; j++) {
        theirs[6] = possible[j]!;
        const other = score(theirs);
        total++;
        if (mine > other) wins++;
        if (mine === other) ties++;
      }
    }
  }
  if (board.length === 5) finish([]);
  else if (board.length === 4) for (const c of unseen) finish([c]);
  else unseen.forEach((a, i) => { for (const b of unseen.slice(i + 1)) finish([a, b]); });
  return { share: (wins + ties / 2) / total, exact: { wins, ties, total } };
}

// Explicit allowlist for the network boundary. All counts depend on these cards alone.
export function evidence(p: Position, odds: Equity) {
  const { holding, best, unseen, next, groups, opponents } = count(p);
  return {
    street: street(p), mine: p.hole.map(cardName), shared: p.board.map(cardName),
    holding, bestFive: best.map(cardName), unseen: unseen.length,
    improvementCardsByStrongestNewCategory: Object.fromEntries([...groups].map(([k, cards]) => [k, cards.map(cardName)])),
    hitOneOfThoseCards: next && {
      next: pct(next.cards.length / unseen.length), draws: next.draws,
      by: p.board.length ? 'river' : 'flop', chance: pct(next.chance),
    },
    rivalHandsNow: opponents,
    showdownAgainstOneRandomHand: { potShare: pct(odds.share), counts: odds.exact ?? 'preflop estimate' },
  };
}
