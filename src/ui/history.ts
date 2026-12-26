// Hands you've played, and what the coach made of each choice in them.
import type { Card } from '../core/cards.ts';
import { describeTwo, kindOf } from '../core/evaluate.ts';
import { FLOP, OVER, PREFLOP, replay, TURN, type Action, type Hand, type Start } from '../core/hand.ts';
import { habitOf, type Habit } from '../core/explain.ts';
import { verdict, type Judgement } from '../core/judge.ts';
import { FRIEND, PLAYERS, type PlayerId, type Player } from '../core/players.ts';
import { HIDDEN } from '../core/room.ts';
import { signal } from './dom.ts';
import { all, hear, put, tell } from './store.ts';

/** A hand as it was dealt and played. You are seat 0; players[0] is seat 1. */
export interface Round {
  readonly id: string;
  readonly players: readonly (PlayerId | 'friend')[];
  readonly start: Start;
  readonly actions: readonly Action[];
  /** What friends are called, by seat. */
  readonly names?: readonly string[];
  /** You aren't in it, and seat 0 is someone else's. */
  readonly watching?: true;
}
export interface Played extends Round {
  readonly at: number;
  /** By place in `actions`. */
  readonly judged: Readonly<Record<number, Judgement>>;
  readonly looked: boolean;
}

export const YOU = 0;
export const playerAt = (r: Round, seat: number): Player => {
  const id = r.players[seat - 1] ?? 'friend';
  return id === 'friend' ? { ...FRIEND, name: r.names?.[seat] ?? FRIEND.name } : PLAYERS[id];
};
export const isYou = (r: Round, seat: number): boolean => seat === YOU && !r.watching;
/** "You", or their name. */
export const nameAt = (r: Round, seat: number): string => (isYou(r, seat) ? 'You' : playerAt(r, seat).name);
/** Whether you may see a seat's cards. A friend's stay their own unless they're shown. */
export const known = (hand: Hand, seat: number): boolean => hand.hole(seat)[0] !== HIDDEN;
export const handAt = (r: Round, count = r.actions.length): Hand => replay(r.start, r.actions.slice(0, count));

export const hands = signal<readonly Played[]>([]);

export async function loadHands(): Promise<void> {
  hands.set((await all('hands')).sort((a, b) => b.at - a.at));
}
const add = (p: Played) => hands.set([p, ...hands.peek().filter((x) => x.id !== p.id)].sort((a, b) => b.at - a.at));
hear('hands', (p) => add(p as Played));

export function keep(p: Played): void {
  add(p);
  void put('hands', [p]);
  tell('hands', p);
}

export interface Mistake {
  readonly at: number;
  readonly cost: number;
  readonly habit: Habit;
}

/** Your choices that cost chips on average, in the order you made them. */
export function mistakesIn(p: Played): Mistake[] {
  const found: Mistake[] = [];
  const hand = replay(p.start, []);
  p.actions.forEach((action, at) => {
    const j = p.judged[at];
    if (j && hand.toAct === YOU) {
      const v = verdict(j, action);
      if (v.mistake) found.push({ at, cost: v.cost, habit: habitOf(hand, action, v.best.action) });
    }
    hand.act(action);
  });
  return found;
}

export const streetName = (street: number): string => (street === PREFLOP ? 'before the flop' : street === FLOP ? 'on the flop' : street === TURN ? 'on the turn' : 'on the river');

/** The cards on the table. When everyone folds, the ones that never came stay in the deck. */
export const boardOf = (r: Round): readonly Card[] => {
  const hand = handAt(r);
  return (hand.over && !hand.showdown ? handAt(r, r.actions.length - 1) : hand).board;
};
export const netOf = (r: Round): number => (handAt(r).finalStacks()[YOU] as number) - (r.start.stacks[YOU] as number);

function foldedOn(r: Round): number {
  const hand = replay(r.start, []);
  for (const a of r.actions) {
    const street = hand.street;
    const mine = hand.toAct === YOU;
    hand.act(a);
    if (mine && hand.folded[YOU]) return street;
  }
  return OVER;
}

const WITH = ['high card', 'a pair', 'two pair', 'three of a kind', 'a straight', 'a flush', 'a full house', 'four of a kind', 'a straight flush'] as const;

/** "Won 48 with two pair", "Lost 20, folded on the turn". */
export function titleOf(r: Round): string {
  const hand = handAt(r);
  const net = netOf(r);
  const what = net > 0 ? `Won ${net}` : net < 0 ? `Lost ${-net}` : 'Came out even';
  if (hand.folded[YOU]) return `${what}, folded ${streetName(foldedOn(r))}`;
  if (!hand.showdown) return `${what}, ${hand.size === 2 ? `${playerAt(r, 1).name} folded` : 'everyone folded'}`;
  return `${what} with ${WITH[kindOf(hand.scores()[YOU] as number)]}`;
}
export const cardsOf = (r: Round): string => describeTwo(...handAt(r, 0).hole(YOU));

/** Whether there's anything in it to look at: a good fold before the flop isn't. */
export const worthListing = (p: Played): boolean => Object.keys(p.judged).length > 0 && (foldedOn(p) !== PREFLOP || mistakesIn(p).length > 0);
