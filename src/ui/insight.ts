// The coach's working, shown: what each choice is worth, what they could have,
// and which cards help.
import { actionLabel, percent, worthText } from '../core/explain.ts';
import type { Action, Hand } from '../core/hand.ts';
import { verdict, type Judgement } from '../core/judge.ts';
import { deckGrid } from './cards.ts';
import { h, type Child } from './dom.ts';
import { playerAt, YOU, type Round } from './history.ts';

const bar = (share: number, cls = ''): HTMLElement => h('i', { class: `meter ${cls}`, style: `--share:${Math.max(0, Math.min(1, share)) * 100}%` });

/** Every choice with its average result. The one you took says so. */
export function worths(hand: Hand, j: Judgement, taken?: Action): HTMLElement {
  const best = verdict(j, 0).best;
  const list = [...j.options].sort((a, b) => b.worth - a.worth);
  return h(
    'section',
    { class: 'block' },
    h('h3', null, 'What each choice is worth, on average'),
    h('dl', { class: 'lines' }, list.map((o) => [
      h('dt', null, actionLabel(hand, o.action), o.action === taken ? h('span', { class: 'note' }, ' your choice') : null),
      h('dd', { class: o === best ? 'good' : o.action === taken && verdict(j, o.action).mistake ? 'bad' : '' }, worthText(o.worth)),
    ])),
  );
}

export function readBars(r: Round, j: Judgement, only?: number): Child {
  return j.reads.filter((x) => only === undefined || x.seat === only).map(({ seat, groups }) =>
    h(
      'section',
      { class: 'block' },
      h('h3', null, `What ${playerAt(r, seat).name} could have`),
      h('dl', { class: 'lines bars' }, groups.map((g) => [h('dt', null, g.name), h('dd', null, bar(g.share), h('span', null, percent(g.share)))])),
    ),
  );
}

export function helpCards(hand: Hand, j: Judgement): Child {
  if (!j.next) return null;
  const by = new Map(j.next.map((n) => [n.card, n.change]));
  const seen = [...hand.hole(YOU), ...hand.board];
  const mark = (c: number) => ((by.get(c) ?? 0) >= 0.12 ? 'helps' : (by.get(c) ?? 0) <= -0.12 ? 'hurts' : undefined);
  const count = (m: 'helps' | 'hurts') => j.next?.filter((n) => mark(n.card) === m).length ?? 0;
  const [helps, hurts] = [count('helps'), count('hurts')];
  if (!helps && !hurts) return null;
  const text = [helps ? `${helps} help you a lot` : '', hurts ? `${hurts} hurt` : ''].filter(Boolean).join(', ');
  return h('section', { class: 'block' }, h('h3', null, 'The next card'), h('p', { class: 'note' }, `Of the ${j.next.length} it could be, ${text}.`), deckGrid(seen, mark, text));
}
