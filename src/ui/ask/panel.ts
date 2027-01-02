import { receipt, pending as waiting, forgetJob, type Receipt } from './jobs.ts';
import { handSlot, identity } from './topic.ts';
import './panel.css';
import { cardName, parse, type Card } from '../../core/cards.ts';
import { count, equity, evidence, pct, position, street, type Equity, type Position } from '../../core/study.ts';
import { icon } from '../icons.ts';
import { cardFace } from '../cards.ts';
import { effect, h, onCleanup, root, signal, untracked, type Child } from '../dom.ts';
import { choice, iconButton } from '../widgets.ts';
import { button, counting, prices, winning } from './charts.ts';
import type { Topic } from './entry.ts';
import { formatted } from './format.ts';
import { active, answer, local, problem, type Turn } from './providers.ts';
import { connection } from './setup.ts';

const instructions = String.raw`Teach Texas hold'em to a beginner using play chips. Use only the supplied cards, counts, lesson and the learner's words. No access to actual hidden or future cards, names, betting history or opponents' tendencies. Never invent them. Do not predict the real deal.
Give the direct answer first, then a short worked example. Name the rule in plain English. For odds, identify the event, count unique favorable cards, explain the denominator, and show how it changes without replacement. Explain overlap and dirty outs when relevant. Differentiate improving, winning, and breaking even. The grouped cards are immediate category improvements assigned to their strongest category, not necessarily winning outs. The multi-draw number means seeing at least one of that fixed set. The showdown share includes half of ties against ONE uniformly random rival with no more betting. For call prices use cost divided by (current contestable pot including the bet plus cost). Label assumptions. Do not infer a bet amount from cards.
Use short paragraphs, **bold** and numbered steps where useful. Write equations in LaTeX between \( and \) or \[ and \]. No HTML, links, markdown tables or code fences. Keep answers under 220 words unless asked for more detail.`;

type Tab = 'Ask' | 'Count cards' | 'Pot odds' | 'AI';
interface Conversation { turns: Turn[]; draft: string }
interface Question { original: string; key: string; practice: boolean; cards: Position | undefined; previous: Turn[]; text: string }
const recent = new Map<string, Conversation>();

function calculate(p: Position) {
  const result = signal<Equity | undefined>(undefined);
  if (p.board.length !== 3) result.set(equity(p));
  else {
    // More than a million comparisons on the flop. Never block dealing or typing.
    try {
      const worker = new Worker(new URL('./equity.worker.ts', import.meta.url), { type: 'module' });
      onCleanup(() => worker.terminate());
      worker.onmessage = (e: MessageEvent<Equity>) => { worker.terminate(); result.set(e.data); };
      worker.onerror = () => { worker.terminate(); result.set(equity(p)); };
      worker.postMessage(p);
    } catch { result.set(equity(p)); }
  }
  return result;
}

