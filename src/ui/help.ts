// What you can ask for on your turn: a hint, a word explained, what the buttons
// do, and a count of the cards. All of it stays shut until it's tapped.
import { makers } from '../core/evaluate.ts';
import { actionLabel, against, amountsMean, because, choices, standing } from '../core/explain.ts';
import type { Card } from '../core/cards.ts';
import type { Hand } from '../core/hand.ts';
import type { Judgement } from '../core/judge.ts';
import { batch, h, signal, type Child } from './dom.ts';
import { playerAt, YOU, type Round } from './history.ts';
import { counting, odds } from './insight.ts';
import type { Note } from './notes.ts';
import { showAnswer, toggle } from './widgets.ts';

/** Each button beside what it does. */
export const explained = (now: Hand, rival: string | undefined, mean = choices): Child =>
  h('dl', { class: 'choices answer' }, mean(now, rival).map(([label, does, then]) => h('div', null, h('dt', null, label), h('dd', null, does, then ? h('span', null, then) : null))));

/** Whether the price is worth comparing with your chance. Before the flop it misleads, unless it's for everything. */
export const priced = (now: Hand): boolean => now.toCall > 0 && (now.board.length > 0 || now.toCall === now.stacks[YOU]);

interface Helpers {
  /** Forgets what was open, for the next turn. */
  close(): void;
  /** The cards that make your hand, while the hint is open. */
  made(now: Hand): readonly Card[] | undefined;
  /** Whether your chance is part of what's on screen anyway. */
  shown(now: Hand): boolean;
  chance(now: Hand, j: Judgement | undefined): Child;
  buttons(now: Hand, r: Round, j: Judgement | undefined): Child;
}

export function helpers({ sizing, note, guided = () => false }: { readonly sizing: () => boolean; readonly note: () => Note | undefined; /** An arranged hand is saying what to look at. */ readonly guided?: () => boolean }): Helpers {
  const asked = signal<'hint' | 'info' | 'buttons' | undefined>(undefined);
  const working = signal(false);
  const how = (): Child => [' ', h('button', { type: 'button', class: 'link', 'aria-expanded': String(working()), onclick: () => { working.set(!working.peek()); if (working.peek()) showAnswer(); } }, 'Count the cards')];
  const counted = (now: Hand): Child => (working() ? counting(now) : null);
  const shown = (now: Hand): boolean => priced(now) || (now.board.length > 0 && !guided());
  return {
    close: () => batch(() => { asked.set(undefined); working.set(false); }),
    made: (now) => (asked() === 'hint' && !now.over && now.toAct === YOU ? makers(now.hole(YOU), now.board) : undefined),
    shown,
    chance: (now, j) => (!j ? h('p', { class: 'note', role: 'status' }, 'Working out your chances…') : [now.toCall ? odds(j, against(j), how()) : h('p', null, standing(j), how()), counted(now)]),
    buttons(now, r, j) {
      const open = asked();
      const info = note();
      const rival = now.size === 2 ? playerAt(r, 1).name : undefined;
      const flip = (what: 'hint' | 'info' | 'buttons') => () => {
        asked.set(open === what ? undefined : what);
        if (open !== what) showAnswer();
      };
      return [
        h('div', { class: 'actions' }, toggle('hint', 'Hint', open === 'hint', flip('hint')), info ? toggle('info', info.name, open === 'info', flip('info')) : null, toggle('ask', 'What do the buttons do?', open === 'buttons', flip('buttons'))),
        open === 'hint' ? (j ? h('div', { class: 'caption answer' }, h('strong', { class: 'good' }, actionLabel(now, j.best)), h('p', null, because(now, j, rival)), shown(now) ? null : [h('p', null, how()), counted(now)]) : h('p', { class: 'note answer', role: 'status' }, 'Thinking…')) : null,
        open === 'info' && info ? h('p', { class: 'say-note answer' }, info.text, info.story ? h('span', null, info.story) : null) : null,
        open === 'buttons' ? explained(now, rival, sizing() ? amountsMean : choices) : null,
      ];
    },
  };
}
