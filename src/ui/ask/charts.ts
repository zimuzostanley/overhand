import { cardName, DECK, rankMark, rankOf, rankPlural, suitOf, SUIT_NAMES, type Card } from '../../core/cards.ts';
import { count, hit, pct, price, street as streetName, value, type Equity, type Position } from '../../core/study.ts';
import { draw, fair } from '../../core/random.ts';
import { cardRow, suit } from '../cards.ts';
import { h, onCleanup, signal, type Child, type Signal } from '../dom.ts';
import { combined, saveDrill } from './practice.ts';
import { formula } from './format.ts';

const percent = (x: number) => pct(x).replace('%', '\\%');
const number = (n: number) => n.toLocaleString('en');
const tip = (text: string) => h('p', { class: 'note' }, text);
const box = (...items: Child[]) => h('section', { class: 'ask-box stack' }, items);
export const button = (text: string, act: () => void, cls = 'ask-chip') =>
  h('button', { type: 'button', class: cls, onclick: act }, text);

/** Whole numbers, as the lessons say them. The sums keep a decimal. */
const about = (x: number): string => {
  const n = Math.round(x * 100);
  return x > 0 && n === 0 ? 'under 1%' : x < 1 && n === 100 ? 'over 99%' : n + '%';
};
const whole = (x: number): number => (x < 0.01 || x > 0.99 ? x : Math.round(x * 100) / 100);
function bar(label: string, ratio: number, color = 'accent', mark?: number) {
  return h('div', { class: 'ask-bar' },
    h('span', null, label), h('strong', null, about(ratio)),
    h('div', { class: 'track', 'aria-hidden': 'true' },
      h('i', { style: 'width:' + ratio * 100 + '%;background:var(--' + color + ')' }),
      mark !== undefined ? h('b', { style: 'left:' + mark * 100 + '%' }) : null));
}
/** The sum behind a number, for whoever wants it. */
const maths = (...items: Child[]) => h('details', null, h('summary', null, 'Show the maths'), h('div', { class: 'stack ask-maths' }, items));

/** What these cards are worth, said as a sentence. */
export function winning({ share, exact }: Equity): string {
  const ties = exact ? Math.round((exact.ties / exact.total) * 100) : 0;
  if (ties >= 99) return 'These cards tie with any hand.';
  // A few ties count as half a win each. With many, say so.
  const split = ties > 2;
  const n = Math.round((exact && split ? exact.wins / exact.total : share) * 100);
  const beat = n >= 100 ? 'always beat a random hand' : n <= 0 ? 'almost never beat a random hand' : 'beat a random hand ' + n + ' times in 100';
  return 'These cards ' + beat + (split ? ' and tie ' + ties : '') + '.';
}

function showdown(odds: () => Equity | undefined, steps: { stage: Position; result: () => Equity | undefined }[], more: boolean): Child {
  return box(h('h3', { class: 'ask-win' }, 'How often would you win?'),
    () => { const e = odds(); return e ? h('p', null, winning(e)) : tip('Counting every way it could go'); },
    steps.length > 1 ? steps.map(({ stage, result }, i) => () => {
      const e = result();
      return e ? bar(stage.board.length ? 'After the ' + streetName(stage).toLowerCase() : 'With your two cards', e.share, i === steps.length - 1 ? 'good' : 'accent') : null;
    }) : null,
    tip('A random hand is any two cards you can’t see, all equally likely.' + (more ? ' This is if nobody folds.' : '')),
    tip('If they keep betting, their hand is usually better than random, so you’d win less often.'),
    () => {
      const e = odds();
      if (!e) return null;
      const { exact, share } = e;
      if (!exact) return maths(tip('From 400,000 practice deals with cards like yours. A shared pot counts as half a win.'));
      return maths(
        tip('Every way to finish the shared cards and give one other player two cards: ' + number(exact.total) + '. You win ' + number(exact.wins) + ' and share ' + number(exact.ties) + '. Sharing counts as half a win.'),
        formula('\\frac{' + exact.wins + ' + ' + exact.ties + '/2}{' + exact.total + '} \\approx ' + percent(share)),
        tip('Players call this number equity.'));
    },
  );
}

