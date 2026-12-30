// What you can ask for on your turn: what to do and why, or what things
// mean. Both stay shut until they're tapped.
import { askButton, fromTable } from './ask/entry.ts';
import { makers } from '../core/evaluate.ts';
import { actionLabel, amountsMean, choices, type Meaning } from '../core/explain.ts';
import type { Card } from '../core/cards.ts';
import type { Hand } from '../core/hand.ts';
import type { Judgement } from '../core/judge.ts';
import { batch, h, signal, type Child } from './dom.ts';
import { playerAt, YOU, type Round } from './history.ts';
import { counting, reasoning } from './insight.ts';
import type { Note } from './notes.ts';
import { showAnswer, toggle } from './widgets.ts';

/** Each button beside what comes of it. */
export const explained = (now: Hand, rival: string | undefined, mean: (now: Hand, rival?: string) => readonly Meaning[] = choices): Child =>
  h('dl', { class: 'choices answer' }, mean(now, rival).map(([label, does]) => h('div', null, h('dt', null, label), h('dd', null, does))));

/** Who it's about, for the reasons: the only one left against you, if there's only one. */
export function facing(r: Round, now: Hand) {
  const left = now.folded.flatMap((out, seat) => (out || seat === YOU ? [] : [seat]));
  return { rival: left.length === 1 ? playerAt(r, left[0] as number).name : undefined, guess: r.players[0] === 'friend' };
}

interface Helpers {
  /** Forgets what was open, for the next turn. */
  close(): void;
  /** The cards that make your hand, while the hint is open. */
  made(now: Hand): readonly Card[] | undefined;
  buttons(now: Hand, r: Round, j: Judgement | undefined): Child;
}

export function helpers({ sizing, note }: { readonly sizing: () => boolean; readonly note: () => Note | undefined }): Helpers {
  const asked = signal<'hint' | 'help' | undefined>(undefined);
  const working = signal(false);
  /** The hint was opened before the coach had an answer. */
  let early = false;
  const how = (): Child => h('p', null, h('button', { type: 'button', class: 'link', 'aria-expanded': String(working()), onclick: () => { working.set(!working.peek()); if (working.peek()) showAnswer(); } }, 'Count the cards'));
  return {
    close: () => batch(() => { early = false; asked.set(undefined); working.set(false); }),
    made: (now) => (asked() === 'hint' && !now.over && now.toAct === YOU ? makers(now.hole(YOU), now.board) : undefined),
    buttons(now, r, j) {
      const open = asked();
      const rival = now.size === 2 ? playerAt(r, 1).name : undefined;
      const flip = (what: 'hint' | 'help') => () => {
        asked.set(open === what ? undefined : what);
        if (open !== what) showAnswer();
      };
      const hint = (): Child => {
        if (!j) {
          early = true;
          return h('p', { class: 'note answer', role: 'status' }, 'Thinking…');
        }
        // The answer is longer than the wait for it was, so it may need bringing into view.
        if (early) showAnswer();
        early = false;
        const answer = h('p', { class: 'best' }, h('span', null, 'Best move'), h('strong', { class: 'good' }, actionLabel(now, j.best)));
        return [h('div', { class: 'hint answer' }, reasoning(now, j, facing(r, now), answer), how()), working() ? counting(now) : null];
      };
      const help = (): Child => [explained(now, rival, sizing() ? amountsMean : choices), note() ? h('p', { class: 'say-note' }, note()?.text) : null];
      return [
        h('div', { class: 'actions' }, toggle('hint', 'Hint', open === 'hint', flip('hint')), toggle('ask', 'Help', open === 'help', flip('help')), askButton(() => fromTable(r))),
        open === 'hint' ? hint() : open === 'help' ? help() : null,
      ];
    },
  };
}
