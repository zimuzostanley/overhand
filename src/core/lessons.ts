// The lessons. Every hand here is dealt and played by the real rules, and
// tests/lessons.test.ts works out every number the words claim.
import type { DrillKind } from './drills.ts';
import { CALL, FOLD, type Action } from './hand.ts';
import type { PlayerId } from './players.ts';
import type { Subject } from './why.ts';

export interface Script {
  readonly players: readonly PlayerId[];
  readonly button: number;
  /** Yours first, then each player's, then the middle. */
  readonly cards: string;
  readonly actions: readonly Action[];
  /** When not everyone starts with the same. */
  readonly stacks?: readonly number[];
}
export interface Row {
  readonly label?: string;
  readonly cards: string;
  /** The cards that count; the rest fade. */
  readonly lit?: string;
}
export type Show =
  /** `side` puts them next to each other. */
  | { readonly rows: readonly Row[]; readonly side?: true }
  /** The whole pack, or only some of it. */
  | { readonly whole: true | string }
  /** A bar cut into parts; the `mark`ed one stands out. */
  | { readonly split: readonly (readonly [label: string, chips: number])[]; readonly mark: number }
  /** So many out of so many. */
  | { readonly dots: { readonly of: number; readonly hit: number; readonly label: string } }
  | { readonly order: true }
  /** The deck, with what you may choose `from` left bright and what's `taken` marked. */
  | { readonly pick: { readonly from: string; readonly taken: string } }
  /** Every pair there is: a column for each number. */
  | { readonly pairs: true }
  /** Every two numbers there are, with one couple marked. */
  | { readonly couples: readonly [string, string] }
  /** Every straight there is. */
  | { readonly ladder: true }
  /** 10,000 deals, with the ones that make this kind of hand marked, beside the kind it only just beats. */
  | { readonly square: number }
  | { readonly dealing: true }
  | { readonly chart: true }
  | { readonly run: true }
  | { readonly facts: readonly (readonly [string, string])[] }
  | { readonly deck: { readonly yours: string; readonly middle: string; readonly good: string } }
  | { readonly table: Script; readonly at: number; readonly read?: number; readonly point?: Point }
  | { readonly drill: DrillKind };
/** What the words are about, outlined: seats (0 is you), or a part of the table. */
export type Point = readonly (number | 'middle')[] | 'pot' | 'middle' | 'dealer';
/** One small idea: a few words that name it, a sentence or two, and a picture of it. */
export interface Step {
  /** Left out only where the answer to a question takes its place. */
  readonly head?: string;
  readonly say: string;
  /** Leave out to keep what the step before showed. */
  readonly show?: Show;
  /** What there's more to say about: how rare it is, and where it came from. */
  readonly more?: Subject;
  readonly turn?: { readonly ask: string; readonly options: readonly string[]; readonly right: number; readonly nudge: string };
}
export interface Lesson {
  readonly id: string;
  readonly title: string;
  readonly about: string;
  readonly part: 'The game' | 'Thinking it through' | 'Playing people' | 'Where it comes from';
  readonly steps: readonly Step[];
}

/** You're on the button with ace-jack. */
export const FIRST_HAND: Script = {
  players: ['robin', 'noor', 'kit'],
  button: 0,
  cards: 'Ah Js 9c 8c Kd 4d 7s 2s Jd 8h 4c 2h 5d',
  actions: [FOLD, 6, CALL, FOLD, CALL, 8, CALL, CALL, 20, CALL, CALL, CALL],
};
/** The same hand, but nobody stays to see it. */
export const ALL_FOLD: Script = { ...FIRST_HAND, actions: [FOLD, 6, FOLD, FOLD] };
/** Three players all in for different amounts, and the shortest wins. */
export const SHORT_STACK: Script = {
  players: ['robin', 'kit'],
  button: 0,
  stacks: [40, 100, 100],
  cards: 'As Ad Kh Kc Qs Qd 9c 7d 4s 2h 3c',
  actions: [40, 100, CALL],
};
/** The same bets from a careful player and from a wild one. */
const pressure = (who: PlayerId): Script => ({
  players: [who],
  button: 1,
  cards: 'Tc Td Ah Kh 9s 6d 2c Jc 3h',
  actions: [6, CALL, CALL, 8, CALL, CALL, 20, CALL, CALL, 60],
});
export const CAREFUL = pressure('noor');
export const WILD = pressure('kit');
export const LAST_TO_ACT: Script = {
  players: ['noor', 'alex', 'robin'],
  button: 0,
  cards: 'Kc 9c Qd Td 6h 5h As 3s 9h 7d 2s Jc 4h',
  actions: [CALL, 8, FOLD, CALL, CALL, CALL, CALL],
};

