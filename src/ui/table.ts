// What the table says and the buttons under it, whoever you're playing.
import { comboOf, rankName, rankOf, suitOf, type Card } from '../core/cards.ts';
import { describe, describeTwo, everyones, kicker, kindOf, score } from '../core/evaluate.ts';
import { actionDone, actionLabel, amounts, chips, sentences, wins } from '../core/explain.ts';
import { CALL, FOLD, Hand, type Action } from '../core/hand.ts';
import { equity, foldsAtATable, type Judgement } from '../core/judge.ts';
import { coming } from '../core/outs.ts';
import { PREFLOP_RANK } from '../core/strength.ts';
import { effect, h, type Child, type Signal } from './dom.ts';
import { wonBy } from './felt.ts';
import { boardOf, handAt, playerAt, YOU, type Round } from './history.ts';
import { orderList } from './order.ts';
import { iconButton } from './widgets.ts';

/** Your cards in words: what you hold now, not what you might get. */
export function holding(hand: Hand, seat = YOU, board: readonly Card[] = hand.board): string {
  const hole = hand.hole(seat);
  if (!board.length) return describeTwo(...hole);
  const all = score([...hole, ...board]);
  const text = describe(all);
  if (kindOf(all) === 0) {
    // The highest card in the middle belongs to everyone, so it's your own that counts.
    const mine = rankName(Math.max(...hole.map(rankOf)));
    return `${board.length < 5 ? 'nothing yet' : 'nothing'}, just ${/^[ae]/.test(mine) ? 'an' : 'a'} ${mine}`;
  }
  return everyones(all, hole) ? `${text}, but it’s in the middle, so everyone has it` : text;
}

/** What it costs to go on. */
export const priceLine = (hand: Hand): string => (hand.toCall ? `Pay ${hand.toCall} to stay in, or fold.` : 'Nobody has bet, so you can check for free, or bet.');

/** The suit you're one short of. */
function suitName(hand: Hand): string {
  const all = [...hand.hole(YOU), ...hand.board].map(suitOf);
  return ['spade', 'heart', 'diamond', 'club'][[0, 1, 2, 3].find((s) => all.filter((x) => x === s).length === 4) ?? 0] as string;
}

/** How two cards compare with every other start. */
export function startLine(hand: Hand, j: Judgement | undefined): string {
  const rank = PREFLOP_RANK[comboOf(...hand.hole(YOU))] as number;
  if (hand.live === 2 && hand.toCall && foldsAtATable(hand)) return 'Too weak to pay a raise for.';
  if (hand.live > 2) {
    if (!hand.toCall) return 'It costs nothing to see the next three cards.';
    if (foldsAtATable(hand)) return rank > 0.5 ? 'Fine one-on-one, but too weak with this many players.' : 'Weak cards.';
    if (!j) return '\u00a0';
    return j.best === FOLD ? 'Borderline with this many players.' : 'Good enough to play, even with this many players.';
  }
  const word = rank > 0.68 ? 'A good start' : rank > 0.4 ? 'So-so' : 'Weak cards';
  const tenth = Math.round(rank * 10);
  if (rank > 0.88 && !(hand.size > 2 && hand.toCall && foldsAtATable(hand))) return 'A great start, one of the best there is.';
  return `${word}: ${tenth <= 0 ? 'about as bad as it gets' : `better than ${Math.min(8, tenth)} in 10 of the cards you could get`}.`;
}

/** The hand told back, a line for each thing that happened. */
export function story(r: Round): string[] {
  const hand = new Hand(r.start);
  const lines: string[] = [];
  for (const a of r.actions) {
    const { street, toAct } = hand;
    lines.push(actionDone(hand, a, toAct === YOU ? undefined : playerAt(r, toAct).name));
    hand.act(a);
    if (hand.street !== street && !hand.over) lines.push(['', 'The flop is dealt', 'The turn is dealt', 'The river is dealt'][hand.street] as string);
  }
  return lines;
}

/** Who won and what with, and nothing about how well you played. */
export function outcome(r: Round): string {
  const hand = handAt(r);
  const scores = hand.showdown ? hand.scores() : undefined;
  const main = hand.pots(scores)[0]?.winners ?? [];
  const w = main[0] as number;
  const name = (i: number) => (i === YOU ? 'You' : playerAt(r, i).name);
  const withWhat = scores ? ` with ${describe(scores[w] as number)}` : hand.size > 2 ? '. Everyone else folded' : `. ${hand.folded[YOU] ? 'You' : name(1)} folded`;
  if (main.length > 1) return sentences(`${main.map(name).join(' and ')} share the pot${withWhat}`);
  return sentences(`${name(w)} ${w === YOU ? 'win' : 'wins'} ${wonBy(hand, w)}${withWhat}`);
}

/** What the losers held, which side card settled it, and any side pot. */
export function details(r: Round): string[] {
  const hand = handAt(r);
  if (!hand.showdown) return [];
  const scores = hand.scores();
  const pots = hand.pots(scores);
  const name = (i: number) => (i === YOU ? 'You' : playerAt(r, i).name);
  const [main, ...side] = pots;
  const best = scores[main?.winners[0] as number] as number;
  const out = scores.flatMap((s, i) => {
    if (s < 0 || main?.winners.includes(i)) return [];
    const by = kicker(best, s);
    return [by ? `${name(i)} had the same, but ${main?.winners[0] === YOU ? 'your' : `${name(main?.winners[0] as number)}’s`} ${by} wins.` : `${name(i)} had ${kindOf(s) ? describe(s) : `nothing, just ${describe(s)}`}.`];
  });
  for (const p of side) out.push(`${p.winners.map(name).join(' and ')} also won ${p.amount} in a side pot, from bets that players with fewer chips couldn’t match.`);
  return out.map(sentences);
}

