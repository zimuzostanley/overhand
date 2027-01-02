<img src="public/icon.svg" alt="" width="96">

# Overhand

Learn Texas hold'em by playing it, starting from nothing. Three practice hands show you the ropes, one step at a time, then you play five computer opponents one-on-one, each with a habit to figure out, and finish at a full table. Before you make a costly choice you're stopped, told why, and can choose again. Short lessons are there when you want them, along with where poker and its words come from ([sources](docs/words.md)).

https://overhandpoker.pages.dev

The practice table, built-in hints, lessons and odds tools work without an account or key. All chips are for practice.

## Asking about a hand

Choose **Ask** at the table, in a replay or in a lesson. Tap one of your cards or a shared card for a question about it. **Learn → Try the odds** opens a practice example.

- **Count cards** shows the better hands the next card could give you and how many cards make each. Choose one to mark its cards, and **Count with me** to step through them. Deal a card or tap one to try it. The practice deck comes from the visible cards and never reads the next card in the real deal.
- **Pot odds** compares how often you need to win (the call divided by the final pot) with how often you think you will. It assumes no further betting, fees or side pots.
- “These cards beat a random hand 68 times in 100” is for your cards against one player who could hold any two. Before the flop it uses the starting-hand estimates. From the flop a worker counts every remaining board and hand, with half credit for ties. The table hint also considers how the actual players bet, so its answer can differ. The sums are behind **Show the maths**.

## Optional AI

In **Settings → Ask the coach** or **Ask → AI settings**, connect a Claude, OpenAI or Gemini API key or use **My computer**. API keys stay in this browser and go directly to their providers. API usage may cost money. AI settings shows the active connection. If a request fails, switch manually. No other provider is tried automatically.

For a subscription, sign in on your computer with `codex login` or `claude auth login`. With Node.js 22 or later, [download the shared helper](https://overlearn.overboard.workers.dev/overlearn-local.mjs), run `node overlearn-local.mjs`, and keep the terminal open. Open the private Overhand link it prints in Chrome and select the program. Allow local network access if prompted. Each person runs their own helper. An older download may need replacing to support Overhand.

For another device on your Tailscale account, use `OVERLEARN_TAILSCALE_LOGIN=you@example.com node overlearn-local.mjs --tailscale` on Linux with your own login and MagicDNS. Check the computer name before connecting. The pairing is remembered on this site until **Disconnect computer**. A same-computer code lasts only for this helper session and browser tab.

The AI receives your question and recent conversation, plus the public lesson or your two cards, shared cards and counts derived from them. It receives no game log, opponent cards, future deal or room credentials. Asking about the price uses the amounts shown in the editable question. Chats stay in memory for this page. The provider receives the context when you send, including previous messages if you switch providers.

## Development

```
npm install
npm run dev               # local site
npm test                  # rules, coach and lessons
npm run test:e2e          # browser tests, phone and desktop (needs Chrome)
npm run build             # typecheck and build to dist/
node scripts/arena.ts     # computer players against each other
node scripts/arena.ts coach 90 1 4   # does the coach's advice win chips?
node scripts/duels.ts     # do the opponents play the way the app says they do?
node scripts/look.ts URL  # pictures of every screen, in .look/
```

- `src/core` is pure logic, with no browser in it: cards, rules, players, coach, lessons.
- `src/ui` is the app. `dom.ts`, the controls and `tokens.css` come from Overboard, so the two look alike.
- `data/starting.json` holds starting-hand chances, written by `scripts/starting-hands.ts`.

## How the coach works

`reads.ts` starts each opponent with every possible hand and reweights it by how likely that player is to have acted as they did. `judge.ts` deals the rest of the hand 8,000 times from those reads and plays every choice to the end against the same players. A choice is a mistake when it costs a clear amount on average. Passing up a bluff never counts as one, and at a full table folding weak cards is always right. The coach never looks at anyone's cards or at who won. `count.ts` counts what a reader could count for themselves, the cards that help and the hands that beat them, with no guess about anyone.

So its advice is about these players, not a perfect opponent. The chances and prices the lessons quote are worked out again in `tests/lessons.test.ts`.

## Playing a friend

Two to six people, each on their own phone. `src/core/room.ts` holds the rules of a room and what each player may see. `server/worker.ts` runs it on Cloudflare, with one Durable Object for each table: it shuffles, checks every move and never sends a card its player shouldn't see. It sleeps between moves and forgets a game a day after the last one. A seat belongs to a random key kept on the player's device, and the server only stores a fingerprint of it, beside the name they gave. With two, the game waits for whoever's away. With more, they're skipped after 30 seconds until they're back. `src/ui/net.ts` is the connection and `src/ui/friend.ts` the screens.

When what's sent changes shape, raise `SPEAKS`: pages left open from before are asked to load again.

Run it here with `npm run dev:server` beside `npm run dev`. Publish it with `npm run deploy:server`, before the site when both change.

## Putting it online

It's a folder of static files, so any web host will do.

```sh
npm run build && npx -p node@22 -p wrangler wrangler pages deploy --branch main
npx playwright test -c playwright.live.config.ts   # the browser tests, against the live site
```

### Counting drills

In **Ask → Count cards**, choose the cards to count and select **Save drill to Learn**. The browser keeps only the two visible private cards, the visible shared cards and the count category. Open Learn to test yourself, review the marked cards, or remove a drill. Practice runs locally and needs no AI connection.
