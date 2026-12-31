// Only the same visible cards used by Count cards, plus a category name.
// Recompute the count on each attempt instead of keeping somebody's answer.
import { helps } from '../../core/count.ts';
import { KINDS, kindOf, score } from '../../core/evaluate.ts';
import { pct, position, street, type Position } from '../../core/study.ts';
import { cardRow } from '../cards.ts';
import { h, signal } from '../dom.ts';
import { iconButton } from '../widgets.ts';
import { askButton } from './entry.ts';

interface Drill { cards: Position; target: string }
const storage = 'overhand-counts';
export const combined = 'Straight or flush';
const categories: readonly string[] = ['All', combined, ...KINDS];
const id = (d: Drill) => [d.target, ...d.cards.hole, ...d.cards.board].join('.');
function read(): Drill[] {
  try {
    const list: Drill[] = JSON.parse(localStorage.getItem(storage) ?? '[]');
    return list.filter(d => categories.includes(d.target) && position(d.cards.hole, d.cards.board) && d.cards.board.length < 5);
  } catch { return []; }
}
const saved = signal(read()), error = signal('');
function toggle(d: Drill) {
  const list = read(), rest = list.filter(item => id(item) !== id(d));
  if (rest.length === list.length) rest.unshift(d);
  try {
    localStorage.setItem(storage, JSON.stringify(rest));
    saved.set(rest);
    error.set('');
  } catch { error.set('Could not save changes on this device.'); }
}

export function saveDrill(cards: Position, target: () => string) {
  return () => {
    const d = { cards, target: target() };
    const on = saved().some(item => id(item) === id(d));
    return [iconButton(on ? 'marked' : 'bookmark', on ? 'Remove from Learn' : 'Save drill to Learn', () => toggle(d), () => on),
      error() ? h('span', {role:'alert'}, error()) : null];
  };
}

function practice(d: Drill) {
  const { cards: p, target } = d;
  const question = target === 'All' ? 'How many next cards improve your hand category? Exclude pairs and trips made only on the board.' :
    'How many next cards make ' + (target === combined ? 'a straight, flush or straight flush' : target.toLowerCase()) + ' your strongest category?';
  const guess = h('input', { type: 'number', min: '0', max: '50', required: true, inputmode: 'numeric', 'aria-label': 'Your count' });
  const feedback = h('div', {role:'status'});
  const check = (e: Event) => {
    e.preventDefault();
    const next = helps(p.hole, p.board)!;
    const matches = next.cards.filter(card => {
      if (target === 'All') return true;
      const kind = KINDS[kindOf(score([...p.hole, ...p.board, card]))]!;
      return target === combined ? ['Straight', 'Flush', 'Straight flush'].includes(kind) : kind === target;
    });
    const n = matches.length;
    feedback.replaceChildren(h('strong', null, guess.valueAsNumber === n ? 'Correct' : 'Count again'),
      h('p', null, n + ' of ' + next.unseen + ' unseen cards (' + pct(n / next.unseen) + ')'),
      h('p', { class:'note' }, 'Start with 52 and subtract the ' + (52 - next.unseen) + ' visible cards. Each matching card counts once. Improving does not guarantee a win.'),
      matches.length ? cardRow(matches) : '');
  };
  return h('details', { class: 'saved-drill' },
    h('summary', null, (target === 'All' ? 'All improvements' : target) + ' (' + street(p).toLowerCase() + ')', cardRow(p.hole), cardRow(p.board)),
    h('div', {class:'stack'}, h('p', null, question),
      h('form', {onsubmit: check}, guess, h('button',{type:'submit',class:'primary'},'Check count')),
      feedback,
      h('div', {class:'actions'}, askButton(() => ({ cards:p, example:true, target }), 'Review count'),
        iconButton('bin', 'Remove drill', () => toggle(d)))));
}

export const drills = () => saved().length ? h('section', { class:'stack count-shelf' },
  h('h2', {class:'part'}, 'Your counting drills'), saved().map(practice),
  error() ? h('p',{role:'alert'},error()) : null) : null;
