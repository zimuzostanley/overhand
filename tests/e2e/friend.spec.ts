import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/** Someone with their own phone. */
async function person(browser: Browser): Promise<{ page: Page; context: BrowserContext }> {
  const { baseURL = '', viewport = null, hasTouch = false, colorScheme = null } = test.info().project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch, colorScheme, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });
  return { page, context };
}
const acts = (page: Page) => page.locator('.study-bar .act:enabled');
const felt = (page: Page) => page.locator('.study-board .felt');

/** Makes a game, and stops at the link. */
async function make(page: Page, name: string, size: number): Promise<string> {
  await page.goto('/');
  await page.getByRole('link', { name: /Play with friends/ }).click();
  await expect(page.getByRole('button', { name: 'Make the game' })).toBeDisabled();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: String(size), exact: true }).click();
  await page.getByRole('button', { name: 'Make the game' }).click();
  await expect(page.locator('.qr')).toBeVisible();
  return page.url();
}
async function sit(page: Page, link: string, name: string): Promise<void> {
  await page.goto(link);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: /Deal me in|Sit down/ }).click();
}

/** Two people at a table, by the link one of them made. */
async function pair(browser: Browser): Promise<{ host: Page; guest: Page; link: string }> {
  const [a, b] = [await person(browser), await person(browser)];
  const link = await make(a.page, 'zim', 2);
  await sit(b.page, link, 'Ann');
  await expect(felt(a.page)).toBeVisible();
  await expect(felt(b.page)).toBeVisible();
  return { host: a.page, guest: b.page, link };
}
const NAMES = ['Zim', 'Ann', 'Bo', 'Cy', 'Di', 'Bartholomew'];
/** More than two, all here. */
async function crowd(browser: Browser, n: number): Promise<{ pages: Page[]; link: string }> {
  const pages = [];
  for (let i = 0; i < n; i++) pages.push((await person(browser)).page);
  const link = await make(pages[0]!, NAMES[0]!, n);
  for (const [i, p] of pages.entries()) if (i) await sit(p, link, NAMES[i]!);
  for (const p of pages) await expect(felt(p)).toBeVisible();
  return { pages, link };
}
/** Whoever's turn it is presses the first of these there is. */
async function move(pages: readonly Page[], name: RegExp): Promise<boolean> {
  await expect.poll(async () => (await Promise.all(pages.map((p) => acts(p).count()))).some(Boolean) || (await pages[0]!.getByRole('button', { name: /^(Next hand|Play again)$/ }).count()) > 0, { timeout: 15_000 }).toBe(true);
  for (const p of pages) {
    if (!(await acts(p).count())) continue;
    await p.waitForTimeout(320);
    // The same player can be next to act again, so it's the screen changing that says it was taken.
    const before = await p.locator('.study').innerHTML();
    await acts(p).filter({ hasText: name }).first().click();
    await expect.poll(async () => (await p.locator('.sizer').count()) > 0 || ((await p.locator('.study').innerHTML()) !== before && (await p.locator('.study-bar .act:disabled').count()) === 0)).toBe(true);
    return true;
  }
  return false;
}

