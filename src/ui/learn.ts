// The lessons: something to look at, a few words, and now and then a question.
import { chartCell, DECK, parse, rankName, RANKS, without, type Card } from '../core/cards.ts';
import { makeDrill, type Drill, type DrillKind } from '../core/drills.ts';
import { KINDS, kindOf, score } from '../core/evaluate.ts';
import { percent } from '../core/explain.ts';
import { BUY_IN } from '../core/hand.ts';
import { LESSONS, type Lesson, type Script, type Show, type Step } from '../core/lessons.ts';
import { PLAYERS } from '../core/players.ts';
import { fair } from '../core/random.ts';
import { groupsOf, readTable } from '../core/reads.ts';
import { STARTING } from '../core/strength.ts';
import { WORDS } from '../core/words.ts';
import { stayAwake } from './awake.ts';
import { cardRow, deckGrid } from './cards.ts';
import { batch, computed, h, onCleanup, signal, untracked, type Child, type Signal } from './dom.ts';
import { felt } from './felt.ts';
import { handAt, type Round } from './history.ts';
import { orderList } from './order.ts';
import { change, settings } from './settings.ts';
import { choice, iconButton, iconLink, primary, quiet, row, showAnswer } from './widgets.ts';

export const lessonStep = (id: string): number => settings().lessons[id] ?? 0;
export const finished = (l: Lesson): boolean => lessonStep(l.id) >= l.steps.length - 1;
export const nextLesson = (): Lesson | undefined => LESSONS.find((l) => !finished(l));
export const lessonNote = (l: Lesson): string => (finished(l) ? 'Done' : lessonStep(l.id) ? `Step ${lessonStep(l.id) + 1} of ${l.steps.length}` : l.about);

export function learnScreen(): Child {
  const parts = [...new Set(LESSONS.map((l) => l.part))];
  return h('div', { class: 'page' }, h('div', { class: 'page-head' }, h('h1', null, 'Learn')), h('div', { class: 'columns' }, parts.map((part) => h('section', null, h('h2', { class: 'part' }, part), LESSONS.filter((l) => l.part === part).map((l) => row(`#lesson-${l.id}`, l.title, () => lessonNote(l))), part === 'Where it comes from' ? row('#words', 'Poker words', 'What they mean, and why they’re called that') : null))));
}

/** Every word, what it means and its story. */
export const wordsScreen = (): Child =>
  h(
    'div',
    { class: 'page' },
    h('div', { class: 'page-head settings-head words-head' }, iconLink('back', 'Learn', '#learn'), h('h1', null, 'Poker words')),
    h('div', { class: 'columns' }, WORDS.map(({ part, words }) => h('section', null, h('h2', { class: 'part' }, part), h('dl', { class: 'words' }, words.map((w) => h('div', null, h('dt', null, w.word), h('dd', null, w.means), h('dd', { class: 'muted' }, w.story))))))),
  );

const roundOf = (s: Script, at: number): Round => ({ id: 'lesson', players: s.players, start: { stacks: s.stacks ?? [BUY_IN, ...s.players.map(() => BUY_IN)], button: s.button, cards: parse(s.cards) }, actions: s.actions.slice(0, at) });

/** Deal thousands of hands and see what turns up. */
function dealing(): Child {
  const counts = signal<readonly number[]>(KINDS.map(() => 0));
  const total = computed(() => counts().reduce((a, b) => a + b, 0));
  const go = () => {
    const next = [...counts.peek()];
    const deck = [...DECK];
    for (let n = 0; n < 5000; n++) {
      for (let i = 0; i < 5; i++) {
        const j = i + Math.floor(Math.random() * (52 - i));
        [deck[i], deck[j]] = [deck[j] as Card, deck[i] as Card];
      }
      const k = kindOf(score(deck.slice(0, 5)));
      next[k] = (next[k] as number) + 1;
    }
    counts.set(next);
  };
  return h(
    'div',
    { class: 'pad' },
    h('dl', { class: 'lines bars counts' }, KINDS.map((k, i) => [h('dt', null, k), h('dd', null, h('i', { class: 'meter', style: () => `--share:${total() ? ((counts()[i] as number) / total()) * 100 : 0}%` }), h('span', null, () => (counts()[i] as number).toLocaleString()))]).reverse()),
    h('div', { class: 'pad-foot' }, h('button', { type: 'button', class: 'act', onclick: go }, 'Deal 5,000 hands'), h('span', { class: 'note' }, () => (total() ? `${total().toLocaleString()} dealt` : ''))),
  );
}

