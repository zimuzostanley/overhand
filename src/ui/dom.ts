// Signals and DOM building: the whole UI framework. An effect re-runs when a
// signal it read changes; whatever it created is cleaned up first.
type Cleanup = () => void;

interface Runner {
  run(): void;
  readonly sources: Set<Set<Runner>>;
  cleanups: Cleanup[];
}

let active: Runner | undefined;
let owner: Cleanup[] | undefined;
let queue: Set<Runner> | undefined;

export interface Signal<T> {
  (): T;
  set(value: T): void;
  peek(): T;
}

export function signal<T>(initial: T): Signal<T> {
  let value = initial;
  const readers = new Set<Runner>();
  const read = () => {
    if (active) {
      readers.add(active);
      active.sources.add(readers);
    }
    return value;
  };
  return Object.assign(read, {
    peek: () => value,
    set: (next: T) => {
      if (Object.is(next, value)) return;
      value = next;
      batch(() => readers.forEach((r) => queue?.add(r)));
    },
  });
}

/** Several changes, one update. */
export function batch(change: () => void): void {
  if (queue) return change();
  queue = new Set();
  try {
    change();
    for (const r of queue) {
      queue.delete(r);
      r.run();
    }
  } finally {
    queue = undefined;
  }
}

const flush = (cleanups: Cleanup[]) => cleanups.splice(0).reverse().forEach((c) => c());

/** Runs now and whenever a signal it read changes. */
export function effect(body: () => void): Cleanup {
  let dead = false;
  const runner: Runner = {
    sources: new Set(),
    cleanups: [],
    run() {
      if (dead) return;
      stop();
      const [before, beforeOwner] = [active, owner];
      active = runner;
      owner = runner.cleanups;
      try {
        body();
      } finally {
        active = before;
        owner = beforeOwner;
      }
    },
  };
  const stop = () => {
    runner.sources.forEach((s) => s.delete(runner));
    runner.sources.clear();
    flush(runner.cleanups);
  };
  const dispose = () => {
    dead = true;
    stop();
  };
  owner?.push(dispose);
  runner.run();
  return dispose;
}

export function computed<T>(body: () => T): () => T {
  const s = signal<T>(undefined as T);
  effect(() => s.set(body()));
  return s;
}

export const onCleanup = (c: Cleanup): void => void owner?.push(c);

/** Run `body` without subscribing to what it reads. */
export function untracked<T>(body: () => T): T {
  const before = active;
  active = undefined;
  try {
    return body();
  } finally {
    active = before;
  }
}

/** Everything made inside `body` lives until the returned function is called. */
export function root<T>(body: () => T): [T, Cleanup] {
  const [before, beforeActive] = [owner, active];
  const cleanups: Cleanup[] = [];
  owner = cleanups;
  active = undefined;
  try {
    return [body(), () => flush(cleanups)];
  } finally {
    owner = before;
    active = beforeActive;
  }
}

export type Child = Node | string | number | false | null | undefined | readonly Child[] | (() => Child);
type Value = string | number | boolean | undefined;
type Props = { readonly [key: string]: Value | (() => Value) | ((e: never) => void) };

function setAttr(el: Element, name: string, v: Value): void {
  if (name === 'value' && el instanceof HTMLInputElement) el.value = String(v ?? '');
  else if (v === undefined || v === false) el.removeAttribute(name);
  else el.setAttribute(name, v === true ? '' : String(v));
}

function toNodes(child: Child): Node[] {
  if (child === null || child === undefined || child === false) return [];
  if (child instanceof Node) return [child];
  if (typeof child === 'function') return dynamic(child);
  if (typeof child === 'object') return child.flatMap(toNodes);
  return [document.createTextNode(String(child))];
}

/** A stretch of children that re-renders itself, held between two markers. */
function dynamic(body: () => Child): Node[] {
  const start = document.createComment('');
  const end = document.createComment('');
  const holder = document.createDocumentFragment();
  holder.append(start, end);
  effect(() => {
    const nodes = toNodes(body());
    while (start.nextSibling && start.nextSibling !== end) start.nextSibling.remove();
    end.before(...nodes);
  });
  return [...holder.childNodes];
}

/** Build an element. `onclick` and friends are listeners; other functions are live attributes. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, v] of Object.entries(props ?? {})) {
    if (typeof v !== 'function') setAttr(el, name, v);
    else if (name.startsWith('on')) el.addEventListener(name.slice(2), v as (e: Event) => void);
    else effect(() => setAttr(el, name, (v as () => Value)()));
  }
  el.append(...toNodes(children));
  return el;
}