test('two people play a hand, each seeing only their own cards until they’re shown', async ({ browser }) => {
  const { host, guest } = await pair(browser);
  // Whoever joined acts first.
  await expect(acts(guest).first()).toBeVisible();
  await expect(acts(host)).toHaveCount(0);
  await expect(host.locator('.seat.acting')).toContainText('Ann');
  for (const p of [host, guest]) await expect(p.locator('.seat:not(.you) .card:not(.back)')).toHaveCount(0);
  await expect(guest.getByRole('button', { name: 'Hint', exact: true })).toBeVisible();
  // A friend's hints are drawn too.
  await guest.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(guest.locator('.hint .good')).toBeVisible();
  await expect(guest.locator('.hint .odds-bar b')).toHaveCount(1);
  expect(await guest.locator('.hint .weigh dl > div').count()).toBeGreaterThanOrEqual(2);
  while (await move([guest, host], /Call|Check/));
  for (const p of [host, guest]) {
    await expect(p.locator('.study-side h2')).toContainText(/^(You win|Zim wins|Ann wins|You and (Zim|Ann) share)/);
    await expect(p.locator('.seat:not(.you) .cards .card')).toHaveCount(2);
  }
  const cards = (p: Page, seat: string) => p.locator(`${seat} .cards .card`).evaluateAll((all) => all.map((c) => c.getAttribute('aria-label') ?? c.textContent));
  expect(await cards(host, '.seat.you')).toEqual(await cards(guest, '.seat:not(.you)'));
  // The next one waits for both.
  await host.getByRole('button', { name: 'Next hand' }).click();
  await expect(host.getByRole('button', { name: 'Waiting for Ann' })).toBeDisabled();
  await guest.getByRole('button', { name: 'Next hand' }).click();
  for (const p of [host, guest]) await expect(p.locator('.bar-top .count')).toHaveText('Hand 2');
  await expect(acts(host).first()).toBeVisible();
});

test('a fold keeps the cards secret, there and in Hands', async ({ browser }) => {
  const { host, guest } = await pair(browser);
  await move([guest], /Call/);
  await move([host], /Check/);
  await move([host], /Bet/).catch(() => false);
  // Bigger bets have sizes to choose from.
  if (await host.locator('.sizer').count()) { await host.waitForTimeout(320); await host.locator('.sizer .act').first().click(); }
  await move([guest], /Fold|Check/);
  if (await guest.getByRole('button', { name: 'Next hand' }).count()) {
    await expect(host.locator('.study-side h2')).toHaveText(/You win\. Ann folded/);
    await expect(host.locator('.seat:not(.you) .card:not(.back)')).toHaveCount(0);
    await host.goto('/#hands');
    await host.locator('.row').first().click();
    await expect(host.locator('.felt')).toBeVisible();
    await expect(host.getByRole('button', { name: 'Show their cards' })).toHaveCount(0);
  }
});

test('all in runs the cards out on both phones, and a match can be played again or ended', async ({ browser }) => {
  test.setTimeout(100_000);
  const { host, guest } = await pair(browser);
  const both = [guest, host] as const;
  for (let i = 0; i < 8; i++) {
    await move(both, /Raise|Bet/);
    const open = (await guest.locator('.sizer').count()) ? guest : host;
    if (await open.locator('.sizer').count()) { await open.waitForTimeout(320); await open.locator('.sizer .act').last().click(); }
    await move(both, /Call/);
    for (const p of both) await expect(p.getByRole('heading', { name: /from here$/ })).toBeVisible();
    for (const p of both) await expect(p.getByRole('button', { name: /^(Next hand|Play again)$/ })).toBeVisible({ timeout: 15_000 });
    if (await host.getByRole('button', { name: 'Play again' }).count()) break;
    for (const p of both) await p.getByRole('button', { name: 'Next hand' }).click();
  }
  const heads = await Promise.all(both.map((p) => p.locator('.study-side h2').textContent()));
  expect(heads.sort((a, b) => Number(a!.startsWith('You')) - Number(b!.startsWith('You'))).join()).toMatch(/^(Ann|Zim) has all the chips,You beat (Ann|Zim)!$/);
  await expect(host.locator('.tally')).toHaveText(/^You [01], Ann [01]$/);
  for (const p of both) await p.getByRole('button', { name: 'Play again' }).click();
  for (const p of both) await expect(p.locator('.seat-chips').first()).toHaveText(/3[89] chips/);
  await expect(host.locator('.bar-top .count')).toHaveText('Hand 1');
});

