import type { PlayerId } from '../core/players.ts';
import { signal } from './dom.ts';
import { all, put } from './store.ts';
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
  /** The hand being played, kept so closing the app doesn't fold it. */
  readonly round: Round;
}

/** One-on-one with someone. */
export interface Match {
  readonly won: number;
  readonly lost: number;
  readonly session?: Session;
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
}

const DEFAULTS: Settings = { theme: 'auto', seats: '4', coach: 'on', lessons: {}, told: [], matches: {}, session: undefined };

export const settings = signal<Settings>(DEFAULTS);

export async function loadSettings(): Promise<void> {
  const saved = (await all('settings')).find((s) => s.id === 'settings')?.value as Partial<Settings> | undefined;
  if (!saved || typeof saved !== 'object') return;
  const seats = saved.seats === '6' ? '6' : '4';
  settings.set({ ...DEFAULTS, ...saved, seats });
}

export function change(patch: Partial<Settings>): void {
  const next = { ...settings.peek(), ...patch };
  settings.set(next);
  void put('settings', [{ id: 'settings', value: next }]);
}
