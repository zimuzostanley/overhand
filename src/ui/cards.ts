// Cards, drawn. Everything with a card in it comes from here.
import { cardName, DECK, rankMark, rankOf, suitOf, type Card } from '../core/cards.ts';
import { h } from './dom.ts';

const SUIT_PATHS = [
  'M12 2C9 7 3 10 3 15a4.500 4.500 0 0 0 8 2.800L9.500 22h5L13 17.800A4.500 4.500 0 0 0 21 15c0-5-6-8-9-13z',
  'M12 21.500C6 16.500 2.500 12.800 2.500 8.500A4.900 4.900 0 0 1 12 6.700a4.900 4.900 0 0 1 9.500 1.800c0 4.300-3.500 8-9.500 13z',
  'M12 1.500L19.500 12 12 22.500 4.500 12z',
  'M12 2a4.600 4.600 0 0 0-4 6.900A4.600 4.600 0 1 0 11 16.400L9.500 22h5L13 16.400a4.600 4.600 0 1 0 3-7.500A4.600 4.600 0 0 0 12 2z',
] as const;

export function suit(s: number): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<path d="${SUIT_PATHS[s]}"/>`;
  return svg;
}

const red = (c: Card): string => (suitOf(c) === 1 || suitOf(c) === 2 ? ' red' : '');

export const cardFace = (c: Card, cls = ''): HTMLElement => h('span', { class: `card${red(c)}${cls && ` ${cls}`}`, role: 'img', 'data-card': c, 'aria-label': cardName(c) }, h('b', null, rankMark(rankOf(c))), suit(suitOf(c)));
export const cardBack = (): HTMLElement => h('span', { class: 'card back', 'aria-hidden': 'true' });
export const cardSpace = (): HTMLElement => h('span', { class: 'card space', 'aria-hidden': 'true' });

/** Cards side by side. With `lit`, the ones that don't count fade. Those in `made` are outlined. */
export const cardRow = (cards: readonly Card[], lit?: readonly Card[], fresh = 0, made: readonly Card[] = []): HTMLElement =>
  h('span', { class: 'cards' }, cards.map((c, i) => cardFace(c, [lit && !lit.includes(c) ? 'dim' : '', made.includes(c) ? 'made' : '', fresh && i >= cards.length - fresh ? 'fresh' : ''].filter(Boolean).join(' '))));

/** All 52, a suit to a row: the cards you can see are faded, the rest carry a mark. */
export function deckGrid(seen: readonly Card[], mark: (c: Card) => 'helps' | 'hurts' | undefined, label: string): HTMLElement {
  const cell = (c: Card) => h('span', { class: ['pip', red(c).trim(), seen.includes(c) ? 'seen' : (mark(c) ?? '')].filter(Boolean).join(' ') }, h('b', null, rankMark(rankOf(c))), suit(suitOf(c)));
  return h('div', { class: 'deck', role: 'img', 'aria-label': label }, [0, 1, 2, 3].map((s) => DECK.filter((c) => suitOf(c) === s).reverse().map(cell)));
}

