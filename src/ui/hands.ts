// Hands you've played, and going back over one.
import { actionDone, actionLabel, because, doing, HABITS } from '../core/explain.ts';
import type { Action } from '../core/hand.ts';
import { verdict, type Judgement } from '../core/judge.ts';
import { stayAwake } from './awake.ts';
import { cardRow } from './cards.ts';
import { computed, h, onCleanup, signal, untracked, type Child } from './dom.ts';
import { felt } from './felt.ts';
import { cardsOf, handAt, hands, keep, known, mistakesIn, playerAt, titleOf, worthListing, YOU, type Played } from './history.ts';
import { reasoning } from './insight.ts';
import { facing, weighable } from './help.ts';
import { LESSONS } from '../core/lessons.ts';
import { details, holding, outcome, priceLine } from './table.ts';
import { iconButton, iconLink, primary, quiet, row, showAnswer } from './widgets.ts';

const mistakesText = (n: number): string => (n === 0 ? 'Played well' : n === 1 ? '1 mistake to go through' : `${n} mistakes to go through`);

export function handRow(p: Played): HTMLElement {
  const n = mistakesIn(p).length;
  const sub = n && !p.looked ? h('span', { class: 'todo' }, mistakesText(n)) : n ? 'Gone through' : mistakesText(0);
  return row(`#hand-${p.id}`, titleOf(p), sub, h('span', { class: 'row-cards', 'aria-label': cardsOf(p) }, cardRow(handAt(p, 0).hole(YOU))));
}

export function handsScreen(): Child {
  const shown = signal(40);
  return h('div', { class: 'page' }, h('div', { class: 'page-head' }, h('h1', null, 'Hands')), () => {
    const list = hands().filter(worthListing);
    const count = hands().length;
    if (!count) return h('div', { class: 'stack' }, h('p', null, 'Every hand you play is kept here, with the choices that cost you.'), h('p', null, h('a', { href: '#today' }, 'Play a hand')));
    return [
      h('p', { class: 'page-status' }, `${count} ${count === 1 ? 'hand' : 'hands'} played.${list.length < count ? ' Hands with nothing to look back at aren’t listed.' : ''}`),
      list.slice(0, shown()).map(handRow),
      list.length > shown() ? h('div', { class: 'actions' }, quiet('retry', 'Show older hands', () => shown.set(shown.peek() + 40))) : null,
    ];
  });
}

