// Poker's words: what each means at the table, and where it comes from. Where
// nobody knows, it says so. Sources are in docs/words.md.
export interface Word {
  readonly id: string;
  readonly word: string;
  readonly means: string;
  readonly story: string;
}

const word = (id: string, name: string, means: string, story: string): Word => ({ id, word: name, means, story });

export const WORDS: readonly { readonly part: string; readonly words: readonly Word[] }[] = [
  {
    part: 'Chips and bets',
    words: [
      word('pot', 'Pot', 'All the chips bet so far. The winner takes it.', 'It was a real pot once, and people threw their coins in.'),
      word('blinds', 'Blind', 'Two players pay 1 and 2 before the cards come, and you take turns.', 'You pay before you’ve seen a card, so you’re betting blind. Without it, everyone would sit and wait for aces.'),
      word('ante', 'Ante', 'A chip that everyone pays before the cards come. Some games have one.', 'It’s Latin for “before”.'),
      word('check', 'Check', 'Stay in without paying, when nobody has bet.', 'At a real table, people often just knock on it.'),
      word('call', 'Call', 'Pay the same as the last bet, and stay in.', 'By 1680, calling was a challenge: show me your hand.'),
      word('raise', 'Raise', 'Bet more than the last bet, so that everyone else must pay more or fold.', 'It means what it says: the price goes up.'),
      word('fold', 'Fold', 'Give up your cards, and whatever you’ve already put in.', 'Nobody seems to have written down why. You slide your cards away face down, and that’s that.'),
      word('bluff', 'Bluff', 'Bet with nothing, so that better cards fold.', 'An older “bluff” meant to blindfold a horse. Poker itself was once called Bluff.'),
      word('all-in', 'All in', 'Bet every chip you have. Nobody can make you fold after that, and you can only win as much from each player as you put in.', 'It means just what it says, and people have said it since at least 1907.'),
      word('button', 'Button', 'The D by a name. It marks the dealer and moves round each hand. After the flop, the dealer acts last.', 'Players used to pass a marker called the buck. That’s where “passing the buck” comes from.'),
    ],
  },
  {
    part: 'Cards on the table',
    words: [
      word('flop', 'Flop', 'The first three cards in the middle. Everyone shares them.', 'Nobody knows who named it. It turns up in print in the 1970s, with no explanation.'),
      word('turn', 'Turn', 'The fourth card in the middle.', 'Another mystery, though somebody does have to turn it over.'),
      word('river', 'River', 'The fifth and last card in the middle.', 'It may come from an older poker game called Down the River. The tale about cheats thrown off riverboats has nothing behind it.'),
      word('hole', 'Hole cards', 'The two that only you can see.', 'An ace there is a secret worth having. That’s your “ace in the hole”.'),
      word('showdown', 'Showdown', 'When the betting is over and the cards are turned up.', 'Poker players were saying it by 1892, long before film gunfights.'),
    ],
  },
  {
    part: 'Hands',
    words: [
      word('flush', 'Flush', 'Five cards of one suit.', 'Probably from the Latin for “flow”: the same suit, running on.'),
      word('full', 'Full house', 'Three of one number and two of another.', 'It used to be just “a full”, because all five cards count and none are spare.'),
      word('hand', 'Dead man’s hand', 'Aces and eights.', 'Wild Bill Hickok is said to have held them when he was shot in 1876. Nobody wrote that down at the time.'),
    ],
  },
  {
    part: 'The pack',
    words: [
      word('ace', 'Ace', 'The highest card, or the lowest in a five-high straight.', 'It’s from the Latin for “one”. It was the one on a die before it was a card.'),
      word('jack', 'Jack', 'One below the queen.', 'It used to be the knave, marked Kn, and got mixed up with K. In 1864 an American card maker printed a J instead.'),
      word('spade', 'Spades', 'The black suit with a point.', 'Not for digging. It’s from the Italian for “sword”.'),
      word('club', 'Clubs', 'The black suit with three leaves.', 'The name is a wooden club, from Spanish and Italian cards. The picture is a French clover. The English kept one of each.'),
    ],
  },
];

export const wordOf = (id: string): Word => WORDS.flatMap((w) => w.words).find((w) => w.id === id) as Word;
