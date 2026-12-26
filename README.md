<img src="public/icon.svg" alt="" width="96">

# Overhand

Learn Texas hold'em by playing it, starting from nothing. Three practice hands show you the ropes, one step at a time, then you play five computer opponents one-on-one, each with a habit to figure out, and finish at a full table. Before you make a costly choice you're stopped, told why, and can choose again. Short lessons are there when you want them, along with where poker and its words come from ([sources](docs/words.md)).

https://overhandpoker.pages.dev

Runs entirely in the browser. No accounts, no AI key, no money.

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