function chart(): Child {
  const others = signal<'1' | '2' | '3' | '4' | '5'>('1');
  const picked = signal(0);
  const chance = (cell: number) => STARTING[cell]?.[Number(others()) - 1] ?? 0;
  const name = (cell: number): string => {
    const [r, c] = [12 - Math.floor(cell / 13), 12 - (cell % 13)];
    if (r === c) return `Pair of ${r === 4 ? 'sixes' : `${rankName(r)}s`}`;
    const two = `${rankName(Math.max(r, c))}-${rankName(Math.min(r, c))}`;
    return `${two.charAt(0).toUpperCase()}${two.slice(1)}, ${r > c ? 'same suit' : 'different suits'}`;
  };
  const cells = STARTING.map((_, cell) => {
    const [r, c] = [12 - Math.floor(cell / 13), 12 - (cell % 13)];
    const text = (RANKS[Math.max(r, c)] ?? '') + (RANKS[Math.min(r, c)] ?? '');
    // How far between the worst and the best start.
    const shade = () => {
      const [lo, hi] = [chance(chartCell(20, 1)), chance(0)];
      return Math.round(Math.max(0, Math.min(1, (chance(cell) - lo) / (hi - lo))) ** 0.8 * 100);
    };
    return h('button', { type: 'button', 'aria-label': name(cell), 'aria-pressed': () => String(picked() === cell), class: () => (shade() > 52 ? 'deep' : undefined), style: () => `--shade:${shade()}%`, onclick: () => picked.set(cell) }, text);
  });
  return h('div', { class: 'pad' }, h('div', { class: 'chart' }, cells), h('p', { class: 'chart-say', 'aria-live': 'polite' }, h('b', null, () => name(picked())), () => ` wins ${percent(chance(picked()))} against ${others()} random ${others() === '1' ? 'hand' : 'hands'}`), choice('Opponents', [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], others, (v) => others.set(v)));
}

