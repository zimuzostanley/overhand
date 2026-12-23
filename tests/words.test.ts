import { describe, expect, it } from 'vitest';
import { WORDS } from '../src/core/words.ts';

describe('poker words', () => {
  const all = WORDS.flatMap((w) => w.words);
  it('are short, and each has a meaning and a story', () => {
    expect(new Set(all.map((w) => w.id)).size).toBe(all.length);
    for (const w of all) {
      expect(w.means.split(' ').length, w.word).toBeLessThanOrEqual(26);
      expect(w.story.split(' ').length, w.word).toBeLessThanOrEqual(26);
    }
  });
});
