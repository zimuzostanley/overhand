import { pending } from './jobs.ts';
import { handSlot, identity } from './topic.ts';
import { h } from '../dom.ts';
import { iconButton } from '../widgets.ts';
import { icon } from '../icons.ts';

import type { Topic } from './topic.ts';
export { fromTable, type Topic } from './topic.ts';

async function open(topic: Topic) {
  const route = location.hash;
  try {
    const { show } = await import('./panel.ts');
    if (route === location.hash && !document.querySelector('dialog[open]')) show(topic);
  } catch {
    const error = h('p', { class: 'problem', role: 'alert' }, 'Ask couldn’t open.', iconButton('retry', 'Try again', () => { error.remove(); void open(topic); }));
    document.querySelector('.study-side, .page')?.prepend(error);
    setTimeout(() => error.remove(), 6000);
  }
}

export function askButton(topic: () => Topic, label = 'Ask') {
  const button = h('button', { type: 'button', class: 'ask-open', 'aria-haspopup': 'dialog', onclick: () => void open(topic()) }, icon('ask'), label);
  const saved = pending<{ original: string }>(handSlot());
  if (saved) queueMicrotask(() => {
    if (!button.isConnected || document.querySelector('dialog[open]')) return;
    const current = topic();
    if (identity(current) === saved.data.original) void open(current);
  });
  return button;
}

/** A shortcut on the felt. The same choice is keyboard accessible inside Ask. */
export function pickCard(topic: () => Topic) {
  return (e: MouseEvent) => {
    const face = (e.target as Element).closest<HTMLElement>('.card[data-card]');
    if (!face || face.closest('button, a')) return;
    const t = topic();
    const focus = Number(face.dataset['card']);
    if ((!t.cards && t.lesson && face.closest('.rows')) || (t.cards && [...t.cards.hole, ...t.cards.board].includes(focus))) void open({ ...t, focus });
  };
}
