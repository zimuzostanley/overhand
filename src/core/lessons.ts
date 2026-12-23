// The lessons. Every hand here is dealt and played by the real rules, and
// tests/lessons.test.ts works out every number the words claim.
import type { DrillKind } from './drills.ts';
import { CALL, FOLD, type Action } from './hand.ts';
import type { PlayerId } from './players.ts';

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
  | { readonly rows: readonly Row[] }
  | { readonly order: true }
  | { readonly dealing: true }
  | { readonly chart: true }
  | { readonly run: true }
  | { readonly facts: readonly (readonly [string, string])[] }
  | { readonly deck: { readonly yours: string; readonly middle: string; readonly good: string } }
  | { readonly table: Script; readonly at: number; readonly read?: number }
  | { readonly drill: DrillKind };
export interface Step {
  readonly say: string;
  /** Leave out to keep what the step before showed. */
  readonly show?: Show;
  readonly turn?: { readonly ask: string; readonly options: readonly string[]; readonly right: number; readonly nudge: string };
}
export interface Lesson {
  readonly id: string;
  readonly title: string;
  readonly about: string;
  readonly part: 'The game' | 'Thinking it through' | 'Playing people';
  readonly steps: readonly Step[];
}

/** You're on the button with ace-jack. */
export const FIRST_HAND: Script = {
  players: ['robin', 'noor', 'kit'],
  button: 0,
  cards: 'Ah Js 9c 8c Kd 4d 7s 2s Jd 8h 4c 2h 5d',
  actions: [FOLD, 6, CALL, FOLD, CALL, 8, CALL, CALL, 20, CALL, CALL, CALL],
};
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
    id: 'order',
    title: 'What beats what',
    about: 'The cards, and why the order is what it is',
    part: 'The game',
    steps: [
      { show: { rows: [{ cards: 'As Ks Qs Js Ts' }, { cards: '9h 8h 7h 6h 5h' }, { cards: '4d 3d 2d' }] }, say: 'A deck has 52 cards: thirteen ranks in each of four suits. The two is lowest and the ace is highest, though it can also stand in for a one: ace, two, three, four, five is a straight. No suit beats another.' },
      { show: { order: true }, say: 'A poker hand is always five cards, and there are nine kinds. One idea puts them in order: the harder a hand is to get, the more it beats.' },
      { show: { dealing: true }, say: 'See for yourself. Deal a few thousand hands of five cards and watch how often each kind turns up.' },
      { say: 'Half of all hands are nothing: just a high card. Another 42% are one pair. So most of the time nobody has much, and a single pair is worth something. Poker is mostly about that.' },
      { show: { rows: [{ label: 'Flush: five of one suit', cards: 'Kh Jh 8h 5h 3h' }, { label: 'Straight: five in a row', cards: '9s 8d 7d 6c 5s' }] }, say: 'Why does a flush beat a straight? There are 10,200 ways to be dealt a straight and only 5,108 ways to be dealt a flush. That’s the whole reason.' },
      {
        show: { rows: [{ label: 'First', cards: '9s 9d 9h 4c 4s' }, { label: 'Second', cards: 'Ac Qc Tc 6c 2c' }] },
        say: 'Three of one rank and two of another is a full house. There are 3,744 of those and 5,108 flushes, so the full house wins, even against an ace.',
        turn: { ask: 'Which is harder to get, and so wins?', options: ['First', 'Second'], right: 0, nudge: 'It’s close, but there are more ways to pick five cards of one suit than to fit three of a rank beside two of another.' },
      },
      {
        show: { rows: [{ label: 'First', cards: 'Ks Kd 7h 4c 2s' }, { label: 'Second', cards: '9s 9d Ah Qc Js' }] },
        say: 'Kings are higher than nines, so the pair of kings wins. The pair is compared first; the other cards only matter if the pairs are equal.',
        turn: { ask: 'Both have one pair. Who wins?', options: ['First', 'Second'], right: 0, nudge: 'The ace is high, but it isn’t part of the pair. Compare the pairs first.' },
      },
      { show: { rows: [{ label: 'Wins with the ace', cards: 'Ks Kd Ah 7c 4s' }, { label: 'Loses with the queen', cards: 'Kh Kc Qd Js 9s' }] }, say: 'Same pair? Then the highest card beside it decides, then the next. That side card is called a kicker, and it settles a lot of pots.' },
      { show: { order: true }, say: 'No need to memorise the list. It’s one tap away at the table, and after a few hands you won’t look.' },
    ],
  },
  {
    id: 'hand',
    title: 'How a hand goes',
    about: 'One hand from the deal to the end',
    part: 'The game',
    steps: [
      { show: { table: FIRST_HAND, at: 0 }, say: 'This is Texas hold’em, the game you’ll almost certainly be invited to. Everyone gets two cards that only they can see. Yours are at the bottom.' },
      { say: 'The D is the dealer’s spot. It moves one seat to the left every hand. The two players after it have to put chips in before looking: the small blind, 1, and the big blind, 2. Without them there’d be nothing to play for, and everyone could sit and wait for aces.' },
      { show: { table: FIRST_HAND, at: 1 }, say: 'The player after the big blind goes first. To stay in you must match the highest bet, now 2. Kit doesn’t like the cards and folds. That costs Kit nothing.' },
      {
        show: { table: FIRST_HAND, at: 2 },
        say: 'You raise to 6. Now anyone who wants to see more cards must put in 6 as well.',
        turn: { ask: 'Your turn, with an ace and a jack. That’s a strong start.', options: ['Fold', 'Call 2', 'Raise to 6'], right: 2, nudge: 'You can, but these cards are better than most. Make the others pay to stay.' },
      },
      { show: { table: FIRST_HAND, at: 4 }, say: 'Robin calls and Noor folds. Everyone left has paid the same, so the first three cards go in the middle. That’s the flop, and everyone shares it. Your jack and the one in the middle make a pair.' },
      { show: { table: FIRST_HAND, at: 5 }, say: 'A new round of bets, starting left of the dealer. Nobody has bet yet, so Robin can check: stay in and pay nothing.' },
      { show: { table: FIRST_HAND, at: 7 }, say: 'You bet 8 with your pair of jacks, and Robin calls. Then comes a fourth card, the turn.' },
      { show: { table: FIRST_HAND, at: 10 }, say: 'Robin checks, you bet 20, Robin calls. The fifth and last card is the river.' },
      { show: { table: FIRST_HAND, at: 12 }, say: 'You both check, so the cards are turned over. Each player makes the best five from their own two and the five in the middle. Your jacks beat Robin’s eights, so you win the pot of 70. Of that, 36 is profit: the other 34 was yours to begin with.' },
      { show: { facts: [['Smallest bet', 'the big blind'], ['Smallest raise', 'as big as the last'], ['Biggest', 'all you have']] }, say: 'How much can you bet? This is “no-limit”, so anything up to all your chips. The smallest bet is the big blind, and a raise must go up by at least as much as the bet or raise before it.' },
      { show: { table: SHORT_STACK, at: 3 }, say: 'If you can’t match a bet you don’t have to fold. You can go all in with what you have. But you can only win as much from each player as you put in yourself. Here you had 40, so your aces win 40 from each: a pot of 120. Robin and Kit played for the other 120 between them, in a side pot, and Robin’s kings won it.' },
      { show: { table: FIRST_HAND, at: 4 }, say: 'There are two ways to win: have the best hand at the end, or be the only one who hasn’t folded. The second way is why poker isn’t only about cards.' },
    ],
  },
  {
    id: 'seven',
    title: 'Best five of seven',
    about: 'Reading your hand, and who wins',
    part: 'The game',
    steps: [
      { show: { rows: [{ label: 'Yours', cards: 'Ah 9h' }, { label: 'In the middle', cards: 'Kh 9d 6h 2h Qs' }] }, say: 'You have seven cards to choose from: your two and the five in the middle. The best five count and the other two don’t exist.' },
      { show: { rows: [{ label: 'Yours', cards: 'Ah 9h', lit: 'Ah 9h' }, { label: 'In the middle', cards: 'Kh 9d 6h 2h Qs', lit: 'Kh 6h 2h' }] }, say: 'Here that’s five hearts, a flush. You also have a pair of nines, but it plays no part.' },
      {
        show: { rows: [{ label: 'Yours', cards: 'Ac 3d' }, { label: 'Theirs', cards: 'Ad Jc' }, { label: 'In the middle', cards: 'As Kd Qh 8c 5s' }] },
        say: 'You both have a pair of aces with the king and queen beside it. The fifth card is the jack for them and the eight for you. This is why an ace with a small card is weaker than it looks.',
        turn: { ask: 'You both have a pair of aces. Who wins?', options: ['You', 'They do', 'You share it'], right: 1, nudge: 'Lay out all five: two aces, king, queen, and then one more card each.' },
      },
      {
        show: { rows: [{ label: 'Yours', cards: 'Ac 3d' }, { label: 'Theirs', cards: 'Ad 7c' }, { label: 'In the middle', cards: 'As Kd Qh Jc 5s' }] },
        say: 'Two aces, king, queen, jack for both of you. The three and the seven don’t make the best five, so you split the pot.',
        turn: { ask: 'And now, with a jack in the middle?', options: ['You', 'They do', 'You share it'], right: 2, nudge: 'Only five cards count. Does the seven get in?' },
      },
      { show: { drill: 'winner' }, say: 'Try a few. They’re dealt at random, so keep going until it feels easy.' },
      { show: { table: FIRST_HAND, at: 12 }, say: 'That’s every rule you need. Play some hands now: the lessons after this one make far more sense once you’ve been stuck a few times.' },
    ],
  },
  {
    id: 'start',
    title: 'Which cards to play',
    about: 'Your first decision, and the most common one',
    part: 'Thinking it through',
    steps: [
      { show: { chart: true }, say: 'Every two-card start, as a grid: pairs on the diagonal, same suit above it, two suits below. The stronger the colour, the more often it wins. T is a ten. Tap one to see how it does.' },
      { say: 'Against one random hand, a pair of aces wins 85% of the time. Seven-two in two suits, about as bad as it gets, still wins 35%. No start is hopeless and none is safe. You’re choosing how often to be the favourite.' },
      { say: 'Now add players. Against five, aces drop to 49%. That’s still brilliant: one in six would be fair. But it shows why you raise with them. Fewer opponents, fewer ways to lose.' },
      { say: 'Cards that work together keep more of their value in a crowd. Two of one suit can make a flush, and neighbours can make a straight. Two suits far apart can only make pairs, and small ones.' },
      { say: 'Same suit helps less than people think: about 3 points in 100. It makes a good hand better. It doesn’t rescue a bad one.' },
      { say: 'So fold most hands. Around a table of six, playing about one in four is plenty. Folding costs nothing. Paying to look with weak cards costs a little every time, and that’s where most beginners’ chips go.' },
    ],
  },
  {
    id: 'position',
    title: 'Why acting last helps',
    about: 'The seat matters as much as the cards',
    part: 'Thinking it through',
    steps: [
      { show: { table: LAST_TO_ACT, at: 0 }, say: 'You’re the dealer here. Before the flop only the two blinds act after you. From the flop on, you act last in every round.' },
      { show: { table: LAST_TO_ACT, at: 5 }, say: 'Robin called, you raised, Noor folded, and Alex and Robin called. King-nine of clubs isn’t great, but the seat makes up for some of that.' },
      { show: { table: LAST_TO_ACT, at: 7 }, say: 'Look what you know before you choose: Alex checked and Robin checked. Neither seems to love this flop. They had to decide knowing nothing about you.' },
      { say: 'You can bet, and often they’ll fold. Or you can check too, and see the next card for free. The player who goes first never gets that choice.' },
      { say: 'So play more hands when you’re the dealer or just before, and fewer when you must act first. The same king-nine you raised here is a fold from the first seat at a full table.' },
    ],
  },
  {
    id: 'outs',
    title: 'Counting your chances',
    about: 'How likely is the card you need?',
    part: 'Thinking it through',
    steps: [
      { show: { deck: { yours: 'Ah 7h', middle: 'Kh 9h 2c', good: '' } }, say: 'You have four hearts and need a fifth. The faded cards are the five you can see. The one you’re waiting for is among the other 47, and each is equally likely.' },
      { show: { deck: { yours: 'Ah 7h', middle: 'Kh 9h 2c', good: 'Qh Jh Th 8h 6h 5h 4h 3h 2h' } }, say: 'Thirteen hearts, less the four you see, leaves nine. Cards that make your hand are called outs. Nine out of 47 is 19%, so about one time in five.' },
      { say: 'Here’s the shortcut. One card in 47 is about 2%. So count your outs and double them: nine outs, about 18%. With two cards still to come you get two tries, so multiply by four: about 36%. The exact answer is 35%.' },
      {
        show: { deck: { yours: '9c 8d', middle: '7h 6s 2c', good: '' } },
        say: 'Any ten or any five. That’s eight cards: 17% for the next one, and 31% over two.',
        turn: { ask: 'Nine, eight, seven, six. How many cards make a straight?', options: ['4', '8', '9'], right: 1, nudge: 'It can grow at either end. What fits above the nine, and what fits below the six?' },
      },
      {
        show: { deck: { yours: '9c 8d', middle: '6h 5s Kc', good: '' } },
        say: 'Only the sevens fit, so four: about 9% for the next card. A gap in the middle halves your chances. People pay to chase these far too often.',
        turn: { ask: 'And nine, eight, six, five?', options: ['4', '8', '9'], right: 0, nudge: 'There’s one gap, and only one rank fills it.' },
      },
      { show: { drill: 'outs' }, say: 'Practise a few. Count the ranks or the suit, don’t guess.' },
      { show: { deck: { yours: '9c 8d', middle: '7h 6h 2c', good: 'Ts Td Tc 5s 5d 5c' } }, say: 'One warning. Your straight has eight outs here, but the ten and the five of hearts would put three hearts in the middle. Someone holding two hearts then has a flush. Count the cards that win, not the ones that only improve you.' },
    ],
  },
  {
    id: 'price',
    title: 'Is it worth the price?',
    about: 'When to call, and when to let go',
    part: 'Thinking it through',
    steps: [
      { show: { rows: [{ label: 'Yours', cards: 'Ah 7h' }, { label: 'In the middle', cards: 'Kh 9h 2c 4s' }] }, say: 'One card to come and you need a heart. There’s 60 in the middle and someone bets 20. Should you pay? “Will I hit?” is the wrong question. You usually won’t.' },
      { say: 'Ask what you’d pay and what you’d win. You pay 20. If you call, the pot is 100: the 60, their 20 and your 20. You’re buying a fifth of the pot, so you need to win a fifth of the time: 20%.' },
      { say: 'Nine hearts out of 46 unseen cards is just under 20%. So this call is about even. Play it a hundred times and you’d lose about eighty of them, and still finish close to where you began. That’s what the right price means.' },
      {
        say: 'Now you pay 60 for a final pot of 180. That’s a third, and you win only a fifth of the time. Fold, and be glad to: on average that call would lose about 25 chips.',
        turn: { ask: 'Same cards, same 60 in the middle, but the bet is 60. Call or fold?', options: ['Call', 'Fold'], right: 1, nudge: 'You’d pay 60 and the pot would be 180. How often do you need to win?' },
      },
      { say: 'Chips you already put in don’t count. They belong to the pot now. “I’ve paid too much to fold” is the most expensive sentence in poker.' },
      { show: { drill: 'price' }, say: 'Practise a few. Your price is what you pay, over the pot after you’ve paid it.' },
      { show: { facts: [['A quarter of the pot', '17%'], ['Half the pot', '25%'], ['The whole pot', '33%']] }, say: 'At the table, three are enough. Facing a bet of a quarter of the pot you need to win 17% of the time. Half the pot, 25%. The whole pot, 33%.' },
    ],
  },
  {
    id: 'reads',
    title: 'What could they have?',
    about: 'Every bet tells you something',
    part: 'Playing people',
    steps: [
      { show: { table: CAREFUL, at: 0, read: 1 }, say: 'In films the hero knows the other player’s exact cards. Nobody can. What good players do is keep a list of everything it could be, and cross things off. At the start Noor’s list has 1,225 hands on it.' },
      { show: { table: CAREFUL, at: 1, read: 1 }, say: 'Noor raises. Noor is careful, so most weak hands come off the list. See how it moves towards pairs and high cards.' },
      { show: { table: CAREFUL, at: 4, read: 1 }, say: 'Your tens are higher than anything on this flop. Noor bets 8. Noor doesn’t often bet with nothing, so most of what’s left is a pair, and usually a smaller one than yours. You call.' },
      { show: { table: CAREFUL, at: 7, read: 1 }, say: 'A jack comes and Noor bets again, 20 this time. Bluffing twice takes nerve, and Noor doesn’t do it often. The hands that beat you are growing.' },
      { show: { table: CAREFUL, at: 10, read: 1 }, say: 'Then 60 on the river. Your hand hasn’t changed since the start, but the list has. Noor now beats you more often than not. Tens that looked great have become a hard decision.' },
      { show: { table: WILD, at: 10, read: 1 }, say: 'The same cards and the same bets, but from Kit, who bets with anything. Now nearly a third of the list is nothing at all. The bet is the same. What it means depends on who makes it.' },
      { say: 'So watch the hands you’re not in. Who folds a lot? Who shows up with nothing? You can tap a player at the table to see how they play.' },
    ],
  },
  {
    id: 'bet',
    title: 'Two reasons to bet',
    about: 'What bluffing is really for',
    part: 'Playing people',
    steps: [
      { show: { rows: [{ label: 'Yours', cards: 'As Kd' }, { label: 'In the middle', cards: 'Kh 8c 3s 6d 2h' }] }, say: 'Before you bet, name the reason. There are only two good ones: a worse hand might call, or a better hand might fold.' },
      { say: 'This is the first kind. You have kings with an ace beside them. Plenty of worse hands pay to find out: a king with a smaller card, an eight, a stubborn pair of tens. Check, and you win the pot but none of that.' },
      { show: { rows: [{ label: 'Yours', cards: 'Qs Js' }, { label: 'In the middle', cards: 'Ts 9s 4d 2c 3h' }] }, say: 'This is the second. Your straight and your flush both missed, and queen high beats almost nothing. Checking loses. Betting can win, but only if they fold.' },
      {
        say: 'You risk 30 to win 60. Lose twice and win once, and you’re even. So a half-pot bluff needs to work one time in three. A bluff that fails most of the time can still be right.',
        turn: { ask: 'There’s 60 in the pot and you bet 30 with nothing. How often must they fold for you to break even?', options: ['1 time in 3', '1 time in 2', '2 times in 3'], right: 0, nudge: 'Say you try three times. What do you lose when it fails, and what do you win when it works?' },
      },
      { show: { rows: [{ label: 'Yours', cards: '8s 7s' }, { label: 'In the middle', cards: 'Kh 8c 3s Qd 2h' }] }, say: 'And this is the trap in between: a pair of eights. Bet, and worse hands fold while kings and queens call. Neither reason holds. Check, and see the end cheaply.' },
      { say: 'Two things follow. Don’t bluff someone who never folds, like Robin. And bluff early with cards that could still improve: if they call, you’re not finished.' },
    ],
  },
  {
    id: 'size',
    title: 'How much to bet',
    about: 'You’re setting their price',
    part: 'Playing people',
    steps: [
      { show: { rows: [{ label: 'Yours', cards: 'As Kd' }, { label: 'Theirs, if only you knew', cards: '9h 8h' }, { label: 'In the middle', cards: 'Kh 4h 2c Js' }] }, say: 'You’re ahead, but any heart beats you. That’s nine cards of the 44 left, about 20%. There’s 60 in the pot. How much do you bet?' },
      {
        say: 'Half the pot asks them to win 25% of the time, and they win 20%. If they call, they pay too much, and you want that. A bet of 10 asks for only 13%, which is a gift.',
        turn: { ask: 'Which bet makes calling a mistake for them?', options: ['Bet 10', 'Bet 30'], right: 1, nudge: 'They’d pay 10 for a final pot of 80. That’s 13%, and they win 20%.' },
      },
      { say: 'You don’t need them to fold. When your bet is big enough, they’re wrong to call and you gain either way. That’s all “protecting your hand” means.' },
      { say: 'Between half the pot and the whole pot is right most of the time. Go bigger when there’s a lot that could still beat you, smaller when there isn’t.' },
      { say: 'And use the same size for your good hands and your bluffs. If you only bet big when you mean it, people notice within an hour. You’ll notice it in them, too.' },
    ],
  },
  {
    id: 'luck',
    title: 'Playing well and losing',
    about: 'What luck does, and for how long',
    part: 'Playing people',
    steps: [
      { show: { run: true }, say: 'Say you only ever bet when you’re a 60% favourite. That’s a big edge. Here are 200 of those bets in a row, one chip each. Run it a few times.' },
      { say: 'It always looks like a story: a hot streak, a collapse, a comeback. It’s the same coin every time. After ten bets you’re behind about one time in six, though you did everything right.' },
      { say: 'Over a hundred bets that falls to under one in fifty. Skill is real, but it’s slow. One evening tells you almost nothing about how well you played.' },
      { say: 'So don’t judge a decision by how it turned out. Judge it by what you knew. That’s how this app marks you: it never looks at who won the pot.' },
      { say: 'It also means a bad loss is the worst moment to raise the stakes. The cards don’t owe you anything. Stand up, get a drink, sit out a hand.' },
    ],
  },
  {
    id: 'home',
    title: 'Your first home game',
    about: 'Manners, and what the films get wrong',
    part: 'Playing people',
    steps: [
      { show: { facts: [['The blinds', 'ask'], ['The buy-in', 'ask'], ['Buying in again', 'ask']] }, say: 'Before you sit down, ask three things. What are the blinds? How much does everyone buy in for? Can you buy in again? Then bring an amount you’d happily spend on a night out, and stop there.' },
      { show: { facts: [['Fold in turn', 'yes'], ['Fold early', 'no']] }, say: 'Wait for your turn, even to fold. If you fold early, everyone still to act learns something for free.' },
      { show: { facts: [['“Raise to fifty”', 'yes'], ['“Call… and raise”', 'no']] }, say: '“I call your twenty… and raise you fifty.” Great in a film, not allowed at a table. Say “raise” and the amount first, or move the whole raise forward in one go. If you call and then reach for more, it counts as a call.' },
      { show: { facts: [['Chips in front of you', 'yes'], ['Chips on the pile', 'no']] }, say: 'Put chips in front of you, not into the pile, so everyone can count them. You can only use what was on the table when the hand began. Nobody bets a watch or a car.' },
      { show: { facts: [['Each player', '2 cards'], ['Flop', '3'], ['Turn', '1'], ['River', '1']] }, say: 'At home the deal goes round, so it will be your job. Shuffle, and let the player on your right cut. Deal one card at a time, starting on your left, until everyone has two. Before the flop, the turn and the river, put the top card aside face down. It’s called burning, and it’s there to stop cheating.' },
      { show: { facts: [['Last to bet or raise', 'shows first'], ['Beaten?', 'you may just fold']] }, say: 'At the end, whoever bet or raised last on the river shows first. If nobody bet, start on the dealer’s left. If you can see you’re beaten, you can give up your cards without showing them.' },
      { show: { facts: [['Turn up both cards', 'yes'], ['Say what you folded', 'no']] }, say: 'Don’t say what you folded while others are still playing. Don’t show your cards to someone still in. When it’s over, turn both cards up and let the table read them: you may have more than you think.' },
      { show: { facts: [['What they bet', 'watch'], ['Their face', 'ignore']] }, say: 'Forget about spotting twitches. What people bet tells you far more than their faces do. And your own best disguise is simple: take about the same time over every decision.' },
      { show: { facts: [['Weak cards', 'fold'], ['Good hands', 'bet'], ['Never folds?', 'don’t bluff']] }, say: 'On the night: fold a lot, play more when you act last, bet your good hands, and don’t bluff people who never fold. That’s enough to do well at most kitchen tables. Have fun.' },
    ],
  },
];
