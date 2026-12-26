import { cardRow } from './cards.ts';
import { parse } from '../core/cards.ts';
import { PLAYERS, type PlayerId } from '../core/players.ts';
import { batch, h, signal, type Child } from './dom.ts';
import { handAt, YOU } from './history.ts';
import { friendLine } from './friend.ts';
import { icon } from './icons.ts';
import { RIVALS } from './play.ts';
import { change, settings, type Match, type Seats, type Settings, type Theme } from './settings.ts';
import { against, choice, iconLink, primary, quiet, row } from './widgets.ts';

const go = (hash: string) => () => {
  location.hash = hash;
};

/** Straight to the match with Robin, for anyone who knows the rules. A match with no hand yet opens without the practice. */
const skip = (): Child =>
  quiet('forward', 'Skip the practice', () => {
    const { matches } = settings.peek();
    change({ matches: { ...matches, robin: { won: matches.robin?.won ?? 0, lost: matches.robin?.lost ?? 0 } } });
    location.hash = '#match-robin';
  });

/** Your chips in a match that isn't over, or nothing. */
function under(m: Match | undefined): number | undefined {
  if (!m?.session) return undefined;
  if (m.session.warmup !== undefined) return m.session.round.start.stacks[YOU];
  const hand = handAt(m.session.round);
  const chips = hand.over ? hand.finalStacks() : m.session.round.start.stacks;
  return chips.includes(0) ? undefined : chips[YOU];
}

function rival(id: PlayerId): Child {
  const m = settings().matches[id];
  const chips = under(m);
  const sub = chips !== undefined ? `You have ${chips} of ${m?.session?.round.start.stacks.reduce((a, b) => a + b)} chips` : m?.won ? `Beaten${m.won > 1 ? ` ${m.won} times` : ''}` : m?.lost ? 'Not beaten yet' : PLAYERS[id].about.replace(`${PLAYERS[id].name} `, '').replace(/^./, (c) => c.toUpperCase());
  return row(`#match-${id}`, PLAYERS[id].name, sub, m?.won ? h('span', { class: 'beaten', role: 'img', 'aria-label': 'Beaten' }, icon('check')) : undefined);
}

/** A game with someone you know. */
const withFriend = (): Child => row('#friend', 'Play a friend', () => friendLine(settings().friend));

export function todayScreen(): Child {
  const { matches, session, seats } = settings();
  const fresh = !Object.keys(matches).length && !session;
  const next = RIVALS.find((id) => !matches[id]?.won);
  const playing = next && under(matches[next]) !== undefined;
  const art = h('div', { class: 'felt welcome', 'aria-hidden': 'true' }, cardRow(parse('As Kh Qd Jc Ts')));
  const brand = h('div', { class: 'brand' }, h('span', { class: 'named' }, h('img', { src: './icon.svg', alt: '', width: 28, height: 28 }), 'Overhand'), iconLink('settings', 'Settings', '#options'));
  if (fresh) {
    return h(
      'div',
      { class: 'page today' },
      brand,
      art,
      h('div', { class: 'group' }, h('h1', null, 'Learn poker by playing it'), h('p', null, 'You don’t need to know anything. You’ll play against Robin, who’s part of the app, and learn each rule when you need it.'), h('p', { class: 'note' }, 'It starts with three practice rounds, explained step by step. Then you play a real match.'), h('div', { class: 'actions' }, primary('Deal me in', go('#match-robin')), skip())),
      h('div', { class: 'with-friend' }, withFriend()),
    );
  }
  return h(
    'div',
    { class: 'page today' },
    brand,
    art,
    h('div', { class: 'with-friend' }, withFriend()),
    next
      ? h('div', { class: 'group' }, h('h1', null, playing ? `You and ${PLAYERS[next].name}` : `Next: ${PLAYERS[next].name}`), h('p', null, PLAYERS[next].about), h('div', { class: 'actions' }, primary(playing ? 'Carry on' : `Play ${PLAYERS[next].name}`, go(`#match-${next}`)), matches[next]?.session?.warmup === undefined ? null : skip()))
      : h('div', { class: 'group' }, h('h1', null, 'You’ve beaten everyone'), h('p', null, 'One-on-one, at least. A home game has more people in it, and that changes which cards are worth playing.'), h('div', null, primary('Go to the big table', go('#table')))),
    h('div', { class: 'today-rows' }, h('h2', { class: 'part' }, 'One-on-one'), RIVALS.map(rival), h('h2', { class: 'part' }, 'The big table'), row('#table', 'Everyone at once', session && session.players.length + 1 === Number(seats) ? `Hand ${session.count}. You have ${session.round.start.stacks[YOU]} chips` : `${seats} players, like a home game`)),
  );
}

const field = <T extends string>(label: string, options: readonly (readonly [T, string])[], value: () => T, set: (v: T) => Partial<Settings>): Child =>
  h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), choice<T>(label, options, value, (v) => change(set(v))));

/** Back to the very first hand. Asked twice, since it can't be undone. */
function startOver(): Child {
  const sure = signal(false);
  const wipe = () => {
    batch(() => change({ matches: {}, session: undefined, told: [], lessons: {} }));
    location.hash = '#today';
  };
  return h('div', { class: 'group start-over', 'aria-live': 'polite' }, () =>
    sure()
      ? [h('p', null, 'This clears your matches, your chips and how far you’ve got in the lessons. You’ll begin again with the first practice round. Hands you’ve played stay under Hands.'), h('div', { class: 'actions' }, against('Start over', wipe), quiet('back', 'Keep playing', () => sure.set(false)))]
      : quiet('retry', 'Start over from the beginning', () => sure.set(true)));
}

export const optionsScreen = (): Child =>
  h(
    'div',
    { class: 'page' },
    h('div', { class: 'page-head settings-head' }, iconLink('back', 'Back', '#today'), h('h1', null, 'Settings')),
    h(
      'div',
      { class: 'group narrow' },
      field('Stop me before a mistake', [['on', 'Yes'], ['off', 'No']], () => settings().coach, (coach) => ({ coach })),
      field<Seats>('Players at the big table', [['4', '4'], ['6', '6']], () => settings().seats, (seats) => ({ seats })),
      field<Theme>('Colours', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], () => settings().theme, (theme) => ({ theme })),
      h('p', { class: 'note' }, 'Your matches and hands are kept in this browser, on this device. The chips aren’t worth anything.'),
      startOver(),
    ),
  );