function markedDeck(seen: Card[], marked: readonly Card[], choose: (card: Card) => void) {
  const deck = h('div', { class: 'deck study-deck', role: 'group', 'aria-label': 'Deck of 52 cards' },
    [0, 1, 2, 3].map(s => DECK.filter(c => suitOf(c) === s).reverse().map(c => {
      const known = seen.includes(c), good = marked.includes(c);
      const cls = 'pip' + (s === 1 || s === 2 ? ' red' : '') + (known ? ' seen' : good ? ' helps' : '');
      const label = cardName(c) + (known ? ', seen' : good ? ', marked' : '');
      const face = [h('b', null, rankMark(rankOf(c))), suit(s)];
      return !known
        ? h('button', { type: 'button', class: cls, style: good ? 'animation-delay:' + (marked.indexOf(c) * 55) + 'ms' : undefined, 'aria-label': 'Try ' + label, title: label, onclick: () => choose(c) }, face)
        : h('span', { class: cls, title: label }, face);
    })));
  if (!marked.length) return deck;
  const cells = [...deck.querySelectorAll<HTMLElement>('.helps')];
  const text = h('span', { class: 'note' });
  let i = 0, timer: number | undefined;
  const pause = () => { clearTimeout(timer); timer = undefined; };
  onCleanup(pause);
  const toggle = button('Count with me', () => {
    if (timer !== undefined) {
      pause();
      toggle.textContent = 'Resume count';
      return;
    }
    if (i === cells.length) i = 0;
    const step = () => {
      if (!deck.isConnected) { pause(); toggle.textContent = 'Resume count'; return; }
      deck.classList.add('counting');
      cells.forEach((cell, index) => {
        cell.classList.toggle('waiting', index > i);
        cell.classList.toggle('current', index === i);
      });
      const name = cells[i]!.title.split(',')[0];
      text.textContent = ++i + ' of ' + cells.length + ', ' + name;
      if (i === cells.length) {
        pause();
        toggle.textContent = 'Count again';
      } else {
        toggle.textContent = 'Pause count';
        timer = window.setTimeout(step, 600);
      }
    };
    step();
  }, 'ask-link');
  return [deck, h('div', { class: 'ask-buttons' }, toggle, text)];
}

// Describe the actual highlighted cards. A straight flush belongs to one
// kind even when the learner is looking at two overlapping draws.
function markedMeaning(target: string, cards: readonly Card[]): string {
  const n = cards.length;
  const first = cards[0];
  if (first === undefined) return 'No single card gives you a better kind of hand.';
  if (target === 'All') return 'Each green card gives you a better kind of hand. Pairs that everyone gets don’t count.';
  const result = target === combined ? 'a straight or a flush' : (['Pair', 'Straight', 'Flush', 'Full house', 'Straight flush'].includes(target) ? 'a ' : '') + target.toLowerCase();
  if (n === 1) return `Only the ${cardName(first)} gives you ${result}.`;
  const which = target === combined ? 'green cards' : cards.every(c => rankOf(c) === rankOf(first)) ? rankPlural(rankOf(first)) : cards.every(c => suitOf(c) === suitOf(first)) ? SUIT_NAMES[suitOf(first)] : 'green cards';
  return `Any of the ${n} ${which} gives you ${result}.`;
}

export function counting(p: Position, odds: () => Equity | undefined, earlier: { stage: Position; result: () => Equity | undefined }[], change: (p: Position) => void, ask: (question: string) => void, initial = 'All', controls: Child = null) {
  const heading = (label: string) => h('div', { class: 'count-heading' }, h('h3', null, label), controls);
  const { unseen, next, groups, opponents, best } = count(p);
  const drawsToFive = ['Straight', 'Flush', 'Straight flush'].flatMap(k => groups.get(k) ?? []);
  const targets = new Map(groups);
  if (groups.has('Straight') && groups.has('Flush')) targets.set(combined, drawsToFive);
  const selected = signal(targets.has(initial) ? initial : 'All');
  const street = p.board.length;
  const deal = (first?: Card) => {
    const pool = unseen.filter(c => c !== first);
    const extra = first === undefined ? [] : [first];
    const cards = draw(pool, (street ? 1 : 3) - extra.length, fair);
    change({ hole: p.hole, board: [...p.board, ...extra, ...cards] });
  };
  const marked = () => targets.get(selected()) ?? next?.cards ?? [];
  const draws = next?.draws ?? 0;
  return [
    next ? box(
      heading(street ? 'What could the next card give you?' : 'What could the next three cards give you?'),
      groups.size ? h('div', { class: 'ask-buttons', role: 'group', 'aria-label': 'Hands the next card could give you' },
        [...(groups.size > 1 ? ['All'] : []), ...targets.keys()].map(k => {
          const n = targets.get(k)?.length ?? next.cards.length;
          const label = k === 'All' ? 'Any of these' : k;
          return h('button', { class: 'ask-chip count-target', type: 'button', 'aria-label': label + ', ' + n + (n === 1 ? ' card' : ' cards'),
            'aria-pressed': () => String(selected() === k || groups.size === 1), onclick: () => selected.set(k) }, label, h('span', null, n));
        })) : null,
      () => h('p', { class: 'count-detail' }, markedMeaning(groups.size === 1 ? [...groups.keys()][0]! : selected(), marked())),
      () => markedDeck([...p.hole, ...p.board], marked(), deal),
      h('div', { class: 'ask-buttons' }, button(street ? 'Deal the next card' : 'Deal three cards', () => deal(), 'primary'), saveDrill(p, selected)),
      tip('Or tap any card to choose it. This is only practice.'),
    ) : box(heading('All the cards are out'), tip('These are your best five of the seven.'), cardRow(best)),
    next ? () => {
      const n = marked().length, total = unseen.length;
      if (!n) return null;
      const all = hit(total, n, draws);
      const times = draws * 2;
      return box(h('h3', null, n === 1 ? 'Will that card come?' : 'Will one of those ' + n + ' come?'),
        street ? bar(draws > 1 ? 'With the next card' : 'With the last card', n / total) : null,
        draws > 1 ? bar(street ? 'With two cards to come' : 'In the next three', all, 'good') : null,
        street && n <= 12 ? tip('Shortcut: ' + n + ' × ' + times + ' is ' + n * times + ', so about ' + n * times + '%.' + (draws === 2 ? ' For the next card alone, use × 2.' : '')) : null,
        maths(
          tip('There are 52 cards and you can see ' + (52 - total) + ', so ' + total + ' are left.'),
          formula('\\frac{' + n + '}{' + total + '} \\approx ' + percent(n / total)),
          draws > 1 ? [
            tip('For more than one card, work out how often they all miss, and take that away from 1.'),
            formula('1-' + Array.from({ length: draws }, (_, i) => '\\frac{' + (total - n - i) + '}{' + (total - i) + '}').join('\\cdot') + '\\approx ' + percent(all)),
          ] : null),
        button('Ask about this count', () => ask('Show me how to count the ' + n + ' cards that give me ' + (selected() === 'All' ? 'a better kind of hand' : selected().toLowerCase()) + '. Why can this differ from my chance to win?')),
      );
    } : null,
    opponents ? box(h('h3', null, 'Who’s ahead right now?'),
      tip('Out of every two cards someone else could hold:'),
      // The rest, so that the three come to 100.
      bar('You’re ahead of', 1 - whole(opponents.ahead / opponents.ways) - whole(opponents.level / opponents.ways), 'good'),
      opponents.level ? bar('You’re level with', opponents.level / opponents.ways) : null,
      bar('You’re behind', opponents.ahead / opponents.ways, 'bad'),
      opponents.kinds.length ? h('details', null, h('summary', null, 'Which hands beat mine?'),
        h('dl', { class: 'lines' }, opponents.kinds.map(([k, n]) => [h('dt', null, k), h('dd', null, n + (n === 1 ? ' way' : ' ways'))]))) : null,
      maths(
        tip('Pick any two of the ' + unseen.length + ' cards you can’t see. Divide by two, because the order doesn’t matter.'),
        formula('\\frac{' + unseen.length + '\\times ' + (unseen.length - 1) + '}{2}=' + opponents.ways),
        tip('You beat ' + number(opponents.ways - opponents.ahead - opponents.level) + ' of them, and ' + number(opponents.ahead) + ' beat you.')),
    ) : null,
    showdown(odds, [...earlier, { stage: p, result: odds }], draws > 0),
  ];
}

