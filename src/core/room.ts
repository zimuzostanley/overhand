// A match between two to six people. The server keeps one of these and is the
// only place that knows all the cards; each player is sent what they may see.
import { DECK, type Card } from './cards.ts';
import { blindAt, CALL, DUEL, FOLD, Hand, replay, type Action, type Start } from './hand.ts';
import { draw, type Random } from './random.ts';

/** A card you may not see. */
export const HIDDEN = -1;
export const MOST = 6;
/** What each starts with when there are more than two: enough to wait for good cards. */
const CROWD = 100;
/** Sooner than with two, or six people could be at it for an hour. */
const CROWD_DOUBLING = 6;
export const stakeFor = (players: number): number => (players === 2 ? DUEL : CROWD);

export interface Seat {
  /** A fingerprint of a key that only this player's device has. */
  readonly key: string;
  readonly name: string;
  /** Away, and the others have stopped waiting. Checks when it's free and folds when it isn't. */
  readonly skipped?: true;
}

export interface Dealt {
  /** Counts up for as long as the room lasts, so a late tap can't land on another hand. */
  readonly id: number;
  /** Which hand of the match this is, from 1. */
  readonly count: number;
  /** Who's in it, by place in the room, in the order they sit. */
  readonly who: readonly number[];
  readonly start: Start;
  readonly actions: readonly Action[];
  /** Which of those were made for someone being skipped. */
  readonly auto?: readonly number[];
}

export interface Room {
  /** How many are meant to play. */
  readonly size: number;
  /** Whoever made the room is first. */
  readonly seats: readonly Seat[];
  readonly deal?: Dealt;
  /** Who has asked for the next hand, by place in the room. */
  readonly ready: readonly number[];
  /** Matches won, by place in the room. */
  readonly won: readonly number[];
}

/** Someone in the room, as another player sees them. */
export interface Person {
  readonly name: string;
  readonly won: number;
  readonly ready: boolean;
  readonly skipped: boolean;
}

/** What one player is sent. Places start with theirs, which is 0, and go clockwise. */
export interface View {
  readonly size: number;
  /** Whether this is who made the room. */
  readonly host: boolean;
  readonly people: readonly Person[];
  /** `who` starts with this player if they're in the hand. If they're out of chips, they're only watching. */
  readonly deal?: Dealt;
}

/** A first name that fits on a seat, or nothing. "You" is taken: it's what the app calls its reader. */
export function nameOf(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined;
  const name = [...text.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 12).join('').trim();
  return !name || /^you\b/i.test(name) ? undefined : name.replace(/^./u, (c) => c.toUpperCase());
}

export const seatOf = (room: Room, key: string): number | undefined => {
  const i = room.seats.findIndex((s) => s.key === key);
  return i < 0 ? undefined : i;
};

export const handIn = (d: Dealt): Hand => replay(d.start, d.actions);

/** Chips by place in the room. Whoever isn't in the hand has none. */
export function chipsIn(d: Dealt, places: number): number[] {
  const hand = handIn(d);
  const left = hand.over ? hand.finalStacks() : hand.stacks;
  const out = Array.from({ length: places }, () => 0);
  d.who.forEach((place, i) => { out[place] = left[i] as number; });
  return out;
}

/** Whether someone has everything. */
export function finished(d: Dealt): boolean {
  const hand = handIn(d);
  return hand.over && hand.finalStacks().filter(Boolean).length === 1;
}

/** Deals to everyone with chips. `dealer` is a place in the room, or the next one along that's still in. */
function deal(random: Random, id: number, count: number, dealer: number, chips: readonly number[]): Dealt {
  const every = chips.length > 2 ? CROWD_DOUBLING : undefined;
  const who = chips.flatMap((c, i) => (c > 0 ? [i] : []));
  const button = Math.max(0, who.findIndex((place) => place >= dealer));
  return { id, count, who, start: { stacks: who.map((i) => chips[i] as number), button, blind: blindAt(count, every), cards: draw(DECK, who.length * 2 + 5, random) }, actions: [] };
}

