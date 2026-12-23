import { expect, test, type Page } from '@playwright/test';

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

/** The choices, once they can be pressed. */
const acts = (page: Page) => page.locator('.study-bar .act:enabled');
const next = (page: Page) => page.locator('.study-bar').getByRole('button', { name: /^(Next hand|Start the match|Play again|Play \w+)$/ });
const anyway = (page: Page) => page.getByRole('button', { name: /anyway$/ });
/** Skips the warm-up: as if Robin had been played before. */
async function known(page: Page, extra: object = {}): Promise<void> {
  await page.goto('/');
  await page.evaluate((more) => new Promise<void>((done) => {
    const req = indexedDB.open('overcard', 1);
    req.onsuccess = () => {
      const t = req.result.transaction('settings', 'readwrite');
      t.objectStore('settings').put({ id: 'settings', value: { matches: { robin: { won: 0, lost: 1 } }, ...more } });
      t.oncomplete = () => { req.result.close(); done(); };
    };
  }), extra);
  await page.reload();
}
/** Sits down and waits for a choice. Now and then the others fold first, and that hand has none. */
async function myTurn(page: Page, where = '#match-robin'): Promise<void> {
  await page.goto(`/${where}`);
  for (let i = 0; i < 12; i++) {
    await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
    if (await acts(page).count()) return;
    await next(page).click();
  }
  throw new Error('Never got a choice');
}
/** Plays until the hand is over, checking or calling whatever the coach says, and stops there. */
async function playOut(page: Page): Promise<void> {
  for (let i = 0; i < 30; i++) {
    await acts(page).first().or(next(page)).or(anyway(page)).first().waitFor({ timeout: 20_000 });
    if (await next(page).count()) return;
    if (await anyway(page).count()) await anyway(page).click();
    else await acts(page).filter({ hasText: /Call|Check/ }).click();
    await page.waitForTimeout(120);
  }
}

test('a beginner’s first three hands each show something', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await expect(page.getByRole('heading', { name: 'Warm-up 1 of 3' })).toBeVisible();
  const act = (name: RegExp) => acts(page).filter({ hasText: name }).click();
  const now = (text: RegExp) => expect(page.locator('.say-note').filter({ hasText: text })).toBeVisible({ timeout: 15_000 });

  // The first choice is never told off. With aces, checking is stopped and betting gets paid.
  await now(/These two cards are yours/);
  await act(/^Call/);
  await now(/a pair of aces/);
  await act(/^Bet/);
  await page.locator('.sizer .act').click();
  await now(/A fourth card/);
  await act(/^Check/);
  await anyway(page).click();
  await now(/That’s the last card/);
  await act(/^Check/);
  await anyway(page).or(page.getByRole('heading', { name: /^You win/ })).first().waitFor();
  if (await anyway(page).count()) await anyway(page).click();
  await expect(page.getByRole('heading', { name: /^You win \d+ with a pair of aces/ })).toBeVisible();
  await next(page).click();

  // Nothing: betting at Robin is stopped, before anything is lost.
  await now(/New cards, and not good ones/);
  await act(/^Check/);
  await now(/None of these match/);
  await act(/^Bet/);
  await page.locator('.sizer .act').click();
  await expect(page.getByRole('heading', { name: 'Wait. Checking is better' })).toBeVisible();
  await expect(page.getByText(/hardly ever folds/)).toBeVisible();
  await page.getByRole('button', { name: 'Choose again' }).click();
  await act(/^Check/);
  await expect(page.locator('.praise')).toContainText('Good check');
  await now(/^Still nothing\.$/);
  await act(/^Check/);
  await now(/Sometimes the best thing/);
  await act(/^Check/);
  await next(page).click();

  // Four hearts: a price, and then the flush.
  await now(/^Two hearts/);
  await act(/^Call/);
  await now(/Robin wants 4 chips/);
  await expect(page.locator('.odds-bar b')).toBeVisible();
  await act(/^Call 4/);
  await now(/That’s your flush/);
  await playOut(page);
  await expect(page.getByRole('heading', { name: /with a flush/ })).toBeVisible();
  await expect(page.getByText(/That’s the warm-up/)).toBeVisible();
  await page.getByRole('button', { name: 'Start the match' }).click();
  await expect(page.getByRole('heading', { name: 'You and Robin' })).toBeVisible();
});

