import { describe, expect, it } from 'vitest';
import { batch, computed, effect, onCleanup, root, signal, untracked } from '../src/ui/dom.ts';

describe('signals', () => {
  it('re-runs only what read the change, and once per batch', () => {
    const a = signal(1);
    const b = signal(1);
    const seen: number[] = [];
    effect(() => void seen.push(a() + untracked(b)));
    b.set(5);
    batch(() => { a.set(2); a.set(3); });
    expect(seen).toEqual([2, 8]);
  });
  it('stays quiet when a computed value ends up the same', () => {
    const n = signal(1);
    let runs = 0;
    const odd = computed(() => n() % 2);
    effect(() => { odd(); runs++; });
    n.set(3);
    expect(runs).toBe(1);
    n.set(4);
    expect(runs).toBe(2);
  });
  it('cleans up inner effects before running again, and all of them at the end', () => {
    const n = signal(0);
    const log: string[] = [];
    const [, dispose] = root(() => effect(() => { const v = n(); effect(() => onCleanup(() => log.push(`gone ${v}`))); }));
    n.set(1);
    expect(log).toEqual(['gone 0']);
    dispose();
    expect(log).toEqual(['gone 0', 'gone 1']);
    n.set(2);
    expect(log).toHaveLength(2);
  });
});
