import { cardName, DECK, rankMark, rankOf, rankPlural, suitOf, SUIT_NAMES, type Card } from '../../core/cards.ts';
import { count, hit, pct, price, street as streetName, value, type Equity, type Position } from '../../core/study.ts';
import { draw, fair } from '../../core/random.ts';
import { iconButton } from '../widgets.ts';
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

function bar(label: string, ratio: number, color = 'accent', mark?: number) {
  return h('div', { class: 'ask-bar' },
    h('span', null, label), h('strong', null, pct(ratio)),
    h('div', { class: 'track', 'aria-hidden': 'true' },
      h('i', { style: 'width:' + ratio * 100 + '%;background:var(--' + color + ')' }),
      mark !== undefined ? h('b', { style: 'left:' + mark * 100 + '%' }) : null));
}

function showdown(odds: Equity): Child {
  const { exact, share } = odds;
  const n = exact?.total ?? 0;
  return box(h('h3', null, 'Against one random hand'),
    bar('Your share of the pot', share, 'good'),
    exact ? [
      h('div', { class: 'ask-legend' }, h('span', null, 'Win ' + pct(exact.wins / n)), h('span', null, 'Tie ' + pct(exact.ties / n)), h('span', null, 'Lose ' + pct((n - exact.wins - exact.ties) / n))),
      formula('\\frac{' + exact.wins + ' + ' + exact.ties + '/2}{' + n + '} \\approx ' + percent(share)),
      tip('Count all ' + number(n) + ' ways to finish the board and give one rival two cards. A tie earns half a pot.'),
    ] : tip('Estimated from 400,000 practice deals with these starting ranks and suits. Ties count for half.'),
    tip('Assume both players stay until the end. Real opponents choose which hands to play. Their bets and habits can change these odds.'),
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
// category even when the learner is looking at two overlapping draws.
function markedMeaning(target: string, cards: readonly Card[], total: number): string {
  const n = cards.length;
  const first = cards[0];
  if (first === undefined) return 'No single card improves your hand type in this count.';
  if (target === 'All') return 'Each marked card improves your hand type. Count it once. Skip pairs and trips made only on the board.';
  if (target === combined) return `${n} of ${total} cards make a straight or flush. A straight flush counts once.`;
  const result = (['Pair', 'Straight', 'Flush', 'Full house', 'Straight flush'].includes(target) ? 'a ' : '') + target.toLowerCase();
  if (n === 1) return `Only the ${cardName(first)} gives you ${result} next.`;
  if (cards.every(c => rankOf(c) === rankOf(first))) return `The ${n} marked ${rankPlural(rankOf(first))} give you ${result} next.`;
  if (cards.every(c => suitOf(c) === suitOf(first))) return `The ${n} marked ${SUIT_NAMES[suitOf(first)]} give you ${result} next.`;
  return `Each of the ${n} green cards makes ${target.toLowerCase()} your best hand type on the next card.`;
}

export function counting(p: Position, odds: () => Equity | undefined, earlier: { stage: Position; result: () => Equity | undefined }[], change: (p: Position) => void, ask: (question: string) => void, initial = 'All', controls: Child = null) {
  const detail = signal(false);
  const heading = (label: string, extra: Child = null) => h('div', { class: 'count-heading' }, h('h3', null, label), extra, controls);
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
  const nextName = street === 0 ? 'flop' : street === 3 ? 'turn' : 'river';
  return [
    next ? box(
      heading('Next card', [h('span', { class: 'note' }, unseen.length + ' unseen'),
        iconButton('info', 'How the count works', () => detail.set(!detail.peek()), detail)]),
      groups.size > 1 ? h('div', { class: 'ask-buttons', role: 'group', 'aria-label': 'Show improving cards' },
        ['All', ...targets.keys()].map(k => {
          const n = targets.get(k)?.length ?? next.cards.length;
          const label = k === 'All' ? 'All improvements' : k;
          return h('button', { class: 'ask-chip count-target', type: 'button', 'aria-label': label + ', ' + n + (n === 1 ? ' card' : ' cards'),
            'aria-pressed': () => String(selected() === k), onclick: () => selected.set(k) }, label, h('span', null, n));
        })) : h('strong', null, next.cards.length ? [...groups.keys()][0] + ' (' + next.cards.length + ')' : 'No immediate improvements'),
      () => detail() && h('div', { class: 'count-detail note' },
        h('strong', null, '52 − 2' + (street ? ' − ' + street : '') + ' = ' + unseen.length + ' unseen'),
        h('p', null, markedMeaning(groups.size === 1 ? [...groups.keys()][0]! : selected(), marked(), unseen.length))),
      () => markedDeck([...p.hole, ...p.board], marked(), deal),
      h('div', { class: 'ask-buttons' }, button('Deal a practice ' + nextName, () => deal(), 'primary'), saveDrill(p, selected)),
      !street ? tip('Pick a card to try it with two random cards on the flop.') : null,
    ) : box(heading('No more cards to come'), tip('The river is the fifth and last shared card. Use the best five from the seven available. You may use both, one or neither of your own cards.'), cardRow(best)),
    next ? () => {
      const n = marked().length, total = unseen.length;
      const all = hit(total, n, draws);
      return box(h('h3', null, 'Chance of seeing a marked card'),
        bar('Next card', n / total), formula('\\frac{' + n + '}{' + total + '} \\approx ' + percent(n / total)),
        draws > 1 ? [
          bar(street ? 'By the river' : 'Among the three on the flop', all, 'good'),
          tip('Count the chance of missing every time, then subtract it from 1. Each miss takes one unmarked card out of the deck.'),
          formula('1-' + Array.from({ length: draws }, (_, i) => '\\frac{' + (total - n - i) + '}{' + (total - i) + '}').join('\\cdot') + '\\approx ' + percent(all)),
        ] : tip('One draw left. Each unseen card has the same chance to land.'),
        draws <= 2 && n > 0 && n <= 12 ? tip(n + ' × ' + (draws * 2) + ' ≈ ' + n * draws * 2 + '% for ' + (draws === 2 ? 'two draws' : 'one draw')) : null,
        tip('Improving your hand doesn’t guarantee a win.'),
        button('Ask about this count', () => ask('Show me how to count the ' + n + ' cards marked for ' + (selected() === 'All' ? 'any immediate improvement' : selected()) + '. Why can this differ from my chance to win?')),
      );
    } : null,
    earlier.length ? box(h('h3', null, 'How the odds changed'),
      tip('Your expected share against one random hand, using only what you knew at each step. Preflop is an estimate.'),
      [...earlier, { stage: p, result: odds }].map(({ stage, result }) => () => {
        const e = result();
        return e ? bar(streetName(stage), e.share, stage === p ? 'good' : 'accent') : tip('Counting the flop');
      }),
      button('Ask what changed', () => ask('From my starting cards onwards, explain how each new street changed the strength of my hand.')),
    ) : null,
    opponents ? box(h('h3', null, 'Who is ahead right now?'),
      tip('Choose any two unseen cards for one rival. Divide by two because the order of their cards makes no difference.'),
      formula('\\frac{' + unseen.length + '\\times ' + (unseen.length - 1) + '}{2}=' + opponents.ways),
      bar('Behind you (' + number(opponents.ways - opponents.ahead - opponents.level) + ')', 1 - (opponents.ahead + opponents.level) / opponents.ways, 'good'),
      bar('Tied (' + number(opponents.level) + ')', opponents.level / opponents.ways),
      bar('Ahead of you (' + number(opponents.ahead) + ')', opponents.ahead / opponents.ways, 'bad'),
      opponents.kinds.length ? h('details', null, h('summary', null, 'Which hands beat mine?'),
        h('dl', { class: 'lines' }, opponents.kinds.map(([k, n]) => [h('dt', null, k), h('dd', null, n)]))) : null,
    ) : null,
    () => { const result = odds(); return result ? showdown(result) : tip('Counting possible hands'); },
    box(h('h3', null, 'How a hand unfolds'), tip('Keep your two private cards. Three shared cards arrive on the flop, one on the turn and one on the river. There is a round of betting before the flop and after each deal. The best five cards win. Equal hands split the pot.')),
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
    box(h('h3', null, 'What price am I getting?'),
      tip(initial ? 'Start with the chips you can contest and what you owe. Try changing either amount.' : 'Try a practice price. The pot includes the bet you face. A call adds your chips to match it.'),
      slider('Pot before your call', pot, 1, limit), slider('Cost to call', call, 0, limit),
      () => {
        const a = pot(), b = call(), need = price(a, b);
        return [
          bar('Share needed to break even', need),
          formula('\\frac{' + b + '}{' + a + '+' + b + '} \\approx ' + percent(need)),
          tip(b ? 'You risk ' + b + ' to finish with a pot of ' + (a + b) + '. Divide the cost by that final pot.' : 'Checking is free. You can stay in without adding chips.'),
        ];
      },
    ),
    box(h('h3', null, 'How much of the pot might I get?'),
      tip('Start with a guess. Your average share of the pot is called equity. Count wins in full and ties for your share.'),
      slider('Estimated share', guess, 0, 100, '%'),
      () => {
        const found = odds();
        return found ? button('Use ' + pct(found.share) + ' vs one random hand', () => guess.set(Math.round(found.share * 100))) : null;
      },
      () => {
        const a = pot(), b = call(), share = guess() / 100, need = price(a, b), gain = value(a, b, share);
        return [
          bar('Your estimate', share, gain >= -1e-9 ? 'good' : 'bad', need),
          tip('The line marks the break-even point. The estimate slider rounds to whole percentages.'),
          h('strong', null, Math.abs(gain) < 1e-9 ? 'Break even' : (gain > 0 ? 'Gain ' : 'Lose ') + Math.abs(gain).toFixed(2) + ' chips per hand on average'),
          formula(guess() + '\\% \\times ' + (a + b) + '-' + b + '=' + Number(gain.toFixed(2))),
          tip('Your expected chips back minus the cost now, compared with folding. Assume no more bets, side pots or fees. One hand can go either way.'),
          button('Ask about this price', () => ask('Explain the pot odds and average result for a pot of ' + a + ' chips before I call, a call of ' + b + ' and an assumed ' + guess() + '% share.')),
        ];
      },
    ),
  ];
}
