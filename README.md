# Overhand

Learn poker by playing it. Thirteen short lessons, a no-limit hold'em table against the computer, and a coach that goes back over each hand and shows which choices cost you and why. Runs entirely in the browser. No accounts, no AI key, no money.

```
npm install
npm run dev               # local site
npm test                  # rules, coach and lessons
npm run test:e2e          # browser tests, phone and desktop (needs Chrome)
npm run build             # typecheck and build to dist/
node scripts/arena.ts     # computer players against each other
node scripts/arena.ts coach 90 1 4   # does the coach's advice win chips?
node scripts/look.ts URL  # pictures of every screen, in .look/
```

- `src/core` is pure logic, with no browser in it: cards, rules, players, coach, lessons.
- `src/ui` is the app. `dom.ts`, the controls and `tokens.css` come from Overboard, so the two look alike.
- `data/starting.json` holds starting-hand chances, written by `scripts/starting-hands.ts`.

## How the coach works

`reads.ts` starts each opponent with every possible hand and reweights it by how likely that player is to have acted as they did. `judge.ts` deals the rest of the hand 8,000 times from those reads and plays every choice to the end against the same players. A choice is a mistake when it costs a clear amount on average. The coach never looks at anyone's cards or at who won.

So its advice is about these players, not a perfect opponent. Every number a lesson quotes is recomputed in `tests/lessons.test.ts`.

## Putting it online

It's a folder of static files: no server, no accounts, no keys. It lives at https://overhandpoker.pages.dev.

```sh
npm run build && npx -p node@22 -p wrangler wrangler pages deploy --branch main
npx playwright test -c playwright.live.config.ts   # the browser tests, against the live site
```