test('the game waits through a reload, a lost signal and a closed app', async ({ browser }) => {
  const { host, guest, link } = await pair(browser);
  await move([guest], /Call/);
  const mine = await host.locator('.seat.you .cards').innerHTML();
  await host.reload();
  await expect(host.locator('.seat.you .cards')).toBeVisible();
  expect(await host.locator('.seat.you .cards').innerHTML()).toBe(mine);
  await expect(acts(host).first()).toBeVisible();
  // Gone, and back by the link.
  await guest.goto('about:blank');
  await expect(host.getByText('The game waits for Ann.')).toBeVisible({ timeout: 16_000 });
  await expect(host.locator('.seat:not(.you) .seat-say')).toHaveText('Away');
  // Playing on is fine meanwhile.
  await move([host], /Check/);
  await guest.goto(link);
  await expect(felt(guest)).toBeVisible();
  await expect(guest.locator('.middle .card:not(.space)')).toHaveCount(3);
  await expect(host.getByText('The game waits')).toHaveCount(0);
  // Home and back again.
  await host.getByRole('link', { name: 'Leave the table' }).click();
  await expect(host.getByRole('link', { name: /Play with friends/ })).toContainText('Hand 1. You have 38 of 80 chips');
  await host.getByRole('link', { name: /Play with friends/ }).click();
  await expect(felt(host)).toBeVisible();
});

test('says so when the connection drops, and carries on when it’s back', async ({ browser }) => {
  const { page, context } = await person(browser);
  let cut: (() => void) | undefined;
  let refuse = false;
  await page.routeWebSocket(/\/room\//, (ws) => {
    if (refuse) return void ws.close({ code: 1011 });
    const server = ws.connectToServer();
    cut = () => { void ws.close({ code: 1011 }); void server.close(); };
  });
  const link = await make(page, 'Zim', 2);
  const other = await person(browser);
  await sit(other.page, link, 'Ann');
  await move([other.page], /Call/);
  await expect(acts(page).first()).toBeVisible();
  refuse = true;
  await context.setOffline(true);
  cut?.();
  await expect(page.getByText('Connecting again…')).toBeVisible();
  await expect(acts(page)).toHaveCount(0);
  await expect(page.getByText('No connection. Your game is kept.')).toBeVisible({ timeout: 15_000 });
  refuse = false;
  await context.setOffline(false);
  await expect(acts(page).first()).toBeVisible();
  await expect(page.getByText('No connection')).toHaveCount(0);
  await other.context.close();
});

test('a friend comes before the computer players', async ({ browser }) => {
  const { page } = await person(browser);
  await page.goto('/#match-robin');
  await expect(acts(page).first().or(page.locator('.study-bar .primary'))).toBeVisible();
  await page.goto('/#today');
  const row = page.getByRole('link', { name: /Play with friends/ });
  await expect(row).toBeInViewport({ ratio: 1 });
  const [friend, robin] = await Promise.all([row.boundingBox(), page.locator('.today-rows .row').first().boundingBox()]);
  expect(friend!.y).toBeLessThan(robin!.y);
});

test('however quick the play, everyone keeps saying they’re here', async ({ browser }) => {
  const { page } = await person(browser);
  let pings = 0;
  page.on('websocket', (ws) => ws.on('framesent', (f) => { if (f.payload === 'ping') pings++; }));
  await page.clock.install();
  const link = await make(page, 'Zim', 6);
  // Something from the server every few seconds, for a minute.
  for (const [i, name] of ['Ann', 'Bo', 'Cy', 'Di'].entries()) {
    await sit((await person(browser)).page, link, name);
    await expect(page.locator('.guests li').nth(i + 1)).toHaveText(name);
    await page.clock.runFor(15_000);
  }
  expect(pings).toBeGreaterThanOrEqual(2);
});

test('nobody else can sit down, and one player has one seat', async ({ browser }) => {
  const { host, guest, link } = await pair(browser);
  const third = await person(browser);
  await third.page.goto(link);
  await expect(third.page.getByRole('heading', { name: 'This game is full' })).toBeVisible();
  const again = await host.context().newPage();
  await again.goto(link);
  await expect(felt(again)).toBeVisible();
  await expect(host.getByRole('heading', { name: 'This game is open in another tab' })).toBeVisible();
  await host.getByRole('button', { name: 'Play here' }).click();
  await expect(felt(host)).toBeVisible();
  await expect(again.getByRole('heading', { name: 'This game is open in another tab' })).toBeVisible();
  await expect(acts(guest).first()).toBeVisible();
});