const begin = (room: Room, random: Random, dealer: number, id = 1): Room => settle({ ...room, ready: [], deal: deal(random, id, 1, dealer, room.seats.map(() => stakeFor(room.seats.length))) });

/** Plays for anyone who's being skipped, for as long as it's their turn, and counts the match if that was the end of it. Once for each change. */
function settle(room: Room): Room {
  const { deal: d } = room;
  if (!d) return room;
  const hand = handIn(d);
  const actions = [...d.actions];
  const auto = [...(d.auto ?? [])];
  while (!hand.over && room.seats[d.who[hand.toAct] as number]?.skipped) {
    const action = hand.toCall ? FOLD : CALL;
    hand.act(action);
    auto.push(actions.length);
    actions.push(action);
  }
  const next: Room = { ...room, deal: { ...d, actions, ...(auto.length ? { auto } : {}) } };
  if (!hand.over) return next;
  const left = chipsIn(next.deal as Dealt, room.seats.length);
  return left.filter(Boolean).length > 1 ? next : { ...next, won: room.won.map((w, i) => w + (left[i] ? 1 : 0)) };
}

export const open = (key: string, name: string, size: number): Room | undefined => (Number.isInteger(size) && size >= 2 && size <= MOST ? { size, seats: [{ key, name }], ready: [], won: [0] } : undefined);

/** Whether there's a place left. A game for two that has started has none. */
export const free = (room: Room): boolean => room.seats.length < room.size;

/** Sits down. The first hand is dealt when everyone's here; after that, a latecomer plays from the next match. */
export function join(room: Room, key: string, name: string, random: Random): Room | undefined {
  if (!free(room) || seatOf(room, key) !== undefined) return undefined;
  const taken = (n: string) => room.seats.some((s) => s.name === n);
  let own = name;
  for (let i = 2; taken(own); i++) own = `${name.slice(0, 10)} ${i}`;
  const next: Room = { ...room, seats: [...room.seats, { key, name: own }], won: [...room.won, 0] };
  // The last to arrive deals, and with two that means they act first: they're certainly here, while whoever sent the link may be in another app.
  return next.deal || free(next) ? next : begin(next, random, next.seats.length - 1);
}

/** Whoever made the room doesn't want to wait for the rest. */
export function start(room: Room, place: number, random: Random): Room | undefined {
  if (room.deal || place !== 0 || room.seats.length < 2) return undefined;
  return begin(room, random, room.seats.length - 1);
}

/** A choice, if it's this player's turn, on the hand and at the moment they were looking at, and the rules allow it. */
export function act(room: Room, place: number, id: number, at: number, action: Action): Room | undefined {
  const { deal: d } = room;
  if (!d || d.id !== id || d.actions.length !== at || !Number.isInteger(action)) return undefined;
  const hand = handIn(d);
  if (d.who[hand.toAct] !== place) return undefined;
  try {
    hand.act(action);
  } catch {
    return undefined;
  }
  return settle({ ...room, ready: [], deal: { ...d, actions: [...d.actions, action] } });
}

/** Whose tap the next hand is waiting for: everyone who'll be in it and isn't being skipped. */
export function awaited(room: Room): number[] {
  const { deal: d } = room;
  if (!d || !handIn(d).over) return [];
  const chips = chipsIn(d, room.seats.length);
  const again = finished(d);
  return room.seats.flatMap((s, i) => (!s.skipped && !room.ready.includes(i) && (again || chips[i]) ? [i] : []));
}

/** Deals the next hand, or the next match, once nobody's left to wait for. */
function carryOn(room: Room, random: Random): Room {
  const { deal: d } = room;
  if (!d || !room.ready.length || awaited(room).length) return room;
  const dealer = ((d.who[d.start.button] as number) + 1) % room.seats.length;
  if (finished(d)) return begin(room, random, dealer, d.id + 1);
  return settle({ ...room, ready: [], deal: deal(random, d.id + 1, d.count + 1, dealer, chipsIn(d, room.seats.length)) });
}

