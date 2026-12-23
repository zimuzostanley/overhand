import type { PlayerId } from '../core/players.ts';
import { signal } from './dom.ts';
import { all, put } from './store.ts';
import type { Round } from './history.ts';

export type Theme = 'light' | 'dark' | 'auto';
export type Seats = '2' | '4' | '6';

export interface Session {
  readonly players: readonly PlayerId[];
  readonly stacks: readonly number[];
  readonly button: number;
  readonly count: number;
  /** Chips you've paid for since sitting down. */
  readonly bought: number;
  /** The hand being played, kept so closing the app doesn't fold it. */
  readonly round: Round;
}

export interface Settings {
  readonly theme: Theme;
  readonly seats: Seats;
  /** How far into each lesson the reader is. */
  readonly lessons: Readonly<Record<string, number>>;
  readonly session: Session | undefined;
}

const DEFAULTS: Settings = { theme: 'auto', seats: '4', lessons: {}, session: undefined };

export const settings = signal<Settings>(DEFAULTS);

export async function loadSettings(): Promise<void> {
  const saved = (await all('settings')).find((s) => s.id === 'settings')?.value;
  if (saved && typeof saved === 'object') settings.set({ ...DEFAULTS, ...(saved as Partial<Settings>) });
}

export function change(patch: Partial<Settings>): void {
  const next = { ...settings.peek(), ...patch };
  settings.set(next);
  void put('settings', [{ id: 'settings', value: next }]);
}
