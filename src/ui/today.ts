import { LESSONS } from '../core/lessons.ts';
import { h, type Child } from './dom.ts';
import { hands, mistakesIn, YOU } from './history.ts';
import { handRow } from './hands.ts';
import { lessonNote, lessonStep, nextLesson } from './learn.ts';
import { change, settings, type Seats, type Session, type Theme } from './settings.ts';
import { cardRow } from './cards.ts';
import { parse } from '../core/cards.ts';
import { choice, iconLink, primary, row } from './widgets.ts';

const go = (hash: string) => () => {
  location.hash = hash;
};

const tableSize = () => h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Players at the table'), choice<Seats>('Players at the table', [['2', '2'], ['4', '4'], ['6', '6']], () => settings().seats, (seats) => change({ seats })));

/** How the session is going, buy-ins and all. */
function standing(s: Session): string {
  const have = s.round.start.stacks[YOU] as number;
  const net = have - s.bought;
  const hand = `Hand ${s.count}. You have ${have} chips, `;
  return hand + (net > 0 ? `${net} more than you bought.` : net < 0 ? `and you’ve bought ${s.bought}.` : 'the same as you bought.');
}

export function todayScreen(): Child {
  const lesson = nextLesson();
  const first = LESSONS[0];
  const fresh = !hands().length && first && !lessonStep(first.id);
  const back = hands().filter((p) => !p.looked && mistakesIn(p).length).slice(0, 3);
  const { session } = settings.peek();
  return h(
    'div',
    { class: 'page today' },
    h('div', { class: 'brand' }, 'Overcard', iconLink('settings', 'Settings', '#options')),
    h('div', { class: 'felt welcome', 'aria-hidden': 'true' }, cardRow(parse('As Kh Qd Jc Ts'))),
    fresh
      ? h('div', { class: 'group' }, h('h1', null, 'Learn poker by playing it'), h('p', null, 'Three short lessons cover the rules. Then you play against the computer, and after each hand you see which choices cost you and why.'), h('div', { class: 'actions' }, primary('Start with the cards', go('#lesson-order')), h('a', { class: 'quiet', href: '#table' }, 'I know the rules, deal me in')))
      : h('div', { class: 'group' }, h('h1', null, session ? 'Your seat is waiting' : 'Ready to play?'), session ? h('p', null, standing(session)) : null, tableSize(), h('div', null, primary(session ? 'Back to the table' : 'Take a seat', go('#table')))),
    fresh ? null : h('div', { class: 'today-rows' }, lesson ? row(`#lesson-${lesson.id}`, lesson.title, lessonStep(lesson.id) ? lessonNote(lesson) : 'Next lesson') : null, back.map(handRow)),
  );
}

export const optionsScreen = (): Child =>
  h('div', { class: 'page' }, h('div', { class: 'page-head settings-head' }, iconLink('back', 'Back', '#today'), h('h1', null, 'Settings')), h('div', { class: 'group narrow' }, tableSize(), h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), choice<Theme>('Colours', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], () => settings().theme, (theme) => change({ theme }))), h('p', { class: 'note' }, 'Your hands and lessons are kept in this browser, on this device. The chips aren’t worth anything.')));
