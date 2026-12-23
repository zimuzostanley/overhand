/** Uniform in [0, 1). */
export type Random = () => number;

/** Repeatable randomness, so the same question always gets the same answer. */
export function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The browser's own randomness, for dealing. */
export const fair: Random = () => (crypto.getRandomValues(new Uint32Array(1))[0] as number) / 2 ** 32;

/** `count` different items, in random order. */
export function draw<T>(items: readonly T[], count: number, random: Random): T[] {
  const pool = [...items];
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j] as T, pool[i] as T];
  }
  return pool.slice(0, count);
}