/** 200 even bets at 60%, one chip each. */
function run(): Child {
  const walk = () => {
    let at = 0;
    return [0, ...Array.from({ length: 200 }, () => (at += Math.random() < 0.6 ? 1 : -1))];
  };
  const line = signal(walk());
  const y = (v: number) => 72 - v;
  return h('div', { class: 'pad' }, () => {
    const points = line();
    const low = Math.min(...points);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 200 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'walk');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Finished ${points.at(-1)} chips up; lowest point ${low}`);
    svg.innerHTML = `<path class="even" d="M0 ${y(0)}H200" vector-effect="non-scaling-stroke"/><path class="line" d="M${points.map((v, i) => `${i} ${y(v)}`).join('L')}" vector-effect="non-scaling-stroke"/>`;
    const end = points.at(-1) as number;
    const longest = points.reduce<[number, number, number]>(([best, peak, since], v, i) => (v > peak ? [Math.max(best, i - since), v, i] : [Math.max(best, i - since), peak, since]), [0, 0, 0])[0];
    return [svg, h('p', { class: 'chart-say' }, h('b', null, end >= 0 ? `${end} up after 200` : `${-end} down after 200`), ` The longest wait for a new high was ${longest} bets.`)];
  }, h('div', { class: 'pad-foot' }, h('button', { type: 'button', class: 'act', onclick: () => line.set(walk()) }, 'Run it again')));
}

const label = (text: string | undefined): Child => (text ? h('span', { class: 'rows-label' }, text) : null);

function look(show: Show): Child {
  if ('rows' in show) {
    const rows = show.rows.map((r) => h('div', null, label(r.label), cardRow(parse(r.cards), r.lit === undefined ? undefined : parse(r.lit))));
    return h('div', { class: 'felt rows' }, show.side ? h('div', { class: 'pair' }, rows) : rows);
  }
  if ('whole' in show) {
    const only = show.whole === true ? DECK : parse(show.whole);
    return h('div', { class: 'felt rows' }, deckGrid(without(only), () => undefined, `${only.length} cards`));
  }
  if ('split' in show) return h('div', { class: 'felt rows' }, h('div', { class: 'split' }, show.split.map(([text, chips], i) => h('div', { class: i === show.mark ? 'mark' : undefined, style: `flex-grow:${chips}` }, h('b', null, String(chips)), h('span', null, text)))));
  if ('dots' in show) {
    const { of, hit, label: text } = show.dots;
    return h('div', { class: 'felt rows' }, h('div', { class: 'dots', 'aria-hidden': 'true', style: `--across:${of > 10 ? 10 : of}` }, Array.from({ length: of }, (_, i) => h('i', { class: i < hit ? 'hit' : undefined }))), h('p', { class: 'rows-label' }, text));
  }
  if ('facts' in show) return h('div', { class: 'felt rows facts' }, show.facts.map(([k, v]) => h('div', null, h('span', null, k), h('b', null, v))));
  if ('order' in show) return h('div', { class: 'pad' }, orderList());
  if ('dealing' in show) return dealing();
  if ('chart' in show) return chart();
  if ('run' in show) return run();
  if ('deck' in show) {
    const { yours, middle, good } = show.deck;
    const outs = parse(good);
    const seen = [...parse(yours), ...parse(middle)];
    return h('div', { class: 'felt rows' }, h('div', { class: 'pair' }, h('div', null, label('Yours'), cardRow(parse(yours))), h('div', null, label('In the middle'), cardRow(parse(middle)))), deckGrid(seen, (c) => (outs.includes(c) ? 'helps' : undefined), outs.length ? `${outs.length} cards help` : `${without(seen).length} cards you can’t see`));
  }
  if ('table' in show) return felt({ round: roundOf(show.table, show.at), point: show.point });
  return null;
}

/** For a lesson about reading someone: the list so far, under the words. */
function readSoFar(show: Show | undefined): Child {
  if (!show || !('table' in show) || show.read === undefined) return null;
  const r = roundOf(show.table, show.at);
  const read = readTable(r.start, r.actions, r.start.stacks.map((_, i) => (i ? PLAYERS[r.players[i - 1] as keyof typeof PLAYERS].style : undefined)))[show.read];
  if (!read) return null;
  return h('section', { class: 'block' }, h('h3', null, `What ${PLAYERS[r.players[show.read - 1] as keyof typeof PLAYERS].name} could have`), h('dl', { class: 'lines bars' }, groupsOf(read, handAt(r).board).map((g) => [h('dt', null, g.name), h('dd', null, h('i', { class: 'meter', style: `--share:${g.share * 100}%` }), h('span', null, percent(g.share)))])));
}

const options = (texts: readonly string[], pick: (i: number) => void): Child => h('div', { class: 'acts wrap' }, texts.map((t, i) => h('button', { type: 'button', class: 'act', onclick: () => pick(i) }, t)));

export function lessonScreen(id: string): Child {
  const lesson = LESSONS.find((l) => l.id === id);
  if (!lesson) return h('div', { class: 'page stack' }, h('h1', null, 'There’s no lesson there'), h('p', null, h('a', { href: '#learn' }, 'See the lessons')));
  const { steps } = lesson;
  const saved = settings.peek().lessons[id] ?? 0;
  // Coming back to a finished lesson starts it over; the tick stays.
  const at = signal(saved >= steps.length - 1 ? 0 : saved);
  const solved = signal(false);
  const nudge = signal<string | undefined>(undefined);
  const step = computed(() => steps[at()] as Step);
  const turn = computed(() => (solved() ? undefined : step().turn));
  const show = computed(() => {
    for (let i = at(); i >= 0; i--) {
      const s = steps[i]?.show;
      if (s) return s;
    }
    return undefined;
  });
  const drillKind = computed((): DrillKind | undefined => {
    const s = show();
    return s && 'drill' in s ? s.drill : undefined;
  });
  /** Goes up to ask for another question. */
  const again = signal(0);
  const drill = computed((): { readonly q: Drill; readonly answer: Signal<number | undefined> } | undefined => {
    again();
    const kind = drillKind();
    return kind && { q: makeDrill(kind, fair), answer: signal<number | undefined>(undefined) };
  });

  const to = (i: number) => {
    const next = Math.max(0, Math.min(steps.length - 1, i));
    batch(() => {
      at.set(next);
      solved.set(false);
      nudge.set(undefined);
    });
    const seen = settings.peek().lessons[id] ?? 0;
    if (next > seen) change({ lessons: { ...settings.peek().lessons, [id]: next } });
  };
  const solve = () => {
    solved.set(true);
    showAnswer();
  };
  const last = () => at() === steps.length - 1;
  const forward = () => (turn() ? solved.set(true) : to(at() + 1));
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowLeft') to(at.peek() - 1);
    else if (e.key === 'ArrowRight' && !turn() && !last()) forward();
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', onKey);
  onCleanup(() => removeEventListener('keydown', onKey));
  stayAwake();

  const picture = (): Child => {
    const d = drill();
    if (!d) {
      const s = show();
      // A question about the table shows it as it was before the answer.
      return s ? look(turn() && 'table' in s ? { ...s, at: s.at - 1 } : s) : null;
    }
    const { q, answer } = d;
    if (!q.board && !q.hands) return h('div', { class: 'felt rows' }, h('p', { class: 'spot' }, q.ask));
    const names = q.hands?.length === 1 ? ['Yours'] : ['First', 'Second'];
    return h('div', { class: 'felt rows' }, h('div', { class: 'pair' }, q.hands?.map((x, i) => h('div', null, label(names[i]), cardRow(x)))), h('div', null, label('In the middle'), cardRow(q.board ?? [])), () => (answer() !== undefined && q.good ? deckGrid([...(q.hands?.[0] ?? []), ...(q.board ?? [])], (c) => (q.good?.includes(c) ? 'helps' : undefined), `${q.good.length} cards help`) : null));
  };

  const words = (): Child => {
    const d = drill();
    if (d) {
      const { q, answer } = d;
      return h('div', { class: 'stack' }, h('p', { class: 'muted' }, step().say), () => {
        const a = answer();
        if (a === undefined) return [h('h2', null, q.board ? q.ask : 'Fold or call?'), options(q.options, (i) => { answer.set(i); showAnswer(); })];
        return [h('h2', { class: a === q.right ? 'good answer' : 'bad answer' }, a === q.right ? `Yes: ${q.options[q.right]?.toLowerCase()}` : `No: ${q.options[q.right]?.toLowerCase()}`), h('p', { 'aria-live': 'polite' }, q.why), h('div', { class: 'actions' }, quiet('retry', 'Another one', () => again.set(again.peek() + 1)))];
      });
    }
    const t = turn();
    if (t) return h('div', { class: 'stack' }, h('h2', null, t.ask), options(t.options, (i) => (i === t.right ? solve() : nudge.set(`Not ${(t.options[i] as string).replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}. ${t.nudge}`))), h('p', { 'aria-live': 'polite' }, nudge), h('div', { class: 'actions' }, quiet('show', 'Show me', solve)));
    return h('div', { class: 'stack', 'aria-live': 'polite' }, step().turn ? h('h2', { class: 'good answer' }, step().turn?.options[step().turn?.right ?? 0]) : h('h2', null, step().head ?? ''), h('p', { class: 'say' }, step().say), readSoFar(show()));
  };

  const after = untracked(() => LESSONS[LESSONS.indexOf(lesson) + 1]);
  // The rules are done after the third: time to play before the thinking starts.
  const ending = id === 'seven' || !after ? { text: 'Play a hand', href: '#today' } : { text: after.title, href: `#lesson-${after.id}` };
  return h(
    'div',
    { class: 'study' },
    h('div', { class: 'study-head' }, h('div', { class: 'bar-top' }, iconLink('back', 'All lessons', '#learn'), h('h1', null, lesson.title))),
    h('div', { class: 'study-board' }, picture, h('div', { class: 'place' }, iconButton('back', 'Previous step', () => to(at.peek() - 1)), h('div', { class: 'place-mid progress' }, h('i', { style: () => `--done:${((at() + 1) / steps.length) * 100}%` }), () => `${at() + 1} of ${steps.length}`))),
    h('div', { class: 'study-side' }, words),
    h('div', { class: 'study-bar' }, () => (turn() ? null : last() ? primary(ending.text, () => { location.hash = ending.href; }) : primary('Next', forward))),
  );
}
