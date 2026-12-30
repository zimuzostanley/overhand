import '@fontsource-variable/hanken-grotesk/wght.css';
import './app.css';
import { takeLink } from './ask/computer.ts';
import { effect, h, root, signal, type Child } from './dom.ts';
import { PLAYERS, type PlayerId } from '../core/players.ts';
import { friendScreen } from './friend.ts';
import { handsScreen, reviewScreen } from './hands.ts';
import { loadHands } from './history.ts';
import { icon, type IconName } from './icons.ts';
import { learnScreen, lessonScreen, wordsScreen } from './learn.ts';
import { playScreen } from './play.ts';
import { loadSettings, settings } from './settings.ts';
import { unsaved } from './store.ts';
import { optionsScreen, todayScreen } from './today.ts';

interface Route {
  readonly tab: string;
  /** Hides the tabs on a phone: there's a table to look at and a way back. */
  readonly focus?: boolean;
  readonly title: string;
  readonly screen: () => Child;
}

/** Plain names, so a link works wherever the app is hosted: #table, #lesson-price. */
function route(hash: string): Route {
  const [, name = '', id = ''] = /^#?([a-z]*)-?(.*)$/.exec(hash) ?? [];
  switch (name) {
    case 'table':
      return { tab: 'today', focus: true, title: 'Table', screen: () => playScreen() };
    case 'match':
      return Object.hasOwn(PLAYERS, id) ? { tab: 'today', focus: true, title: PLAYERS[id as PlayerId].name, screen: () => playScreen(id as PlayerId) } : route('#today');
    case 'friend':
      return { tab: 'today', focus: true, title: 'Play with friends', screen: () => friendScreen(id) };
    case 'hands':
      return { tab: 'hands', title: 'Hands', screen: handsScreen };
    case 'hand':
      return { tab: 'hands', focus: true, title: 'Look back', screen: () => reviewScreen(id) };
    case 'learn':
      return { tab: 'learn', title: 'Learn', screen: learnScreen };
    case 'words':
      return { tab: 'learn', title: 'Poker words', screen: wordsScreen };
    case 'lesson':
      return { tab: 'learn', focus: true, title: 'Lesson', screen: () => lessonScreen(id) };
    case 'options':
      return { tab: 'options', title: 'Settings', screen: optionsScreen };
    default:
      return { tab: 'today', title: 'Today', screen: todayScreen };
  }
}

function start(app: HTMLElement): void {
  const now = signal(location.hash);
  addEventListener('hashchange', () => now.set(location.hash));
  const tab = (key: string, name: IconName, label: string, cls = '') => h('a', { href: `#${key}`, class: cls, 'aria-current': () => (route(now()).tab === key ? 'page' : undefined) }, icon(name), label);
  const main = h('main', { tabindex: -1 });
  app.replaceChildren(
    h('nav', { class: 'tabs', 'aria-label': 'Main' }, tab('today', 'today', 'Today'), tab('hands', 'hands', 'Hands'), tab('learn', 'learn', 'Learn'), tab('options', 'settings', 'Settings', 'settings-tab')),
    h('div', { class: 'screen' }, () => (unsaved() ? h('p', { class: 'problem unsaved', role: 'alert' }, 'This browser isn’t saving. Your hands will be gone when you close it.') : null), main),
  );
  let leave: (() => void) | undefined;
  let first = true;
  effect(() => {
    const r = route(now());
    leave?.();
    const [node, dispose] = root(() => h('div', { style: 'display:contents' }, r.screen));
    leave = dispose;
    app.toggleAttribute('data-focus', r.focus ?? false);
    document.title = r.title === 'Today' ? 'Overhand' : `${r.title}, Overhand`;
    main.replaceChildren(node);
    main.scrollTop = 0;
    if (!first) main.focus({ preventScroll: true });
    first = false;
  });
}

const dark = matchMedia('(prefers-color-scheme: dark)');
const systemDark = signal(dark.matches);
dark.addEventListener('change', () => systemDark.set(dark.matches));
effect(() => {
  const { theme } = settings();
  const isDark = theme === 'dark' || (theme === 'auto' && systemDark());
  document.documentElement.dataset['theme'] = isDark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark ? '#0f1316' : '#ffffff');
});

takeLink();
const app = document.getElementById('app');
if (!app) throw new Error('No #app');
try {
  await Promise.all([loadSettings(), loadHands()]);
} catch (e) {
  console.error(e);
  unsaved.set(true);
}
start(app);
