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
const felt = (page: Page) => page.locator('.felt.seats2');

/** Two people at a table, by the link one of them made. */
async function pair(browser: Browser): Promise<{ host: Page; guest: Page; link: string }> {
  const [a, b] = [await person(browser), await person(browser)];
  await a.page.goto('/');
  await a.page.getByRole('link', { name: /Play a friend/ }).click();
  await expect(a.page.locator('.qr')).toBeVisible();
  const link = a.page.url();
  await b.page.goto(link);
  await b.page.getByRole('button', { name: 'Deal me in' }).click();
  await expect(felt(a.page)).toBeVisible();
  await expect(felt(b.page)).toBeVisible();
  return { host: a.page, guest: b.page, link };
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
  await expect(host.getByText('Your friend’s turn.')).toBeVisible();
  for (const p of [host, guest]) await expect(p.locator('.seat:not(.you) .card:not(.back)')).toHaveCount(0);
  await expect(guest.getByRole('button', { name: 'Hint', exact: true })).toBeVisible();
  while (await move([guest, host], /Call|Check/));
  for (const p of [host, guest]) {
    await expect(p.locator('.study-side h2')).toContainText(/^(You win|Your friend wins|You and your friend share)/);
    await expect(p.locator('.seat:not(.you) .cards .card')).toHaveCount(2);
  }
  const cards = (p: Page, seat: string) => p.locator(`${seat} .cards .card`).evaluateAll((all) => all.map((c) => c.getAttribute('aria-label') ?? c.textContent));
  expect(await cards(host, '.seat.you')).toEqual(await cards(guest, '.seat:not(.you)'));
  // The next one waits for both.
  await host.getByRole('button', { name: 'Next hand' }).click();
  await expect(host.getByRole('button', { name: 'Waiting for your friend' })).toBeDisabled();
  await expect(guest.getByText('Your friend is ready.')).toBeVisible();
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
    await expect(host.locator('.study-side h2')).toHaveText(/You win \d+\. Your friend folded/);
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
    for (const p of both) await expect(p.getByText('All in. Cards up!')).toBeVisible();
    for (const p of both) await expect(p.getByRole('button', { name: /^(Next hand|Play again)$/ })).toBeVisible({ timeout: 15_000 });
    if (await host.getByRole('button', { name: 'Play again' }).count()) break;
    for (const p of both) await p.getByRole('button', { name: 'Next hand' }).click();
  }
  const heads = await Promise.all(both.map((p) => p.locator('.study-side h2').textContent()));
  expect(heads.sort()).toEqual(['You beat your friend!', 'Your friend has all your chips']);
  await expect(host.locator('.tally')).toHaveText(/Matches won: you [01], your friend [01]\./);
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
  await expect(host.getByText('Your friend is away. The game waits for them.')).toBeVisible();
  await expect(host.locator('.seat:not(.you) .seat-say')).toHaveText('Away');
  // Playing on is fine meanwhile.
  await move([host], /Check/);
  await guest.goto(link);
  await expect(felt(guest)).toBeVisible();
  await expect(guest.locator('.middle .card:not(.space)')).toHaveCount(3);
  await expect(host.getByText('Your friend is away')).toHaveCount(0);
  // Home and back again.
  await host.getByRole('link', { name: 'Leave the table' }).click();
  await expect(host.getByRole('link', { name: /Play a friend/ })).toContainText('Hand 1. You have 38 of 80 chips');
  await host.getByRole('link', { name: /Play a friend/ }).click();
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
  await page.goto('/');
  await page.getByRole('link', { name: /Play a friend/ }).click();
  await expect(page.locator('.qr')).toBeVisible();
  const other = await person(browser);
  await other.page.goto(page.url());
  await other.page.getByRole('button', { name: 'Deal me in' }).click();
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
  const row = page.getByRole('link', { name: /Play a friend/ });
  await expect(row).toBeInViewport({ ratio: 1 });
  const [friend, robin] = await Promise.all([row.boundingBox(), page.locator('.today-rows .row').first().boundingBox()]);
  expect(friend!.y).toBeLessThan(robin!.y);
});

test('nobody else can sit down, and one player has one seat', async ({ browser }) => {
  const { host, guest, link } = await pair(browser);
  const third = await person(browser);
  await third.page.goto(link);
  await expect(third.page.getByRole('heading', { name: 'This game already has two players' })).toBeVisible();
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
  await expect(page.locator('.qr')).toBeVisible();
  await page.getByRole('button', { name: /Copy the link|Send the link/ }).click();
  if (await page.getByRole('button', { name: 'Copied' }).count()) expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  const { page: late } = await person(browser);
  await late.routeWebSocket(/\/room\//, (ws) => void ws.close({ code: 1011 }));
  await late.route(/\/room\//, (r) => r.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await late.goto('/#friend');
  await expect(late.getByRole('heading', { name: 'Too many games today' })).toBeVisible({ timeout: 12_000 });
});
