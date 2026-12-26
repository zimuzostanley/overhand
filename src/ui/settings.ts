import type { PlayerId } from '../core/players.ts';
import { signal } from './dom.ts';
import { all, hear, put, tell } from './store.ts';
import type { Round } from './history.ts';

export type Theme = 'light' | 'dark' | 'auto';
export type Seats = '4' | '6';

export interface Session {
  readonly players: readonly PlayerId[];
  readonly button: number;
  readonly count: number;
  /** Chips you've paid for since sitting down at the big table. */
  readonly bought: number;
  /** Set for the arranged hands before the first match: which one. */
  readonly warmup?: number;
  /** Whether a finished match has been added to the score. */
  readonly counted?: true;
  /** The hand being played, kept so closing the app doesn't fold it. */
  readonly round: Round;
}

/** One-on-one with someone. */
export interface Match {
  readonly won: number;
  readonly lost: number;
  readonly session?: Session;
}

/** A game with a friend, as it stood when you last saw it. */
export interface Friendly {
  readonly room: string;
  /** The server hasn't confirmed it yet. */
  readonly making?: true;
  /** How many are meant to play. */
  readonly size: number;
  /** One line about it, for the home screen. */
  readonly line: string;
}

export interface Settings {
  readonly theme: Theme;
  readonly seats: Seats;
  /** Stop before a bad choice is played, and say why. */
  readonly coach: 'on' | 'off';
  /** How far into each lesson the reader is. */
  readonly lessons: Readonly<Record<string, number>>;
  /** Rules explained at the table so far. */
  readonly told: readonly string[];
  readonly matches: Readonly<Partial<Record<PlayerId, Match>>>;
  /** The big table. */
  readonly session: Session | undefined;
  readonly friend: Friendly | undefined;
  /** What your friends see on your seat. */
  readonly name: string | undefined;
  /** Says which seat is yours in a friend's game. */
  readonly key: string | undefined;
}

const DEFAULTS: Settings = { theme: 'auto', seats: '6', coach: 'on', lessons: {}, told: [], matches: {}, session: undefined, friend: undefined, name: undefined, key: undefined };

export const settings = signal<Settings>(DEFAULTS);

export async function loadSettings(): Promise<void> {
  const saved = (await all('settings')).find((s) => s.id === 'settings')?.value as Partial<Settings> | undefined;
  if (!saved || typeof saved !== 'object') return;
  const seats = saved.seats === '4' ? '4' : '6';
  // The first friend games were kept without these.
  const friend = saved.friend && { ...saved.friend, size: saved.friend.size ?? 2, line: saved.friend.line ?? 'Carry on' };
  settings.set({ ...DEFAULTS, ...saved, seats, friend });
}

export function change(patch: Partial<Settings>): void {
  const next = { ...settings.peek(), ...patch };
  settings.set(next);
  void put('settings', [{ id: 'settings', value: next }]);
  tell('settings', next);
}
hear('settings', (value) => settings.set(value as Settings));