test('a link that never was, and a day that’s full, say what to do', async ({ browser }) => {
  const { page } = await person(browser);
  await page.goto('/#friend-zzzzzzzzzz');
  await expect(page.getByRole('heading', { name: 'This game is over' })).toBeVisible();
  await page.getByRole('button', { name: 'Start a new game' }).click();
  await page.getByLabel('Your name').fill('you');
  await expect(page.getByText('Try another')).toBeVisible();
  await page.getByLabel('Your name').fill('Zim');
  await page.getByLabel('Your name').press('Enter');
  await expect(page.locator('.qr')).toBeVisible();
  await page.getByRole('button', { name: /Copy the link|Send the link/ }).click();
  if (await page.getByRole('button', { name: 'Copied' }).count()) expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  const { page: late } = await person(browser);
  await late.routeWebSocket(/\/room\//, (ws) => void ws.close({ code: 1011 }));
  await late.route(/\/room\//, (r) => r.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await late.goto('/#friend');
  await late.getByLabel('Your name').fill('Zim');
  await late.getByRole('button', { name: 'Make the game' }).click();
  await expect(late.getByRole('heading', { name: 'Too many games today' })).toBeVisible({ timeout: 12_000 });
});

test('six people play a hand together', async ({ browser }) => {
  test.setTimeout(90_000);
  const { pages } = await crowd(browser, 6);
  const host = pages[0]!;
  await expect(host.locator('.seat')).toHaveCount(6);
  for (const name of NAMES.slice(1)) await expect(host.locator('.seat-name', { hasText: name })).toBeVisible();
  // A long name doesn't push anything out of its seat.
  for (const p of pages.slice(0, 2)) expect(await p.locator('.seat').evaluateAll((all) => all.every((s) => s.scrollWidth <= s.clientWidth + 1))).toBe(true);
  for (const p of pages) expect(await p.locator('.seat').evaluateAll((all) => all.every((s) => [...s.querySelectorAll('.dealer')].every((d) => d.getBoundingClientRect().right <= s.getBoundingClientRect().right)))).toBe(true);
  // Nor does it go under the cards.
  for (const p of pages.slice(0, 2)) expect(await p.locator('.seat:not(.you)').evaluateAll((all) => all.every((s) => {
    const [name, cards] = ['.seat-name > :last-child', '.cards'].map((q) => (s.querySelector(q) as Element).getBoundingClientRect()) as [DOMRect, DOMRect];
    return name.right <= cards.left + 1 || name.bottom <= cards.top + 1;
  }))).toBe(true);
  while (await move(pages, /Call|Check/));
  for (const p of pages) await expect(p.locator('.seat:not(.you) .cards .card:not(.back)')).toHaveCount(10);
  const heads = await Promise.all(pages.map((p) => p.locator('.study-side h2').textContent()));
  expect(heads.filter((h) => /^You (win|and)/.test(h ?? '')).length).toBeGreaterThan(0);
  for (const p of pages.slice(0, 4)) await p.getByRole('button', { name: 'Next hand' }).click();
  await expect(host.getByRole('button', { name: 'Waiting for Di and Bartholomew' })).toBeDisabled();
  for (const p of pages.slice(4)) await p.getByRole('button', { name: 'Next hand' }).click();
  for (const p of pages) await expect(p.locator('.bar-top .count')).toHaveText('Hand 2');
});

test('the list fills up as people arrive, and it starts by itself when they’re all here', async ({ browser }) => {
  const people = [await person(browser), await person(browser), await person(browser), await person(browser)].map((x) => x.page);
  const [host, ann, bo, cy] = people as [Page, Page, Page, Page];
  const link = await make(host, 'Zim', 4);
  await expect(host.locator('.guests li')).toHaveText(['Zim (you)', 'Waiting…', 'Waiting…', 'Waiting…']);
  await sit(ann, link, 'Ann');
  await expect(host.locator('.guests li')).toHaveText(['Zim (you)', 'Ann', 'Waiting…', 'Waiting…']);
  await expect(ann.locator('.qr')).toBeVisible();
  await expect(ann.getByRole('button', { name: /^Start with/ })).toHaveCount(0);
  await sit(cy, link, 'Cy');
  await sit(bo, link, 'Ann');
  await expect(felt(bo)).toBeVisible();
  // Two of the same name are told apart.
  await expect(host.locator('.seat-name', { hasText: 'Ann 2' })).toBeVisible();
});

test('starts short, seats a latecomer to watch, and shows them nothing they shouldn’t see', async ({ browser }) => {
  const people = [await person(browser), await person(browser), await person(browser)].map((x) => x.page);
  const [host, ann, bo] = people as [Page, Page, Page];
  const link = await make(host, 'Zim', 3);
  await sit(ann, link, 'Ann');
  await host.getByRole('button', { name: 'Start with 2' }).click();
  await expect(felt(ann)).toBeVisible();
  await bo.goto(link);
  await expect(bo.getByText('Watch now, play the next match.')).toBeVisible();
  await sit(bo, link, 'Bo');
  await expect(felt(bo)).toBeVisible();
  await expect(bo.getByText('You’re out until the next match.')).toBeVisible();
  await expect(bo.locator('.seat-name', { hasText: 'You' })).toHaveCount(0);
  await expect(bo.locator('.seat .card:not(.back)')).toHaveCount(0);
  await expect(acts(bo)).toHaveCount(0);
  await move([host, ann], /Call/);
  await move([host, ann], /Check/);
  await expect(bo.locator('.middle .card:not(.space)')).toHaveCount(3);
});

test('with three, someone who goes away is played for until they’re back', async ({ browser }) => {
  test.setTimeout(90_000);
  const { pages, link } = await crowd(browser, 3);
  // Whoever has to act first leaves.
  await expect.poll(async () => (await Promise.all(pages.map((p) => acts(p).count()))).some(Boolean)).toBe(true);
  const at = (await Promise.all(pages.map((p) => acts(p).count()))).findIndex(Boolean);
  const gone = pages[at]!;
  const rest = pages.filter((p) => p !== gone);
  await gone.goto('about:blank');
  for (const p of rest) await expect(p.getByText(`The game goes on without ${NAMES[at]} soon.`)).toBeVisible({ timeout: 16_000 });
  await expect.poll(async () => (await Promise.all(rest.map((p) => acts(p).count()))).some(Boolean), { timeout: 40_000 }).toBe(true);
  await move(rest, /Fold/);
  // Not so fast that it counts as a double tap.
  await rest[0]!.waitForTimeout(350);
  for (const p of rest) await p.getByRole('button', { name: 'Next hand' }).click();
  for (const p of rest) await expect(p.locator('.bar-top .count')).toHaveText('Hand 2');
  await gone.goto(link);
  await expect(gone.locator('.bar-top .count')).toHaveText('Hand 2');
  for (const p of rest) await expect(p.locator('.seat-say', { hasText: 'Away' })).toHaveCount(0);
});

test('leaving the waiting list gives the place back, and the maker can call it off', async ({ browser }) => {
  const people = [await person(browser), await person(browser), await person(browser)].map((x) => x.page);
  const [host, ann, bo] = people as [Page, Page, Page];
  const link = await make(host, 'Zim', 4);
  await sit(ann, link, 'Ann');
  await sit(bo, link, 'Bo');
  await expect(host.locator('.guests li')).toHaveText(['Zim (you)', 'Ann', 'Bo', 'Waiting…']);
  await ann.getByRole('button', { name: 'Leave' }).click();
  await expect(host.locator('.guests li')).toHaveText(['Zim (you)', 'Bo', 'Waiting…', 'Waiting…']);
  await expect(bo.locator('.guests li')).toHaveText(['Bo (you)', 'Zim', 'Waiting…', 'Waiting…']);
  await host.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(bo.getByRole('heading', { name: 'This game has ended' })).toBeVisible();
  await expect(host.getByRole('link', { name: /Play with friends/ })).toContainText('2 to 6, each');
});