function slider(label: string, amount: Signal<number>, min: number, max: number, unit = '') {
  const input: HTMLInputElement = h('input', { type: 'range', min, max, step: 1, value: amount, 'aria-label': label, oninput: () => amount.set(input.valueAsNumber) });
  return h('label', { class: 'ask-range' }, label, h('output', null, () => String(amount()) + unit), input);
}

export function prices(initial: { pot: number; call: number } | undefined, odds: () => Equity | undefined, ask: (question: string) => void) {
  const pot = signal(initial?.pot || 60), call = signal(initial?.call ?? 20), guess = signal(25);
  const limit = Math.max(200, pot.peek() * 2, call.peek() * 2);
  return [
    box(h('h3', null, 'How often must you win?'),
      slider('In the pot, with their bet', pot, 1, limit), slider('You pay to call', call, 0, limit),
      () => {
        const a = pot(), b = call(), need = price(a, b);
        return b ? [
          bar('You need to win', need),
          tip('You’d pay ' + b + ' of a final pot of ' + (a + b) + '.'),
          maths(formula('\\frac{' + b + '}{' + a + '+' + b + '} \\approx ' + percent(need))),
        ] : tip('Staying in is free, so never fold here.');
      },
    ),
    box(h('h3', null, 'Is calling worth it?'),
      slider('How often you think you’ll win', guess, 0, 100, '%'),
      () => {
        const found = odds();
        return found ? [
          button('Use ' + about(found.share) + ', against a random hand', () => guess.set(Math.round(found.share * 100))),
          tip('If they’ve been betting, their hand is probably better than random, so use less.'),
        ] : null;
      },
      () => {
        const a = pot(), b = call(), share = guess() / 100, need = price(a, b), gain = value(a, b, share);
        const each = Math.abs(gain) < 10 ? Number(Math.abs(gain).toFixed(1)) : Math.round(Math.abs(gain));
        return [
          bar('You win', share, gain >= -1e-9 ? 'good' : 'bad', need),
          h('strong', { role: 'status' }, Math.abs(gain) < 0.05 ? 'Calling and folding come to the same' : gain > 0 ? 'Call: you gain ' + each + ' chips on average' : 'Fold: calling loses ' + each + ' chips on average'),
          tip('The line is how often you need to win. This leaves out any betting still to come.'),
          maths(tip('What you get back on average, less what you pay.'), formula(guess() + '\\% \\times ' + (a + b) + '-' + b + '=' + Number(gain.toFixed(2)))),
          button('Ask about this price', () => ask('Explain the pot odds and average result for a pot of ' + a + ' chips before I call, a call of ' + b + ' and an assumed ' + guess() + '% share.')),
        ];
      },
    ),
  ];
}