export const LESSONS: readonly Lesson[] = [
  {
    id: 'cards',
    title: 'Cards and hands',
    about: 'What’s in the deck, and what you’re trying to make',
    part: 'The game',
    steps: [
      { show: { rows: [{ label: 'The seven of hearts', cards: '7h' }] }, head: 'A card is two things', say: 'A number and a shape. This one is a seven, and its shape is a heart.' },
      { show: { rows: [{ label: 'Spades', cards: 'As' }, { label: 'Hearts', cards: 'Ah' }, { label: 'Diamonds', cards: 'Ad' }, { label: 'Clubs', cards: 'Ac' }], side: true }, head: 'There are four shapes', say: 'They’re called suits. No suit is better than another.' },
      { show: { rows: [{ label: 'Lowest', cards: '2h 3h 4h 5h 6h' }, { cards: '7h 8h 9h Th' }, { cards: 'Jh Qh Kh Ah' , label: 'Highest' }] }, head: 'Two is low, ace is high', say: 'After ten come the jack, the queen, the king and the ace. The ace is the best card.' },
      { show: { whole: true }, head: 'This is the whole deck', say: 'Thirteen cards in each suit, and four suits. That’s 52 cards, all different.', more: 'deck' },
      { show: { rows: [{ label: 'Pair', cards: 'Ks Kd 9h 7c 4s', lit: 'Ks Kd' }] }, head: 'A hand is five cards', say: 'You want them to match. Two of the same number is a pair.', more: 1 },
      { show: { rows: [{ label: 'Two pair', cards: 'Js Jd 4h 4c As', lit: 'Js Jd 4h 4c' }] }, head: 'Two pairs are better than one', say: 'Two jacks and two fours. From here on, each new hand beats the one before.', more: 2 },
      { show: { rows: [{ label: 'Three of a kind', cards: '8s 8d 8h Kc 5s', lit: '8s 8d 8h' }] }, head: 'Three the same', say: 'Three eights. The other two cards don’t match anything.', more: 3 },
      { show: { rows: [{ label: 'Straight', cards: '9s 8d 7d 6c 5h' }] }, head: 'Five in a row', say: 'Nine, eight, seven, six, five. That’s a straight. The suits don’t matter.', more: 4 },
      { show: { rows: [{ label: 'The highest straight', cards: 'Ah Kc Qd Js Th' }, { label: 'The lowest straight', cards: '5c 4d 3s 2h As' }] }, head: 'The ace fits at both ends', say: 'It’s the highest card. But in a straight it can also be a one, just below the two.' },
      { show: { rows: [{ label: 'Flush', cards: 'Kh Jh 8h 5h 3h' }] }, head: 'Five of one suit', say: 'All hearts. That’s a flush. They don’t have to be in a row.', more: 5 },
      { show: { rows: [{ label: 'Full house', cards: 'Ts Td Th 6c 6s' }] }, head: 'Three and two', say: 'Three of one number and two of another is called a full house.', more: 6 },
      { show: { rows: [{ label: 'Four of a kind', cards: '7s 7d 7h 7c Qs', lit: '7s 7d 7h 7c' }] }, head: 'All four', say: 'Every seven in the deck. There can’t be a fifth.', more: 7 },
      { show: { rows: [{ label: 'Straight flush', cards: '9c 8c 7c 6c 5c' }] }, head: 'Both at once', say: 'In a row and all one suit. This is the best hand there is, and you may never see one.', more: 8 },
      { show: { rows: [{ label: 'High card', cards: 'Ah Qc 9d 6s 3h', lit: 'Ah' }] }, head: 'And sometimes, nothing', say: 'Nothing matches here. Then all you have is your highest card.', more: 0 },
    ],
  },
  {
    id: 'order',
    title: 'What beats what',
    about: 'The order, and why it’s that way',
    part: 'The game',
    steps: [
      { show: { order: true }, head: 'The rarer hand wins', say: 'Here are all nine, best at the top. The harder a hand is to get, the more it beats. That’s the whole idea.' },
      { show: { dealing: true }, head: 'See for yourself', say: 'Deal a few thousand hands and watch which kinds turn up.' },
      { show: { rows: [{ label: 'High card: 50 in 100', cards: 'Ah Qc 9d 6s 3h', lit: 'Ah' }, { label: 'Pair: 42 in 100', cards: 'Ks Kd 9h 7c 4s', lit: 'Ks Kd' }] }, head: 'Most hands are nothing much', say: 'So don’t wait for something amazing. Often one pair is enough to win.' },
      {
        show: { rows: [{ label: 'First', cards: 'Ts Td Th 6c 6s' }, { label: 'Second', cards: 'Ac Qc 9c 5c 2c' }] },
        say: 'A full house is harder to get than a flush, so it wins. The ace doesn’t change that.',
        more: 6,
        turn: { ask: 'A full house or a flush. Which wins?', options: ['First', 'Second'], right: 0, nudge: 'Five of one suit turns up more often than three of one number with two of another.' },
      },
      {
        show: { rows: [{ label: 'First', cards: 'Ks Kd 7h 4c 2s' }, { label: 'Second', cards: '9s 9d Ah Qc Js' }] },
        say: 'Kings are higher than nines. When both have a pair, you compare the pairs first.',
        turn: { ask: 'Both have one pair. Who wins?', options: ['First', 'Second'], right: 0, nudge: 'The ace is high, but it isn’t part of the pair.' },
      },
      { show: { rows: [{ label: 'Wins with the ace', cards: 'Ks Kd Ah 7c 4s', lit: 'Ks Kd Ah' }, { label: 'Loses with the queen', cards: 'Kh Kc Qd Js 9s', lit: 'Kh Kc Qd' }] }, head: 'The same pair?', say: 'Then look at the highest card beside it. That card is called the kicker.' },
      { show: { order: true }, head: 'Don’t memorise this', say: 'The list is one tap away while you play. You’ll soon stop needing it.' },
    ],
  },
  {
    id: 'hand',
    title: 'How a hand goes',
    about: 'One hand from the deal to the end',
    part: 'The game',
    steps: [
      { show: { table: FIRST_HAND, at: 0, point: [0] }, head: 'You get two cards', say: 'Only you can see them. The others get two each as well.' },
      { show: { table: FIRST_HAND, at: 0, point: 'pot' }, head: 'You’re playing for the pot', say: 'All the chips people bet go into one pile, called the pot. Whoever wins the hand takes it.' },
      { show: { table: FIRST_HAND, at: 0, point: [1, 2] }, head: 'Two players must pay first', say: 'Robin puts in 1 and Noor puts in 2. These are the blinds. They make sure there’s always something to win.' },
      { show: { table: FIRST_HAND, at: 0, point: 'dealer' }, head: 'D is for dealer', say: 'The D moves one seat to the left every hand. The blinds move with it, so everyone pays them in turn.' },
      { show: { facts: [['Fold', 'give up'], ['Call', 'match the bet'], ['Raise', 'bet more']] }, head: 'Three choices', say: 'When it’s your turn, you do one of these.' },
      { show: { table: FIRST_HAND, at: 1, point: [3] }, head: 'Kit folds', say: 'The bet to match is 2. Kit doesn’t like the cards and gives them up. That costs nothing.' },
      {
        show: { table: FIRST_HAND, at: 2, point: [0] },
        say: 'Now anyone who wants to stay must put in 6 too. When your cards are good, make people pay.',
        turn: { ask: 'You have an ace and a jack: a strong start. What do you do?', options: ['Fold', 'Call 2', 'Raise to 6'], right: 2, nudge: 'You can, but these cards are better than most. Make the others pay to stay.' },
      },
      { show: { table: FIRST_HAND, at: 4, point: 'middle' }, head: 'Three cards for everyone', say: 'Robin calls and Noor folds. Now three cards go in the middle. Everyone can use them. This is the flop.' },
      { show: { rows: [{ label: 'Yours', cards: 'Ah Js', lit: 'Js' }, { label: 'In the middle', cards: 'Jd 8h 4c', lit: 'Jd' }] }, head: 'You have a pair of jacks', say: 'One jack is yours and the other is in the middle. Together they’re a pair.' },
      { show: { table: FIRST_HAND, at: 5, point: [1] }, head: 'Robin checks', say: 'There’s a new round of betting. Nobody has bet yet, so Robin can stay in for free. That’s called a check.' },
      { show: { table: FIRST_HAND, at: 7, point: 'middle' }, head: 'You bet, and a fourth card comes', say: 'You bet 8 and Robin calls. The fourth card is called the turn.' },
      { show: { table: FIRST_HAND, at: 10, point: 'middle' }, head: 'You bet again, and the last card comes', say: 'You bet 20 and Robin calls. The fifth card is called the river.' },
      { show: { table: FIRST_HAND, at: 12, point: [0, 1] }, head: 'Show your cards', say: 'You both check, so the best hand wins. Your jacks beat Robin’s eights, and the pot of 70 is yours.' },
      { show: { table: ALL_FOLD, at: 4, point: [0] }, head: 'Or everyone folds', say: 'If everybody else gives up, you win without showing your cards. So even bad cards can win.' },
      { show: { facts: [['Smallest bet', 'the big blind'], ['Biggest bet', 'all you have']] }, head: 'How much can you bet?', say: 'The big blind is the 2 that Noor paid. If you raise, go up by at least as much as the last bet or raise did.' },
    ],
  },
  {
    id: 'seven',
    title: 'Best five of seven',
    about: 'Reading your hand, and who wins',
    part: 'The game',
    steps: [
      { show: { rows: [{ label: 'Yours', cards: 'Ah 9h' }, { label: 'In the middle', cards: 'Kh 9d 6h 2h Qs' }] }, head: 'Seven cards, but only five count', say: 'Two are yours and five are in the middle. Your hand is the best five of them.' },
      { show: { rows: [{ label: 'Yours', cards: 'Ah 9h', lit: 'Ah 9h' }, { label: 'In the middle', cards: 'Kh 9d 6h 2h Qs', lit: 'Kh 6h 2h' }] }, head: 'Here it’s five hearts', say: 'That’s a flush. You also have two nines, but a flush is better, so the pair doesn’t matter.' },
      {
        show: { rows: [{ label: 'Yours', cards: 'Ac 3d' }, { label: 'Theirs', cards: 'Ad Jc' }, { label: 'In the middle', cards: 'As Kd Qh 8c 5s' }] },
        say: 'You both have two aces, a king and a queen. Their fifth card is a jack. Yours is only an eight.',
        turn: { ask: 'You both have a pair of aces. Who wins?', options: ['You', 'They do', 'You share it'], right: 1, nudge: 'Count out all five: two aces, king, queen, and then one more card each.' },
      },
      {
        show: { rows: [{ label: 'Yours', cards: 'Ac 3d' }, { label: 'Theirs', cards: 'Ad 7c' }, { label: 'In the middle', cards: 'As Kd Qh Jc 5s' }] },
        say: 'Two aces, king, queen, jack: that’s five cards for both of you. The three and the seven don’t count.',
        turn: { ask: 'And now, with a jack in the middle?', options: ['You', 'They do', 'You share it'], right: 2, nudge: 'Only five cards count. Is the seven one of them?' },
      },
      { show: { drill: 'winner' }, say: 'Try a few. Keep going until it feels easy.' },
      { show: { table: FIRST_HAND, at: 12 }, head: 'You know the rules', say: 'Go and play some hands. The other lessons make more sense once you have.' },
    ],
  },
  {
    id: 'start',
    title: 'Which cards to play',
    about: 'Your first decision, and the most common one',
    part: 'Thinking it through',
    steps: [
      { show: { chart: true }, head: 'Every two cards you can get', say: 'The darker the square, the more often it wins. Tap one to see. T means ten.' },
      { show: { rows: [{ label: 'Wins 85 times in 100', cards: 'As Ah' }, { label: 'Wins 35 times in 100', cards: '7d 2c' }] }, head: 'No cards are certain', say: 'Two aces are the best start. Seven-two is one of the worst. Yet against one random hand, both win some and lose some.' },
      { show: { facts: [['Against 1 player', '85%'], ['Against 5 players', '49%']] }, head: 'More players, more ways to lose', say: 'This is how often two aces win. So when your cards are great, raise. Some players will fold.' },
      { show: { rows: [{ label: 'Same suit', cards: 'Kh 9h' }, { label: 'Next to each other', cards: '9s 8d' }] }, head: 'Cards that work together', say: 'Two of one suit can grow into a flush. Two in a row can grow into a straight.' },
      { show: { facts: [['King-nine, one suit', '60%'], ['King-nine, two suits', '58%']] }, head: 'But one suit helps only a little', say: 'This is how often they win against one random hand. Don’t play bad cards just because the suits match.' },
      { show: { dots: { of: 4, hit: 1, label: 'Play about one hand in four' } }, head: 'Fold most of the time', say: 'That’s right for a table of six. Beginners lose most of their chips by paying to see more with bad cards.' },
    ],
  },
  {
    id: 'position',
    title: 'Why acting last helps',
    about: 'The seat matters as much as the cards',
    part: 'Thinking it through',
    steps: [
      { show: { table: LAST_TO_ACT, at: 0, point: 'dealer' }, head: 'The D goes last', say: 'Once the flop is out, the player with the D goes last in every round. Here that’s you.' },
      { show: { table: LAST_TO_ACT, at: 5, point: [2] }, head: 'The others have to go first', say: 'You raised, and Alex and Robin called. Now the flop is out, and Alex must choose without knowing what you’ll do.' },
      { show: { table: LAST_TO_ACT, at: 7, point: [2, 3] }, head: 'You get to see it all', say: 'They both checked. They probably don’t love this flop, and you know that before you choose.' },
      { show: { facts: [['Bet', 'they may fold'], ['Check', 'a free card']] }, head: 'Both choices are good', say: 'If you bet, they might give up. If you check, you see the next card without paying.' },
      { show: { facts: [['Going last', 'play more'], ['Going first', 'play less']] }, head: 'So look at your seat', say: 'King-nine was worth playing with the D. If you went first at a full table, you’d fold it.' },
    ],
  },
  {
    id: 'outs',
    title: 'Counting your chances',
    about: 'How likely is the card you need?',
    part: 'Thinking it through',
    steps: [
      { show: { deck: { yours: 'Ah 7h', middle: 'Kh 9h 2c', good: '' } }, head: 'You need one more heart', say: 'You have four, and five make a flush. The faded cards are already out. The next card is one of the other 47.' },
      { show: { deck: { yours: 'Ah 7h', middle: 'Kh 9h 2c', good: 'Qh Jh Th 8h 6h 5h 4h 3h 2h' } }, head: 'Nine cards help you', say: 'There are 13 hearts and you can see four, so nine are left. Cards that help you are called outs.' },
      { show: { dots: { of: 47, hit: 9, label: '9 out of 47 is 19%' } }, head: 'About one time in five', say: 'So most of the time, the next card won’t be a heart.' },
      { show: { facts: [['9 outs, doubled', '18%'], ['The real answer', '19%']] }, head: 'The shortcut: double it', say: 'Count your outs and double them. That’s your chance with the next card, near enough.' },
      { show: { facts: [['9 outs, times four', '36%'], ['The real answer', '35%']] }, head: 'Two cards to come? Times four', say: 'After the flop there are still two cards to come. That’s two tries, so multiply by four.' },
      {
        show: { deck: { yours: '9c 8d', middle: '7h 6s 2c', good: '' } },
        say: 'Any ten or any five. There are four of each, so eight outs. Doubled, that’s about 16%.',
        turn: { ask: 'Nine, eight, seven, six. How many cards make a straight?', options: ['4', '8', '9'], right: 1, nudge: 'It can grow at either end. What goes above the nine, and what goes below the six?' },
      },
      {
        show: { deck: { yours: '9c 8d', middle: '6h 5s Kc', good: '' } },
        say: 'Only a seven fills the gap, and there are four. That’s half the chance you had before.',
        turn: { ask: 'And nine, eight, six, five?', options: ['4', '8', '9'], right: 0, nudge: 'There’s one gap. Which number fills it?' },
      },
      { show: { drill: 'outs' }, say: 'Practise a few. Count, don’t guess.' },
      { show: { deck: { yours: '9c 8d', middle: '7h 6h 2c', good: 'Ts Td Tc 5s 5d 5c' } }, head: 'Watch out for trap cards', say: 'The ten and five of hearts make your straight too. But they’d put three hearts in the middle, and someone else may get a flush.' },
    ],
  },
  {
    id: 'price',
    title: 'Is it worth the price?',
    about: 'When to call, and when to let go',
    part: 'Thinking it through',
    steps: [
      { show: { rows: [{ label: 'Yours', cards: 'Ah 7h' }, { label: 'In the middle', cards: 'Kh 9h 2c 4s' }] }, head: 'Should you pay for one more card?', say: 'You need a heart. There’s 60 in the pot, and someone bets 20.' },
      { show: { split: [['Pot', 60], ['Their bet', 20], ['You pay', 20]], mark: 2 }, head: 'You’d pay a fifth of the pot', say: 'If you call, the pot is 100, and 20 of it came from you. So you need to win one time in five. That’s called the pot odds.' },
      { show: { dots: { of: 46, hit: 9, label: '9 hearts in 46 cards' } }, head: 'And you win about one in five', say: 'So the price is fair. You can call.' },
      { show: { facts: [['Miss 4 times', '−80'], ['Hit once', '+80']] }, head: 'Missing is part of it', say: 'Call five times and you usually miss four. The one time you hit pays it all back.' },
      {
        show: { rows: [{ label: 'Yours', cards: 'Ah 7h' }, { label: 'In the middle', cards: 'Kh 9h 2c 4s' }] },
        say: 'You’d pay 60 of a final pot of 180. That’s a third, but you only win a fifth of the time. Too expensive.',
        turn: { ask: 'Same cards, same 60 in the pot, but now they bet 60. Call or fold?', options: ['Call', 'Fold'], right: 1, nudge: 'You’d pay 60 and the pot would be 180. How often would you need to win?' },
      },
      { show: { facts: [['Already in the pot', 'forget it'], ['This bet', 'think about it']] }, head: 'What you paid is gone', say: 'Those chips belong to the pot now. “I’ve paid too much to fold” is how people lose even more.' },
      { show: { facts: [['The pot if you call', '120'], ['If a heart comes', 'maybe 40 more']] }, head: 'A good card can win you more', say: 'Now they bet 30. You need 25% and have 20%. But if they’d pay you 40 more when a heart comes, you can call.' },
      { show: { drill: 'price' }, say: 'Practise a few. Divide what you pay by the pot after you’ve paid.' },
      { show: { facts: [['They bet ¼ of the pot', '17%'], ['Half the pot', '25%'], ['All of the pot', '33%']] }, head: 'Three to remember', say: 'This is how often you need to win to make a call worth it.' },
    ],
  },
  {
    id: 'reads',
    title: 'What could they have?',
    about: 'Every bet tells you something',
    part: 'Playing people',
    steps: [
      { show: { table: CAREFUL, at: 0, read: 1, point: [1] }, head: 'Think of a list, not one hand', say: 'You can’t know what Noor has. But you can think of everything it could be, and cross things off.' },
      { show: { table: CAREFUL, at: 1, read: 1, point: [1] }, head: 'Noor raises', say: 'Noor is careful and doesn’t often raise with bad cards. So most weak hands come off the list.' },
      { show: { table: CAREFUL, at: 4, read: 1, point: [1] }, head: 'Noor bets 8', say: 'Noor probably has a pair. But your tens are higher than every card in the middle, so you’re usually ahead. You call.' },
      { show: { table: CAREFUL, at: 7, read: 1, point: [1] }, head: 'Noor bets again', say: 'A jack came, and Noor bets 20. Careful players don’t often bet twice with nothing. More of the list beats you now.' },
      { show: { table: CAREFUL, at: 10, read: 1, point: [1] }, head: 'Then Noor bets 60', say: 'Your tens haven’t changed, but the list has. Noor now beats you more often than not.' },
      { show: { table: WILD, at: 10, read: 1, point: [1] }, head: 'What if it’s Kit?', say: 'Same cards, same bets. But Kit bets with anything, so about four in ten of these hands are nothing at all.' },
      { show: { facts: [['Rarely bets', 'believe it'], ['Always bets', 'doubt it']] }, head: 'So watch how people play', say: 'Even when you’ve folded. At the table here, tap a player to see their style.' },
    ],
  },
  {
    id: 'ways',
    title: 'Counting their cards',
    about: 'Some hands are more likely than others',
    part: 'Playing people',
    steps: [
      { show: { rows: ['As Ah', 'As Ad', 'As Ac', 'Ah Ad', 'Ah Ac', 'Ad Ac'].map((cards) => ({ cards })), side: true }, head: 'Two aces can come six ways', say: 'There are four aces in the deck. These are all the ways to hold two of them.' },
      { show: { pick: { from: 'As Ah Ad Ac Ks Kh Kd Kc', taken: '' } }, head: 'Ace-king can come 16 ways', say: 'Any of four aces can go with any of four kings. Four times four is 16.' },
      { show: { facts: [['Two aces', '6 ways'], ['Ace-king', '16 ways']] }, head: 'More ways means more likely', say: 'So before you see any cards, someone has ace-king nearly three times as often as two aces.' },
      {
        show: { rows: [{ label: 'Yours', cards: 'Ad Qc', lit: 'Ad' }] },
        say: 'You have one ace, so only three are left. You can choose two of those three ways.',
        turn: { ask: 'You hold an ace. How many ways can someone else have two aces?', options: ['6', '3', '1'], right: 1, nudge: 'Three aces are left. Leave out one at a time, and see which two stay.' },
      },
      { show: { rows: [{ label: 'In the middle', cards: 'Kh 8c 3s' }] }, head: 'Three the same? Nine ways', say: 'For three kings they need two of the three kings left: three ways. Eights and threes are the same, so nine.' },
      { show: { facts: [['Three of a kind', '9 ways'], ['A pair of kings', '36 ways']] }, head: 'A pair is far more common', say: 'Just count a king with an ace, a queen or a jack. Three kings times four is 12 ways each, so 36.' },
      { show: { drill: 'ways' }, say: 'Practise a few. First count what’s left of each card.' },
      { show: { facts: [['Hands that beat you', '9 ways'], ['Hands you beat', '6 ways']] }, head: 'Then look at the price', say: 'You win 6 times in 15, which is 40%. If they bet the whole pot you need 33%, so you call.' },
    ],
  },
  {
    id: 'bet',
    title: 'Two reasons to bet',
    about: 'What bluffing is really for',
    part: 'Playing people',
    steps: [
      { show: { facts: [['A worse hand', 'might call'], ['A better hand', 'might fold']] }, head: 'Why bet at all?', say: 'There are only two good reasons. If neither one fits, don’t bet.' },
      { show: { rows: [{ label: 'Yours', cards: 'As Kd', lit: 'As Kd' }, { label: 'In the middle', cards: 'Kh 8c 3s 6d 2h', lit: 'Kh' }] }, head: 'Reason one: to get paid', say: 'You have a pair of kings. Someone with a smaller pair may call. If you don’t bet, you win less.' },
      { show: { rows: [{ label: 'Yours', cards: 'Qs Js' }, { label: 'In the middle', cards: 'Ts 9s 4d 2c 3h' }] }, head: 'Reason two: a bluff', say: 'You have nothing. If you check, you’ll almost surely lose. If you bet, a better hand might fold.' },
      {
        show: { facts: [['The pot', '60'], ['Your bluff', '30']] },
        say: 'Fail twice and you lose 60. Work once and you win 60. So a bluff can fail most of the time and still be right.',
        turn: { ask: 'How often must they fold for you to break even?', options: ['1 time in 3', '1 time in 2', '2 times in 3'], right: 0, nudge: 'Say you try three times. What do you lose when it fails, and what do you win when it works?' },
      },
      { show: { rows: [{ label: 'Yours', cards: '8s 7s', lit: '8s' }, { label: 'In the middle', cards: 'Kh 8c 3s Qd 2h', lit: '8c' }] }, head: 'When neither reason fits', say: 'You have a pair of eights. If you bet, worse hands fold, and kings and queens call. So just check.' },
      { show: { facts: [['Gives up easily', 'bluff'], ['Never folds', 'don’t']] }, head: 'Choose who you bluff', say: 'A bluff only works if they can fold. Robin hardly ever does, so don’t bluff Robin.' },
      { show: { rows: [{ label: 'Yours', cards: 'Qs Js' }, { label: 'In the middle', cards: 'Ts 9s 4d' }] }, head: 'Bluff while you can still improve', say: 'Here a spade makes a flush, and a king or an eight makes a straight. If they call, you still have a chance.' },
    ],
  },
  {
    id: 'size',
    title: 'How much to bet',
    about: 'You’re setting their price',
    part: 'Playing people',
    steps: [
      { show: { rows: [{ label: 'Yours', cards: 'As Kd' }, { label: 'Theirs, if only you knew', cards: '9h 8h' }, { label: 'In the middle', cards: 'Kh 4h 2c Js' }] }, head: 'You’re winning, but not safe', say: 'One more heart and they beat you. That happens 20% of the time. There’s 60 in the pot.' },
      {
        show: { facts: [['They win', '20%'], ['The pot', '60']] },
        say: 'To call 30 they need to win 25% of the time. They only win 20%. To call 10 they need just 13%, so that’s too cheap.',
        turn: { ask: 'Which bet makes calling a mistake for them?', options: ['Bet 10', 'Bet 30'], right: 1, nudge: 'They’d pay 10 for a final pot of 80. That’s 13%, and they win 20%.' },
      },
      { show: { split: [['Pot', 60], ['Your bet', 30], ['They pay', 30]], mark: 2 }, head: 'You don’t need them to fold', say: 'They pay a quarter of the pot but win only a fifth of the time. So you gain even when they call.' },
      { show: { facts: [['Few cards beat you', 'half the pot'], ['Many cards do', 'the whole pot']] }, head: 'How big?', say: 'Anything between these two is nearly always fine. The more danger, the bigger the bet.' },
      { show: { facts: [['With a good hand', 'half the pot'], ['With a bluff', 'half the pot']] }, head: 'Don’t give yourself away', say: 'Bet the same amount either way. If you only bet big with good cards, people notice.' },
    ],
  },
  {
    id: 'luck',
    title: 'Playing well and losing',
    about: 'What luck does, and for how long',
    part: 'Playing people',
    steps: [
      { show: { run: true }, head: '200 good bets in a row', say: 'You win each one 60 times in 100, and still it goes up and down. Run it a few times.' },
      { show: { dots: { of: 6, hit: 1, label: 'Behind after ten bets: 1 time in 6' } }, head: 'You can do it all right and lose', say: 'Even with good bets like those, luck can beat you for a while.' },
      { show: { facts: [['After 10 bets', '1 in 6'], ['After 100 bets', 'under 1 in 50']] }, head: 'Playing well wins slowly', say: 'This is how often you’d be behind. One evening tells you very little about how well you play.' },
      { show: { facts: [['Good choice, lost', 'good'], ['Bad choice, won', 'lucky']] }, head: 'Judge the choice, not the result', say: 'Was it right with what you knew? That’s how this app marks you. It never looks at who won.' },
      { show: { facts: [['Bet more to win it back', 'no'], ['Take a break', 'yes']] }, head: 'After a bad loss', say: 'The cards don’t owe you anything. Get a drink and sit out a hand.' },
    ],
  },
  {
    id: 'home',
    title: 'Your first home game',
    about: 'Manners, and what the films get wrong',
    part: 'Playing people',
    steps: [
      { show: { facts: [['How big are the blinds?', 'ask'], ['How much to join?', 'ask'], ['Can I buy more chips?', 'ask']] }, head: 'Three things to ask first', say: 'Nobody will mind. People ask these every time.' },
      { show: { facts: [['A night out', 'yes'], ['The rent', 'no']] }, head: 'Only bring what you can lose', say: 'Pick an amount you’d happily spend on an evening. When it’s gone, stop.' },
      { show: { facts: [['Fold on your turn', 'yes'], ['Fold early', 'no']] }, head: 'Wait for your turn', say: 'Even to fold. If you fold early, the others learn something before they choose.' },
      { show: { facts: [['“Raise to fifty”', 'yes'], ['“Call… and raise”', 'no']] }, head: 'Say it once, and mean it', say: 'People do the second one in films. At a real table, once you say “call”, you’ve called.' },
      { show: { facts: [['Chips in front of you', 'yes'], ['Chips on the pile', 'no']] }, head: 'Don’t throw chips on the pile', say: 'Put them in front of you, so everyone can count your bet.' },
      { show: { facts: [['Chips on the table', 'yes'], ['Your watch', 'no']] }, head: 'Nobody bets a car', say: 'You can only bet the chips you had on the table when the hand began.' },
      { show: { table: SHORT_STACK, at: 3, point: [0] }, head: 'All in', say: 'Can’t match a bet? Put in everything you have and stay. You had 40 here, and your aces won.' },
      { show: { split: [['Yours', 120], ['Side pot', 120]], mark: 0 }, head: 'You only win what you can match', say: 'You put in 40, so you win 40 from each of them. The rest is a side pot, just between Robin and Kit.' },
      { show: { facts: [['Shuffle, then', 'cut'], ['Start on', 'your left'], ['Each player', '2 cards']] }, head: 'When it’s your turn to deal', say: 'Shuffle, and the player on your right cuts the deck. Then deal one card at a time, twice round.' },
      { show: { facts: [['Flop', 'burn 1, deal 3'], ['Turn', 'burn 1, deal 1'], ['River', 'burn 1, deal 1']] }, head: 'Put one card aside first', say: 'Face down, each time. It’s called burning, and it’s there to stop cheating.' },
      { show: { facts: [['Last to bet or raise', 'shows first'], ['Beaten?', 'just fold']] }, head: 'Who shows their cards first?', say: 'Whoever bet or raised last on the river. If nobody did, start on the dealer’s left.' },
      { show: { facts: [['Turn up both cards', 'yes'], ['Turn up one', 'no']] }, head: 'Let the table read your hand', say: 'You may have more than you think, and someone will spot it.' },
      { show: { facts: [['Say what you folded', 'no'], ['Show someone your cards', 'no']] }, head: 'Keep it to yourself', say: 'At least until the hand is over. It’s unfair to the people still playing.' },
      { show: { facts: [['What they bet', 'watch'], ['Their face', 'ignore']] }, head: 'Forget poker faces', say: 'Bets tell you far more. And take about the same time over every choice, so you give nothing away.' },
      { show: { facts: [['Bad cards', 'fold'], ['Good cards', 'bet'], ['Never folds?', 'don’t bluff']] }, head: 'That’s enough to start', say: 'It will do well at most kitchen tables. Have fun.' },
    ],
  },
  {
    id: 'story',
    title: 'How poker began',
    about: 'Twenty cards, a steamboat and a man called Moneymaker',
    part: 'Where it comes from',
    steps: [
      { show: { facts: [['New Orleans', '1820s'], ['River steamboats', '1830s'], ['All over America', '1860s']] }, head: 'It came up the river', say: 'Poker began around New Orleans about 200 years ago. Steamboats carried it up the Mississippi, and the Civil War spread it further.' },
      { show: { rows: [{ label: 'You', cards: '7s 2d' }, { label: 'What you say you have', cards: 'As Ah' }], side: true }, head: 'A game about pretending', say: 'The name probably comes from poque, a French bluffing game. Its German cousin, pochen, means to knock or to boast.' },
      { show: { whole: 'As Ks Qs Js Ts Ah Kh Qh Jh Th Ad Kd Qd Jd Td Ac Kc Qc Jc Tc' }, head: 'The first pack had 20 cards', say: 'Tens up to aces. Four people got five each, and that was the whole pack. Then they bet.' },
      { show: { rows: [{ label: 'Four aces', cards: 'As Ah Ad Ac Kd' }] }, head: 'Some hands could never lose', say: 'Back then, nothing beat four aces. One writer even called it ungentlemanly to bet on such a sure thing.' },
      { show: { rows: [{ label: 'Four aces', cards: 'As Ah Ad Ac Kd' }, { label: 'Beats it', cards: '9h 8h 7h 6h 5h' }] }, head: 'So they changed the rules', say: 'Straights came in later, and people argued about them for years. Now almost nobody can be completely sure of winning.' },
      { show: { rows: [{ label: 'Yours', cards: 'Kh Qh' }, { label: 'Everyone’s', cards: 'Jh 8c 3d Ts 2s' }] }, head: 'Then somebody in Texas shared', say: 'Two cards each, five in the middle. Nobody knows who thought of it, but the town of Robstown says it was there.' },
      { show: { rows: [{ label: 'His cards', cards: 'Ks 7h' }, { label: 'In the middle', cards: '9s 2d 6s 8s 3h' }] }, head: 'A man called Moneymaker', say: 'That’s his real name. In 2003 he got into the world championship from a small online game, and reached the last two. Then he had this.' },
      { show: { rows: [{ label: 'Moneymaker', cards: 'Ks 7h' }, { label: 'Farha', cards: 'Qs 9h' }], side: true }, head: 'He had nothing, and bet it all', say: 'Sam Farha had a pair of nines, thought for a long time, and folded. Moneymaker went on to win. That’s poker.' },
    ],
  },
];