function study(topic: Topic, p: Position | undefined, practice: boolean, fresh: number, change: (p: Position) => void, reset: () => void, close: () => void): Child {
  const original = identity(topic);
  const slot = handSlot();
  if (practice) topic = {};
  const odds = p ? calculate(p) : signal<Equity | undefined>(undefined);
  // Capture a question immediately even if the flop worker is still busy.
  let counted: (() => void) | undefined;
  effect(() => { if (odds()) counted?.(); });
  const tab = signal<Tab>(practice || topic.example ? 'Count cards' : 'Ask');
  const key = JSON.stringify([p?.hole, p?.board, topic.lesson, practice, topic.example, topic.chips]);
  const thread = recent.get(key) ?? { turns: [], draft: '' };
  recent.set(key, thread);
  if (recent.size > 24) recent.delete(recent.keys().next().value!);
  const turns = signal<Turn[]>(thread.turns);
  const pending = signal(false);
  const error = signal('');
  const clearing = signal(false);
  let failed = '';
  let job: AbortController | undefined;
  onCleanup(() => job?.abort());
  const field = h('textarea', { rows: 1, enterkeyhint: 'send', maxlength: 3000, 'aria-label': 'Question', placeholder: 'Ask about this hand',
    oninput: () => { thread.draft = field.value; },
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send(); }
    },
  });
  field.value = thread.draft;
  const messages = h('div', { class: 'ask-log stack', role: 'log', 'aria-label': 'Conversation' },
    () => turns().map(t => h('div', { class: t.role === 'user' ? 'ask-user' : 'ask-answer' }, t.role === 'user' ? t.text : formatted(t.text))),
    () => pending() ? h('p', { class: 'note ask-status', role: 'status' },
      h('span', { class: 'ask-wait', 'aria-hidden': 'true' }), p && !odds() ? 'Counting' : 'Thinking') : null,
    () => error() && h('div', { class: 'problem', role: 'alert' },
      h('span', null, error()), iconButton('retry', 'Try again', () => void send(failed))),
  );
  function prompt(question: string) {
    field.value = thread.draft = question;
    tab.set('Ask');
    field.focus();
  }
  function end() {
    requestAnimationFrame(() => { if (messages.isConnected) messages.lastElementChild?.scrollIntoView({ block: 'nearest' }); });
  }
  async function send(text = field.value.trim(), resumed?: Receipt<Question>) {
    if (pending.peek() || !text) return;
    const provider = untracked(active);
    if (!provider) return tab.set('AI');
    const current = job = new AbortController();
    const previous = resumed?.data.previous ?? thread.turns;
    const task = resumed ?? (local(provider) ? receipt(slot, provider, { original, key, practice, cards: p, previous, text }) : undefined);
    const question: Turn[] = [...previous, { role: 'user', text }];
    pending.set(true);
    error.set('');
    clearing.set(false);
    turns.set(question);
    // A retry leaves any different draft typed during the previous request intact.
    if (field.value.trim() === text) field.value = thread.draft = '';
    if (matchMedia('(pointer: coarse)').matches) field.blur();
    end();
    try {
      if (!resumed && p && !odds.peek()) {
        await new Promise<void>(resolve => {
          counted = () => resolve();
          current.signal.addEventListener('abort', counted, { once: true });
        });
        if (counted) current.signal.removeEventListener('abort', counted);
        counted = undefined;
        current.signal.throwIfAborted();
      }
      const info = resumed ? null : {
        lesson: topic.lesson,
        source: practice ? 'Hypothetical practice deal' : topic.example ? 'Example' : 'Current view',
        cards: p ? evidence(p, odds.peek()!) : undefined,
        earlierPotSharesAgainstOneRandomHand: earlier.map(({ stage, result }) => ({
          street: street(stage), share: result.peek() ? pct(result.peek()!.share) : undefined,
        })),
      };
      const result = await answer(provider, instructions + '\n\n' + JSON.stringify(info), question.slice(-13), current.signal, task);
      current.signal.throwIfAborted();
      thread.turns = [...question, { role: 'assistant' as const, text: result }].slice(-20);
      turns.set(thread.turns);
    } catch (e) {
      turns.set(previous);
      if (!field.value) field.value = thread.draft = text;
      if (current.signal.aborted) return;
      failed = text;
      error.set(problem(provider, e));
    } finally {
      forgetJob(task);
      pending.set(false);
      end();
    }
  }
  const focus = (card: Card) => prompt('How does the ' + cardName(card) + ' affect my hand and the odds?');
  const cards = (list: readonly Card[], added = 0) => h('div', { class: 'cards' }, list.map((c, i) =>
    h('button', { type: 'button', class: 'ask-card', 'aria-label': 'Ask about the ' + cardName(c), onclick: () => focus(c) },
      cardFace(c, i >= list.length - added ? 'fresh' : ''))));
  const earlier = p ? [0, 3, 4].filter(n => n < p.board.length).map(n => {
    const stage = { hole: p.hole, board: p.board.slice(0, n) };
    return { stage, result: calculate(stage) };
  }) : [];
  const layout = p ? h('div', { class: 'ask-cards' },
    h('div', null, h('span', null, 'Yours'), cards(p.hole)),
    h('div', null, h('span', null, street(p)), p.board.length ? cards(p.board, fresh) : h('p', null, 'No shared cards yet')),
  ) : null;
  const suggestion = (label: string, question: string) => button(label, () => prompt(question));
  const prompts = [
    topic.lesson && suggestion('Explain simply', 'Explain this in simpler words.'),
    p ? p.board.length === 5 ? suggestion('Which five count?', 'Which five cards play, and why?') : suggestion('Which cards help me?', 'Which cards are my outs and how do I count them?')
      : suggestion('Counting outs', 'How do I count outs?'),
    p ? suggestion('What beats me?', 'What could beat me?') : suggestion('How a hand works', 'How does a hand work?'),
    !topic.lesson && suggestion('Check, bet or fold?', 'When can I check, bet or fold?'),
  ];
  const chat = h('section', { class: 'ask-chat' },
    h('div', { class: 'ask-scroll stack' },
      () => !turns().length && [
        topic.lesson ? h('p', { class: 'ask-quote' }, topic.lesson) : null,
        h('div', { class: 'ask-buttons ask-prompts' }, prompts),
      ],
      messages,
    ),
    () => clearing() && h('div', { class: 'ask-buttons' },
      button('Clear chat?', () => { thread.turns = []; turns.set([]); error.set(''); clearing.set(false); }),
      iconButton('close', 'Cancel', () => clearing.set(false))),
    h('form', { class: 'ask-compose', onsubmit: (e: Event) => { e.preventDefault(); void send(); } },
      field,
      () => pending() ? null : !active() ? button('Connect AI', () => tab.set('AI'), 'primary')
        // Keep focus until submit. Cancelling pointerdown swallows taps in WebKit.
        : h('button', { type: 'submit', class: 'icon-button', title: 'Send', 'aria-label': 'Send', onmousedown: (e: MouseEvent) => e.preventDefault() }, icon('send'))),
  );
  const oddsPanel = h('div', { class: 'ask-scroll stack' }, prices(practice ? undefined : topic.chips, odds, prompt));
  const countPanel = h('div', { class: 'ask-scroll stack' }, p ? counting(p, odds, earlier, change, prompt, topic.target, [
    practice && p.board.length ? iconButton('back', 'Take back the last cards', () => change({ hole: p.hole, board: p.board.slice(0, p.board.length === 3 ? 0 : -1) })) : null,
    practice ? iconButton('retry', 'Back to the real hand', reset) : null,
  ]) : [
    h('p', null, 'There are no cards to count here. Try a hand with two hearts, and two more in the middle.'),
    button('Show me one', () => change(position(parse('Ah 7h'), parse('9h 2h 4c'))!), 'primary'),
  ]);
  const switchTo = (next: Tab) => {
    if (next === 'AI' && pending.peek()) return;
    clearing.set(false);
    tab.set(next);
    if (next === 'Ask') end();
  };
  const explain = () => { tab.set('Count cards'); countPanel.querySelector('.ask-win')?.scrollIntoView({ block: 'start' }); };
  const saved = waiting<Question>(slot);
  const provider = untracked(active);
  if (saved && saved.data.key === key && saved.data.original === original && provider && local(provider) && saved.provider === provider) {
    tab.set('Ask');
    void send(saved.data.text, saved);
  } else if (!practice && topic.focus !== undefined) {
    field.value = thread.draft = 'How does the ' + cardName(topic.focus) + ' affect my hand and the odds?';
  }
  return [
    h('header', null, h('h2', { id: 'ask-title' }, practice ? 'Practice deal' : topic.example ? 'Example hand' : 'Ask the coach'),
      () => tab() === 'Ask' && turns().length && !pending() ? iconButton('bin', 'Clear chat', () => clearing.set(!clearing.peek())) : null,
      h('button', { class: 'icon-button', type: 'button', title: 'AI settings', 'aria-label': 'AI settings',
        disabled: pending, 'aria-pressed': () => String(tab() === 'AI'), onclick: () => switchTo(tab.peek() === 'AI' ? 'Ask' : 'AI') }, icon('settings')),
      iconButton('close', 'Close coach', close)),
    layout,
    p ? h('div', { class: 'ask-holding' }, h('strong', null, count(p).holding),
      // Keeps its line while the flop is counted, so nothing below moves.
      () => { const e = odds(); return e ? h('button', { type: 'button', onclick: explain }, winning(e)) : h('span', null, 'Counting'); }) : null,
    choice<Tab>('Study tools', [['Ask', 'Ask'], ['Count cards', 'Count cards'], ['Pot odds', 'Pot odds']], tab, switchTo),
    () => {
      if (tab() === 'AI') return h('div', { class: 'ask-scroll' }, connection(() => switchTo('Ask')));
      if (tab() === 'Ask') return chat;
      return tab() === 'Count cards' ? countPanel : oddsPanel;
    },
  ];
}

