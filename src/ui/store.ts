// What stays on this device: hands you've played, and your place in everything.
import type { Played } from './history.ts';
import { signal } from './dom.ts';

/** True once something couldn't be saved. The app carries on in memory. */
export const unsaved = signal(false);

interface Tables {
  hands: Played;
  settings: { readonly id: string; readonly value: unknown };
}
type Table = keyof Tables;

let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('overcard', 1);
    req.onupgradeneeded = () => {
      for (const name of ['hands', 'settings'] satisfies Table[]) req.result.createObjectStore(name, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      // Let a newer version of the app in another tab upgrade the database.
      req.result.onversionchange = () => {
        req.result.close();
        opening = undefined;
      };
      // The browser can drop the connection by itself; the next call reopens it.
      req.result.onclose = () => {
        opening = undefined;
      };
      resolve(req.result);
    };
    req.onerror = () => {
      opening = undefined;
      reject(req.error ?? new Error('Storage is unavailable'));
    };
  });
  return opening;
}

export async function all<T extends Table>(table: T): Promise<Tables[T][]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(table).objectStore(table).getAll() as IDBRequest<Tables[T][]>;
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Couldn’t read storage'));
  });
}

/** Save, or say that it couldn't be saved. Never throws: nothing should stop because of it. */
export async function put<T extends Table>(table: T, items: readonly Tables[T][]): Promise<void> {
  try {
    await write(table, items);
  } catch (e) {
    console.error(e);
    unsaved.set(true);
  }
}

async function write<T extends Table>(table: T, items: readonly Tables[T][]): Promise<void> {
  if (!items.length) return;
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(table, 'readwrite');
    for (const item of items) tx.objectStore(table).put(item);
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Couldn’t save'));
  });
}

/** Other tabs with the app open, so that none of them saves over what another did. */
const tabs = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('overhand');
const ears = new Map<Table, (value: unknown) => void>();
tabs?.addEventListener('message', (e: MessageEvent<{ table: Table; value: unknown }>) => ears.get(e.data.table)?.(e.data.value));
export const tell = (table: Table, value: unknown): void => tabs?.postMessage({ table, value });
export const hear = (table: Table, then: (value: unknown) => void): void => void ears.set(table, then);