export function reviewScreen(id: string): Child {
  const p = untracked(hands).find((x) => x.id === id);
  if (!p) return h('div', { class: 'page stack' }, h('h1', null, 'That hand isn’t here'), h('p', null, h('a', { href: '#hands' }, 'See your hands')));
  const mistakes = mistakesIn(p);
  const yours = Object.keys(p.judged).map(Number);
  const end = p.actions.length;
  const at = signal(mistakes[0]?.at ?? yours[0] ?? 0);
  /** Mistakes whose answer is on screen. */
  const solved = signal<ReadonlySet<number>>(new Set(p.looked ? mistakes.map((m) => m.at) : []));
  const nudge = signal<string | undefined>(undefined);
  const reveal = signal(false);
  const which = computed(() => mistakes.findIndex((m) => m.at === at()));
  const hidden = computed(() => which() >= 0 && !solved().has(at()));

  const to = (i: number) => {
    nudge.set(undefined);
    at.set(Math.max(0, Math.min(end, i)));
  };
  const solve = () => {
    const all = new Set([...solved.peek(), at.peek()]);
    solved.set(all);
    showAnswer();
    if (!p.looked && mistakes.every((m) => all.has(m.at))) keep({ ...p, looked: true });
  };
  const upcoming = () => mistakes.find((m) => m.at > at());
  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowLeft') to(at.peek() - 1);
    else if (e.key === 'ArrowRight') to(at.peek() + 1);
  };
  addEventListener('keydown', onKey);
  onCleanup(() => removeEventListener('keydown', onKey));
  stayAwake();

  const panel = (): Child => {
    const i = at();
    const hand = handAt(p, i);
    if (i === end) return h('div', { class: 'stack' }, h('h2', null, outcome(p)), h('p', { class: 'muted' }, details(p).join(' ')), h('p', null, mistakes.length ? 'That’s the hand. The result doesn’t change what the choices were worth.' : 'That’s the hand, and you played it well.'));
    const action = p.actions[i] as Action;
    const name = hand.toAct === YOU ? undefined : playerAt(p, hand.toAct).name;
    const done = actionDone(hand, action, name);
    const j: Judgement | undefined = p.judged[i];
    if (!j) return h('div', { class: 'stack' }, h('h2', null, done), name ? h('p', { class: 'muted' }, playerAt(p, hand.toAct).about) : null);
    if (hidden()) {
      const pick = (a: Action) => {
        if (verdict(j, a).mistake) nudge.set(a === action ? 'That’s what you did. What else could you do?' : `${actionLabel(hand, a)} isn’t it either. Think about the price, and what they could have.`);
        else solve();
      };
      return h('div', { class: 'stack' }, h('h2', null, `${done}. What’s better?`), h('p', { class: 'muted' }, `You have ${holding(hand)}. ${priceLine(hand)}`), h('div', { class: 'acts wrap' }, j.options.map((o) => h('button', { type: 'button', class: 'act', onclick: () => pick(o.action) }, actionLabel(hand, o.action)))), h('p', { 'aria-live': 'polite' }, nudge), h('div', { class: 'actions' }, quiet('show', 'Show me', solve)));
    }
    const v = verdict(j, action);
    const m = mistakes[which()];
    const other = !v.mistake && v.best.action !== action ? `${doing(hand, v.best.action)} was ${v.cost > 1 ? 'better' : 'just as good'}. ` : '';
    const why = `${other}${because(hand, j, p.players.length === 1 ? playerAt(p, 1).name : undefined, v.mistake ? action : undefined)}`;
    const lesson = m && LESSONS.find((l) => l.id === HABITS[m.habit]);
    return h(
      'div',
      { class: 'stack', 'aria-live': 'polite' },
      h('div', { class: 'caption answer' }, h('strong', { class: 'good' }, actionLabel(hand, v.mistake ? v.best.action : action)), h('span', null, v.mistake ? `instead of ${actionLabel(hand, action).toLowerCase()}` : v.best.action === action ? 'the best choice' : v.cost > 1 ? 'not the best' : 'as good as any')),
      h('p', { class: 'muted' }, `You had ${holding(hand)}.`),
      weighable(hand, j) ? [reasoning(hand, j, { ...facing(p), taken: action }), other ? h('p', null, other.trim()) : null] : h('p', null, why),
      lesson ? h('p', { class: 'note' }, 'Lesson: ', h('a', { href: `#lesson-${lesson.id}` }, lesson.title)) : null,
    );
  };

  return h(
    'div',
    { class: 'study' },
    h('div', { class: 'study-head' }, h('div', { class: 'bar-top' }, iconLink('back', 'All hands', '#hands'), h('h1', null, titleOf(p)), h('span', { class: 'count' }, () => (which() >= 0 ? `Mistake ${which() + 1} of ${mistakes.length}` : '')))),
    h(
      'div',
      { class: 'study-board' },
      () => felt({ round: { ...p, actions: p.actions.slice(0, at()) }, reveal: reveal() }),
      h('div', { class: 'place' }, iconButton('back', 'One step back', () => to(at.peek() - 1)), h('div', { class: 'place-mid progress' }, h('i', { style: () => `--done:${(at() / end) * 100}%` })), iconButton('forward', 'One step on', () => to(at.peek() + 1))),
    ),
    h('div', { class: 'study-side' }, panel, () => (hidden() || !known(handAt(p), 1) ? null : h('div', { class: 'actions' }, quiet('hands', reveal() ? 'Hide their cards' : 'Show their cards', () => reveal.set(!reveal.peek()))))),
    h('div', { class: 'study-bar' }, () => (hidden() ? null : upcoming() ? primary('Next mistake', () => to(upcoming()?.at ?? end)) : primary('Play on', () => { location.hash = p.players[0] === 'friend' ? '#friend' : p.players.length === 1 ? `#match-${p.players[0]}` : '#table'; }))),
  );
}
