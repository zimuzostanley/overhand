import { h, onCleanup, signal, untracked, type Child } from '../dom.ts';
import { choice, quiet } from '../widgets.ts';
import { cancelLink, invited, paired } from './computer.ts';
import { computerForm } from './computer-form.ts';
import { active, companies, local, models, names, problem, save, setup, type Company } from './providers.ts';

export const badge = () => {
  const p = active();
  return p ? names[p] + (local(p) ? ' · My computer' : ' · API key') : 'No AI connected';
};

export function connection(ready?: () => void) {
  const now = untracked(active);
  const mode = signal<'key' | 'computer'>(invited() || (now ? local(now) : true) ? 'computer' : 'key');
  const company = signal<Company>(now && !local(now) ? now : 'claude');
  const keys = (): Child => {
    const p = company();
    const saved = setup.peek().keys[p];
    const input = h('input', { type: 'password', placeholder: saved ? 'Replace saved key' : 'Paste your key', autocomplete: 'off', 'aria-label': 'API key', spellcheck: 'false', autocapitalize: 'off' });
    const select = h('select', { 'aria-label': 'Model' }, saved?.choices.map(id => h('option', { value: id, selected: saved.model === id }, id)));
    const status = h('p', { class: 'note', role: 'status' });
    const go = h('button', { type: 'submit', class: 'primary' }, 'Use ' + companies[p]);
    const control = new AbortController();
    onCleanup(() => control.abort());
    const check = async () => {
      const key = input.value.trim();
      if (!key && !saved) return input.focus();
      const owner = key.startsWith('sk-ant-') ? 'claude' : /^(AIza|AQ\.)/.test(key) ? 'gemini' : /^sk-(proj|svcacct)-/.test(key) ? 'openai' : undefined;
      if (owner && owner !== p) {
        status.textContent = 'This looks like a ' + companies[owner] + ' key. Select that provider first.';
        return;
      }
      go.disabled = input.disabled = select.disabled = true;
      status.textContent = 'Checking ' + companies[p] + '…';
      try {
        const choices = await models(p, key || saved!.key, control.signal);
        if (control.signal.aborted) return;
        if (!choices.length) { status.textContent = 'This key has no chat models.'; return; }
        const model = choices.includes(select.value) ? select.value : choices[0]!;
        const keys = { ...setup.peek().keys, [p]: { key: key || saved!.key, model, choices } };
        save({ active: p, keys });
        refresh.set(refresh.peek() + 1);
        ready?.();
      } catch (e) {
        if (!control.signal.aborted) status.textContent = problem(p, e);
      } finally { go.disabled = input.disabled = select.disabled = false; }
    };
    return h('form', { class: 'stack', onsubmit: (e: Event) => { e.preventDefault(); if (!go.disabled) void check(); } },
      saved ? h('label', { class: 'field' }, 'Model', select) : null, input,
      h('div', { class: 'ask-buttons' }, go, saved ? quiet('close', 'Remove key', () => {
        const { active, keys } = setup.peek();
        const kept = { ...keys };
        delete kept[p];
        save({ active: active === p ? null : active, keys: kept });
        refresh.set(refresh.peek() + 1);
      }) : null),
      status, h('p', { class: 'note' }, 'Saved in this browser. Questions go directly to ' + companies[p] + ' and may use paid API credit. Changing tabs leaves the active provider in place.'),
    );
  };
  const refresh = signal(0);
  return h('div', { class: 'ask-setup stack' },
    h('p', { class: 'note' }, 'In use · ', badge),
    choice<'key' | 'computer'>('Connection', [['computer', 'My computer'], ['key', 'API key']], mode, next => {
      if (next === 'key') cancelLink();
      mode.set(next);
    }),
    () => {
      if (mode() === 'key') return [
        choice<Company>('Provider', [['claude', 'Claude'], ['openai', 'OpenAI'], ['gemini', 'Gemini']], company, company.set),
        () => { refresh(); return keys(); },
      ];
      const selected = setup.peek().active;
      return computerForm(selected && local(selected) && paired() ? selected : undefined, p => {
        const active = setup.peek().active;
        save({ ...setup.peek(), active: p === 'disconnected' ? (active && local(active) ? null : active) : p });
        if (p !== 'disconnected') ready?.();
      });
    },
  );
}