export function show(topic: Topic) {
  const dialog = h('dialog', { class: 'ask-dialog', 'aria-labelledby': 'ask-title', onkeydown: (e: KeyboardEvent) => e.stopPropagation() });
  const saved = waiting<Question>(handSlot());
  const practice = !!saved?.data.practice && saved.data.original === identity(topic);
  const view = signal({ p: practice ? saved.data.cards : topic.cards, practice, fresh: 0 });
  const reset = () => view.set({ p: topic.cards, practice: false, fresh: 0 });
  const change = (p: Position) => {
    const before = view.peek().p;
    view.set({ p, practice: true, fresh: Math.max(0, p.board.length - (before?.board.length ?? 0)) });
  };
  const close = () => dialog.close();
  const [body, dispose] = root(() => h('div', { class: 'ask-body' }, () => {
    const { p, practice, fresh } = view();
    return study(topic, p, practice, fresh, change, reset, close);
  }));
  dialog.append(body);
  document.body.append(dialog);
  addEventListener('hashchange', close);
  // Phone keyboards shrink the visual viewport even if 100dvh stays put.
  const viewport = window.visualViewport;
  const fit = () => {
    if (!viewport || viewport.scale !== 1) return;
    dialog.style.maxHeight = viewport.height + 'px';
    dialog.style.top = viewport.offsetTop + 'px';
    dialog.style.bottom = Math.max(0, innerHeight - viewport.offsetTop - viewport.height) + 'px';
  };
  viewport?.addEventListener('resize', fit);
  viewport?.addEventListener('scroll', fit);
  dialog.onclose = () => {
    removeEventListener('hashchange', close);
    viewport?.removeEventListener('resize', fit);
    viewport?.removeEventListener('scroll', fit);
    dispose();
    dialog.remove();
  };
  fit();
  dialog.showModal();
}
