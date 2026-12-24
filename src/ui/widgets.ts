// The only buttons, fields and rows there are. Screens compose these.
import { h, type Child } from './dom.ts';
import { icon, type IconName } from './icons.ts';

type Act = () => void;

export const primary = (label: string | (() => string), act: Act, disabled?: () => boolean): HTMLElement =>
  h('button', { type: 'button', class: 'primary', onclick: act, ...(disabled ? { disabled } : {}) }, h('span', null, label), icon('forward'));

/** Going ahead after being told not to. Outlined, so the better way stays the one that stands out. */
export const against = (label: string, act: Act): HTMLElement => h('button', { type: 'button', class: 'against', onclick: act }, label);

export const quiet = (name: IconName, label: string, act: Act): HTMLElement => h('button', { type: 'button', class: 'quiet', onclick: act }, icon(name), label);

/** Shows something, and hides it again. Its icon is lit while it's showing. */
export const toggle = (name: IconName, label: string, on: boolean, act: Act): HTMLElement => h('button', { type: 'button', class: 'quiet', 'aria-pressed': String(on), onclick: act }, icon(name), label);

export const iconButton = (name: IconName, label: string, act: Act, on?: () => boolean): HTMLElement =>
  h('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: label, onclick: act, ...(on ? { 'aria-pressed': () => String(on()) } : {}) }, icon(name));

export const iconLink = (name: IconName, label: string, href: string): HTMLElement => h('a', { class: 'icon-button', 'aria-label': label, title: label, href }, icon(name));

export function choice<T extends string>(label: string, options: readonly (readonly [T, string])[], value: () => T, act: (v: T) => void): HTMLElement {
  return h(
    'div',
    { class: 'choice', role: 'group', 'aria-label': label },
    options.map(([v, text]) => h('button', { type: 'button', 'aria-pressed': () => String(value() === v), onclick: () => act(v) }, text)),
  );
}

export const row = (href: string, title: Child, sub: Child, end?: Child): HTMLElement =>
  h('a', { class: 'row', href }, h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, title), h('span', { class: 'row-sub' }, sub)), end ?? icon('forward'));


/** On a small screen an answer can land out of sight. Bring its first line to the middle. */
export const showAnswer = (): void => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(() => document.querySelector('.answer')?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }));
};