test('lessons are there for anyone who wants them', async ({ page }) => {
  await page.goto('/#lesson-order');
  const go = page.getByRole('button', { name: 'Next', exact: true });
  await go.click();
  await page.getByRole('button', { name: 'Deal 5,000 hands' }).click();
  await expect(page.getByText('5,000 dealt')).toBeVisible();
  await go.click();
  await go.click();
  await page.getByRole('button', { name: 'Second' }).click();
  await expect(page.getByText(/^Not second\./)).toBeVisible();
  await page.getByRole('button', { name: 'First' }).click();
  await expect(page.getByText(/harder to get than a flush/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('4 of 7')).toBeVisible();
});

test('the question about a raise doesn’t show the raise', async ({ page }) => {
  await page.goto('/#lesson-hand');
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.seat.you')).not.toContainText('Raises');
  await page.getByRole('button', { name: 'Raise to 6' }).click();
  await expect(page.locator('.seat.you')).toContainText('Raises to 6');
});

test('drills go on for as long as you like', async ({ page }) => {
  await page.goto('/#lesson-seven');
  for (let i = 0; i < 4; i++) {
    const show = page.getByRole('button', { name: 'Show me' });
    if (await show.count()) await show.click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'They share it' }).click();
    await expect(page.getByRole('heading', { name: /^(Yes|No):/ })).toBeVisible();
    await page.getByRole('button', { name: 'Another one' }).click();
  }
});

test('a hand plays to the end, is kept, and can be gone over', async ({ page }) => {
  await known(page);
  await myTurn(page);
  await playOut(page);
  // One-on-one, both hands are turned up when it's over.
  await expect(page.locator('.felt .card.back')).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.goto('/#hands');
  await page.locator('.row').first().click();
  const show = page.getByRole('button', { name: 'Show me' });
  if (await show.count()) await show.click();
  await expect(page.locator('.felt')).toBeVisible();
  await page.reload();
  await expect(page.locator('.felt')).toBeVisible();
});

test('asking for help gives a choice and a reason', async ({ page }) => {
  await known(page);
  await myTurn(page);
  await page.getByRole('button', { name: 'What would you do?' }).click();
  await expect(page.locator('.caption .good')).toHaveText(/^(Fold|Check|Call|Bet|Raise|All in)/, { timeout: 15_000 });
});

test('leaving mid-hand keeps your seat and your cards', async ({ page }) => {
  await known(page);
  await myTurn(page);
  const mine = () => page.locator('.seat.you .card').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const before = await mine();
  await page.reload();
  await acts(page).first().waitFor();
  expect(await mine()).toEqual(before);
});