/** This player is done looking. */
export function ready(room: Room, place: number, id: number, random: Random): Room | undefined {
  if (room.deal?.id !== id || !awaited(room).includes(place)) return undefined;
  return carryOn({ ...room, ready: [...room.ready, place] }, random);
}

/** Stops waiting for someone. With only two there'd be nobody left to play. */
export function skip(room: Room, place: number, random: Random): Room | undefined {
  const { deal: d } = room;
  if (!d || room.seats.length < 3 || !room.seats[place] || room.seats[place].skipped) return undefined;
  const seats = room.seats.map((s, i): Seat => (i === place ? { ...s, skipped: true } : s));
  if (seats.every((s) => s.skipped)) return undefined;
  return handIn(d).over ? carryOn({ ...room, seats }, random) : settle({ ...room, seats });
}

/** They're here again. */
export function back(room: Room, place: number): Room | undefined {
  if (!room.seats[place]?.skipped) return undefined;
  return { ...room, seats: room.seats.map((s, i): Seat => (i === place ? { key: s.key, name: s.name } : s)) };
}

/** The cards as someone sees them: their own, and the rest only once they're face up. */
function cardsFor(d: Dealt, me: number): Card[] {
  const hand = handIn(d);
  const holes = d.who.flatMap((_, i) => (i === me || (hand.showdown && !hand.folded[i]) ? hand.hole(i) : [HIDDEN, HIDDEN]));
  // When everyone folds, the cards that never came stay in the deck.
  const out = hand.over && !hand.showdown ? replay(d.start, d.actions.slice(0, -1)).board : hand.board;
  return [...holes, ...Array.from({ length: 5 }, (_, i) => out[i] ?? HIDDEN)];
}

/** Everything this player may know, turned so that they come first. */
export function viewOf(room: Room, place: number): View {
  const { deal: d, seats } = room;
  const n = seats.length;
  const order = seats.map((_, i) => (place + i) % n);
  const people = order.map((i): Person => ({ name: (seats[i] as Seat).name, won: room.won[i] ?? 0, ready: room.ready.includes(i), skipped: Boolean((seats[i] as Seat).skipped) }));
  const base: View = { size: room.size, host: place === 0, people };
  if (!d) return base;
  // Everyone in the hand, starting from this player's chair and going round.
  const turned = order.flatMap((i) => (d.who.includes(i) ? [d.who.indexOf(i)] : []));
  const cards = cardsFor(d, d.who.indexOf(place));
  return {
    ...base,
    deal: {
      ...d,
      who: turned.map((i) => ((d.who[i] as number) - place + n) % n),
      start: { ...d.start, stacks: turned.map((i) => d.start.stacks[i] as number), button: turned.indexOf(d.start.button), cards: [...turned.flatMap((i) => cards.slice(i * 2, i * 2 + 2)), ...cards.slice(d.who.length * 2)] },
    },
  };
}

/** What a player's app says to the server. */
export type Ask =
  | { readonly t: 'make'; readonly key: string; readonly name: string; readonly size: number }
  | { readonly t: 'hello'; readonly key: string }
  | { readonly t: 'join'; readonly key: string; readonly name: string }
  | { readonly t: 'act'; readonly id: number; readonly at: number; readonly action: Action }
  | { readonly t: 'ready'; readonly id: number }
  | { readonly t: 'start' | 'end' | 'look' };

/** What it answers: the game, or why there isn't one for you. */
export type Answer =
  | { readonly t: 'room'; readonly view: View; /** Who's connected, in the same order as the people. */ readonly here: readonly boolean[] }
  | { readonly t: 'free'; /** Who's asking you to play, and how many are meant to. */ readonly host: string; readonly size: number; readonly started: boolean }
  | { readonly t: 'full' | 'gone' | 'ended' };

/** Closes the older of two tabs in the same seat. */
export const ELSEWHERE = 4001;
/** Said by the app, so that a page left open from before a change isn't sent what it can't read. */
export const SPEAKS = '2';
export const OUTDATED = 4002;
export const ROOM_ID = /^[a-z2-9]{10}$/;
export const KEY = /^[0-9a-f]{32}$/;
