// A match between two people. The server keeps one of these and is the only
// place that knows all the cards; each player is sent what they may see.
import { DECK, type Card } from './cards.ts';
import { blindAt, DUEL, Hand, replay, type Action, type Start } from './hand.ts';
import { draw, type Random } from './random.ts';

/** A card you may not see. */
export const HIDDEN = -1;

export interface Dealt {
  /** Counts up for as long as the room lasts, so a late tap can't land on another hand. */
  readonly id: number;
  /** Which hand of the match this is, from 1. */
  readonly count: number;
  readonly start: Start;
  readonly actions: readonly Action[];
}

export interface Room {
  /** Whose they are: a fingerprint of a key that only that player's device has. The one who made the room is first. */
  readonly seats: readonly string[];
  readonly deal?: Dealt;
  /** Who has asked for the next hand. */
  readonly ready: readonly [boolean, boolean];
  /** Matches won, by seat. */
  readonly won: readonly [number, number];
}

export type Side = 0 | 1;

/** What one player is sent. They are always seat 0. Nothing is dealt until the other one sits down. */
export interface View {
  readonly deal?: Dealt;
  readonly ready: readonly [boolean, boolean];
  readonly won: readonly [number, number];
}

export const other = (side: Side): Side => (side ? 0 : 1);
export const sideOf = (room: Room, key: string): Side | undefined => {
  const i = room.seats.indexOf(key);
  return i < 0 ? undefined : (i as Side);
};

const deal = (random: Random, id: number, count: number, button: number, stacks: readonly number[]): Dealt => ({
  id,
  count,
  start: { stacks, button, blind: blindAt(count), cards: draw(DECK, 9, random) },
  actions: [],
});

const NEITHER = [false, false] as const;

export const open = (host: string): Room => ({ seats: [host], ready: NEITHER, won: [0, 0] });

/**
 * The second player sits down and the first hand is dealt. Nobody else fits.
 * They deal, and so act first: they're certainly here, while whoever sent the
 * link may still be in another app.
 */
export function join(room: Room, seat: string, random: Random): Room | undefined {
  const [host] = room.seats;
  if (!host || room.seats.length > 1 || host === seat) return undefined;
  return { ...room, seats: [host, seat], deal: deal(random, 1, 1, 1, [DUEL, DUEL]) };
}

/** A choice, if it's this player's turn, on the hand and at the moment they were looking at, and the rules allow it. */
export function act(room: Room, side: Side, id: number, at: number, action: Action): Room | undefined {
  const { deal: d } = room;
  if (!d || d.id !== id || d.actions.length !== at || !Number.isInteger(action)) return undefined;
  const hand = replay(d.start, d.actions);
  if (hand.toAct !== side) return undefined;
  try {
    hand.act(action);
  } catch {
    return undefined;
  }
  const next = { ...d, actions: [...d.actions, action] };
  const left = hand.over ? hand.finalStacks() : undefined;
  const won = left?.includes(0) ? ([room.won[0] + (left[0] ? 1 : 0), room.won[1] + (left[1] ? 1 : 0)] as const) : room.won;
  return { ...room, deal: next, ready: NEITHER, won };
}

/** This player is done looking. When both are, the next hand is dealt, or the next match. */
export function ready(room: Room, side: Side, id: number, random: Random): Room | undefined {
  const { deal: d } = room;
  if (!d || d.id !== id || room.ready[side]) return undefined;
  const hand = replay(d.start, d.actions);
  if (!hand.over) return undefined;
  if (!room.ready[other(side)]) return { ...room, ready: side ? [false, true] : [true, false] };
  const stacks = hand.finalStacks();
  const button = 1 - d.start.button;
  return { ...room, ready: NEITHER, deal: stacks.includes(0) ? deal(random, d.id + 1, 1, button, [DUEL, DUEL]) : deal(random, d.id + 1, d.count + 1, button, stacks) };
}

const turned = <T>([a, b]: readonly [T, T], side: Side): [T, T] => (side ? [b, a] : [a, b]);

/** The cards as this player sees them: theirs first, and the rest only once they're face up. */
function cardsFor(hand: Hand, before: Hand, side: Side): Card[] {
  const theirs = hand.showdown ? hand.hole(other(side)) : [HIDDEN, HIDDEN];
  // When someone folds, the cards that never came stay in the deck.
  const out = hand.showdown ? hand.board : before.board;
  return [...hand.hole(side), ...theirs, ...Array.from({ length: 5 }, (_, i) => out[i] ?? HIDDEN)];
}

/** Everything this player may know, turned so that they are seat 0. */
export function viewOf(room: Room, side: Side): View {
  const { deal: d } = room;
  const hand = d && replay(d.start, d.actions);
  return {
    ready: turned(room.ready, side),
    won: turned(room.won, side),
    ...(d && hand
      ? {
          deal: {
            ...d,
            start: {
              ...d.start,
              stacks: turned(d.start.stacks as [number, number], side),
              button: side ? 1 - d.start.button : d.start.button,
              cards: cardsFor(hand, hand.over ? replay(d.start, d.actions.slice(0, -1)) : hand, side),
            },
          },
        }
      : {}),
  };
}

/** What a player's app says to the server. */
export type Ask =
  | { readonly t: 'make' | 'hello' | 'join'; readonly key: string }
  | { readonly t: 'act'; readonly id: number; readonly at: number; readonly action: Action }
  | { readonly t: 'ready'; readonly id: number }
  | { readonly t: 'end' | 'look' };

/** What it answers: the game, or why there isn't one for you. */
export type Answer =
  | { readonly t: 'room'; readonly view: View; /** Whether the other player is connected. */ readonly here: boolean }
  | { readonly t: 'free' | 'full' | 'gone' | 'ended' };

/** Closes the older of two tabs in the same seat. */
export const ELSEWHERE = 4001;
export const ROOM_ID = /^[a-z2-9]{10}$/;
export const KEY = /^[0-9a-f]{32}$/;