test('a finished hand stays finished, and is only kept once', async ({ page }) => {
  await known(page);
  await myTurn(page);
  const hand = Number((await page.locator('.count').textContent())!.replace('Hand ', ''));
  await playOut(page);
  await page.waitForTimeout(500);
  await page.reload();
  await next(page).waitFor({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await page.goto('/#hands');
  await expect(page.getByText(new RegExp(`^${hand} hands? played`))).toBeVisible();
});

test('raising: pick a size, change your mind, then bet it', async ({ page }) => {
  await known(page, { coach: 'off' });
  await myTurn(page, '#match-kit');
  while (!(await acts(page).filter({ hasText: /Raise|Bet/ }).count())) await playOut(page).then(() => next(page).click()).then(() => acts(page).first().waitFor());
  await acts(page).filter({ hasText: /Raise|Bet/ }).click();
  await page.getByRole('button', { name: 'All in' }).click();
  await expect(acts(page)).toHaveText(/^All in/);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await acts(page).filter({ hasText: /Raise|Bet/ }).click();
  await page.locator('#size').fill('50');
  await acts(page).click();
  await expect(page.locator('.sizer')).toHaveCount(0);
});

test('a match ends when someone has all the chips, and is counted once', async ({ page }) => {
  test.setTimeout(120_000);
  await known(page, { coach: 'off', told: ['all-in', 'blinds', 'raised', 'price', 'flop', 'turn', 'river'] });
  await page.goto('/#match-robin');
  const end = page.getByRole('heading', { name: /^(You beat Robin!|Robin has all your chips)$/ });
  // All in every time: someone runs out soon.
  for (let i = 0; i < 60 && !(await end.count()); i++) {
    await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
    if (await end.count()) break;
    if (await next(page).count()) { await next(page).click(); continue; }
    const raise = acts(page).filter({ hasText: /Raise|Bet/ });
    if (await raise.count()) {
      await raise.click();
      const all = page.getByRole('button', { name: 'All in', exact: true });
      if (await all.count()) { await all.click(); await acts(page).click(); }
    } else await acts(page).filter({ hasText: /Call|Check/ }).click();
    await page.waitForTimeout(100);
  }
  await expect(end).toBeVisible();
  const won = (await end.textContent())!.startsWith('You beat');
  await page.waitForTimeout(600);
  await page.reload();
  await expect(end).toBeVisible();
  await page.waitForTimeout(600);
  await page.goto('/#today');
  const robin = page.locator('.row').filter({ hasText: 'Robin' });
  await expect(robin).toContainText(won ? /Beaten$/ : 'Not beaten yet');
  await robin.click();
  await next(page).click();
  if (won) await expect(page.getByRole('heading', { name: 'You and Noor' })).toBeVisible();
  else await expect(page.locator('.count')).toHaveText('Hand 1');
});

test('the words fit above the buttons on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await known(page, { seats: '6' });
  for (const where of ['#match-robin', '#table']) {
    await myTurn(page, where);
    const boxes = async () => [await page.locator('.study-side h2').boundingBox(), await page.locator('.study-bar').boundingBox()] as const;
    const [words, bar] = await boxes();
    expect(words!.y + words!.height, where).toBeLessThan(bar!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('nothing runs off the side of the screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await known(page);
  for (const where of ['today', 'learn', 'options', 'hands', 'match-noor']) {
    await page.goto(`/#${where}`);
    await page.waitForTimeout(300);
    const over = await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className));
    expect(over, where).toEqual([]);
  }
});

test('every size of table fits the screen', async ({ page }) => {
  await known(page);
  for (const seats of ['4', '6']) {
    await page.goto('/#options');
    await page.getByRole('group', { name: 'Players at the big table' }).getByRole('button', { name: seats }).click();
    await page.goto('/#table');
    await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
    await expect(page.locator('.seat')).toHaveCount(Number(seats));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('every seat in every lesson can be seen', async ({ page }) => {
  for (const id of ['hand', 'position', 'reads']) {
    await page.goto(`/#lesson-${id}`);
    for (let i = 0; i < 20; i++) {
      const boxes = await page.locator('.felt .seat').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((b) => [b.left, b.right, b.top, b.bottom] as const));
      boxes.forEach((a, k) => {
        expect(a[1] - a[0], `${id} ${i}`).toBeGreaterThan(90);
        for (const b of boxes.slice(k + 1)) expect(a[0] < b[1] - 1 && b[0] < a[1] - 1 && a[2] < b[3] - 1 && b[2] < a[3] - 1, `${id} ${i} overlaps`).toBe(false);
      });
      const show = page.getByRole('button', { name: 'Show me' });
      if (await show.count()) await show.click();
      const go = page.getByRole('button', { name: 'Next', exact: true });
      if (!(await go.count())) break;
      await go.click();
    }
  }
});

test('every step has a picture you can see, with its words on the same screen', async ({ page }) => {
  for (const id of ['cards', 'order', 'hand', 'seven', 'start', 'position', 'outs', 'price', 'reads', 'bet', 'size', 'luck', 'home']) {
    await page.goto(`/#lesson-${id}`);
    for (let i = 1; i < 25; i++) {
      const show = page.getByRole('button', { name: 'Show me' });
      if (await show.count()) await show.click();
      const seen = await page.evaluate(() => {
        scrollTo(0, 0);
        const box = (q: string) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect());
        return { say: box('.say')[0]?.bottom, bar: box('.study-bar')[0]?.top, dots: box('.dots i').map((b) => b.width), split: box('.split > div').map((b) => b.top), suits: box('.pair > div').length === 4 ? box('.pair > div').map((b) => b.top) : [] };
      });
      const where = `${id} ${i}`;
      if (seen.say !== undefined) expect(seen.say, where).toBeLessThanOrEqual(seen.bar! + 1);
      for (const w of seen.dots) expect(w, where).toBeGreaterThan(12);
      expect(new Set(seen.split.map(Math.round)).size, where).toBeLessThanOrEqual(1);
      expect(new Set(seen.suits.map(Math.round)).size, where).toBeLessThanOrEqual(1);
      const go = page.locator('.study-bar').getByRole('button', { name: 'Next', exact: true });
      if (!(await go.count())) break;
      await go.click();
    }
  }
});

test('cards that were never dealt stay hidden', async ({ page }) => {
  await page.goto('/#lesson-hand');
  for (let i = 0; i < 20 && !(await page.getByRole('heading', { name: 'Or everyone folds' }).count()); i++) {
    const show = page.getByRole('button', { name: 'Show me' });
    if (await show.count()) await show.click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: 'Or everyone folds' })).toBeVisible();
  await expect(page.locator('.middle .card.space')).toHaveCount(5);
});