/** How much to bet, in place of the three buttons. Tapping one bets it. */
export function sizer(hand: Hand, done: (a: Action) => void, back: () => void, disabled: () => boolean = () => false): Child {
  return h('div', { class: 'acts sizer' }, iconButton('back', 'Back', back), amounts(hand).map(([name, n]) => h('button', { type: 'button', class: 'act', disabled, onclick: () => done(n) }, h('b', null, name), h('small', null, hand.high ? `to ${n}` : chips(n)))));
}

const chanceNow = (now: Hand, board: readonly Card[]): Child => {
  const holes = now.stacks.flatMap((_, i) => (now.folded[i] ? [] : [now.hole(i)]));
  const x = equity(holes, board);
  return h('div', { class: 'odds' }, h('div', { class: 'odds-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${x * 100}%` })), h('p', null, x === 0 ? 'Nothing can save you now.' : x === 1 ? 'You can’t lose from here.' : `From here, you ${wins(x)}.`));
};

/** Everyone's all in: what each has as the cards come. */
export function watching(r: Round, n: number): Child {
  const now = handAt(r);
  const board = boardOf(r).slice(0, n);
  return h('div', { class: 'stack' }, h('h2', null, 'All in. Cards up!'), now.stacks.map((_, i) => (now.folded[i] ? null : h('p', null, sentences(`${i === YOU ? 'You have' : `${playerAt(r, i).name} has`} ${holding(now, i, board)}.`)))), now.folded[YOU] ? null : chanceNow(now, board));
}

/** What beats what, with your row marked. */
export function ranking(now: Hand, board: readonly Card[], close: () => void): Child {
  const yours = now.folded[YOU] ? undefined : [...now.hole(YOU), ...board];
  const all = yours && score(yours);
  const where = all === undefined ? null : kindOf(all) ? `You have ${describe(all)}.` : `You don’t have a pair${board.length < 5 ? ' yet' : ''}, so you’re on the bottom row.`;
  return h('div', { class: 'stack' }, h('div', { class: 'bar-line' }, h('h2', null, 'What beats what'), iconButton('close', 'Close', close)), where && h('p', null, where), orderList(yours));
}

/** Opens or shuts that list, with your row in view. */
export function flipRanking(open: Signal<boolean>): void {
  open.set(!open.peek());
  if (open.peek()) requestAnimationFrame(() => document.querySelector('.order [aria-current]')?.scrollIntoView({ block: 'nearest' }));
  else document.querySelector('main')?.scrollTo({ top: 0 });
}

/** Fold, check or call, bet or raise. */
export function acts(now: Hand, disabled: () => boolean, choose: (a: Action) => void, raise: () => void): Child {
  const button = (label: string, means: string, go: () => void) => h('button', { type: 'button', class: 'act', disabled, onclick: go }, h('b', null, label), h('small', null, means));
  return h(
    'div',
    { class: 'acts' },
    now.toCall ? button('Fold', 'give up', () => choose(FOLD)) : null,
    button(actionLabel(now, CALL), now.toCall ? 'stay in' : 'free', () => choose(CALL)),
    now.canRaise ? button(now.high ? 'Raise' : 'Bet', now.high ? 'bet more' : 'make them pay', raise) : null,
  );
}

/** One more card makes something big. */
export function drawLine(now: Hand): Child {
  const draw = coming(now, YOU);
  return draw ? h('p', null, draw.what === 'a flush' ? `One more ${suitName(now)} makes you a flush, and ${draw.count} are still out there.` : `${draw.count} cards would make you ${draw.what}.`) : null;
}

/** What costs something to know, since your last choice. Folds, checks and new cards are plain to see on the table. */
export function since(lines: readonly string[]): Child {
  const news = lines.slice(lines.findLastIndex((l) => l.startsWith('You ')) + 1).filter((l) => !/ (folds|checks|dealt)$/.test(l));
  return news.length ? h('p', { class: 'muted' }, `${news.join('. ')}.`) : null;
}

/** For screen readers: what happened, and what you have to choose about. */
export function yourTurn(r: Round): string {
  const now = handAt(r);
  const lines = story(r);
  return [...lines.slice(lines.findLastIndex((l) => l.startsWith('You ')) + 1), `Your turn. You have ${holding(now)}`, now.toCall ? `${now.toCall} to call` : 'You can check'].join('. ');
}

/** A second tap this soon was meant for the button that was there before. */
const DOUBLE_TAP = 300;

/** The row of buttons under the table. They're new each time, so the keyboard is kept beside them and not back at the top of the page. */
export function buttonBar(buttons: () => Child, changes: () => void): HTMLElement {
  const bar = h('div', { class: 'study-bar', tabindex: -1 }, buttons);
  let tapped = -Infinity;
  let keyed = false;
  bar.addEventListener('click', (e) => {
    keyed = e.detail === 0;
    if (!keyed && e.timeStamp - tapped < DOUBLE_TAP) e.stopPropagation();
    else tapped = e.timeStamp;
  }, true);
  effect(() => {
    changes();
    if (keyed) requestAnimationFrame(() => { if (document.activeElement === document.body) bar.focus({ preventScroll: true }); });
  });
  return bar;
}

/** Between cards when everyone is all in, and nothing's left but to watch. */
const SUSPENSE = 1300;

/** Everyone's all in: one card at a time, with the hands face up. Gives back a way to stop. */
export function runOut(dealt: Signal<number | undefined>): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const again = () => {
    timer = setTimeout(() => {
      const n = dealt.peek();
      if (n === undefined) return;
      dealt.set(n === 0 ? 3 : n < 5 ? n + 1 : undefined);
      if (n < 5) again();
    }, SUSPENSE);
  };
  again();
  return () => clearTimeout(timer);
}
