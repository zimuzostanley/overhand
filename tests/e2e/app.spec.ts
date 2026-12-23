import { expect, test, type Page } from '@playwright/test';

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

const acts = (page: Page) => page.locator('.study-bar .act');
const next = (page: Page) => page.getByRole('button', { name: 'Next hand' });
/** Sits down and waits for a choice. Now and then everyone folds first, and that hand has none. */
async function myTurn(page: Page): Promise<void> {
  await page.goto('/#table');
  for (let i = 0; i < 8; i++) {
    await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
    if (await acts(page).count()) return;
    await expect(page.getByText(/^Nobody wanted to pay to play/)).toBeVisible();
    await next(page).click();
  }
  throw new Error('Never got a choice');
}
/** Plays until the hand is over, checking or calling, and stops there. */
async function playOut(page: Page): Promise<void> {
  for (let i = 0; i < 12; i++) {
    await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
    if (await next(page).count()) return;
    await acts(page).filter({ hasText: /Call|Check/ }).click();
  }
}

test('a beginner starts with the cards and can answer a question', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start with the cards' }).click();
  await expect(page.getByRole('heading', { name: 'A card is two things' })).toBeVisible();
  const go = page.getByRole('button', { name: 'Next', exact: true });
  for (let i = 0; i < 11; i++) await go.click();
  await page.getByRole('button', { name: 'What beats what' }).click();
  await expect(page.getByRole('heading', { name: 'The rarer hand wins' })).toBeVisible();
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
  await myTurn(page);
  await playOut(page);
  await page.getByRole('button', { name: 'Look back' }).click({ timeout: 20_000 });
  const show = page.getByRole('button', { name: 'Show me' });
  if (await show.count()) await show.click();
  await expect(page.getByRole('heading', { name: 'What each choice is worth, on average' })).toBeVisible();
  await page.getByRole('button', { name: 'Show their cards' }).click();
  await expect(page.locator('.card.back')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.felt')).toBeVisible();
});

test('help explains the choice in front of you', async ({ page }) => {
  await myTurn(page);
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.getByText(/^If everyone stayed to the end you’d win about/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.locator('.caption .good')).toBeVisible();
});

test('leaving mid-hand keeps your seat and your cards', async ({ page }) => {
  await myTurn(page);
  const mine = () => page.locator('.seat.you .card').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const before = await mine();
  await page.reload();
  await acts(page).first().waitFor();
  expect(await mine()).toEqual(before);
});

test('a finished hand stays finished, and is only kept once', async ({ page }) => {
  await myTurn(page);
  const hand = Number((await page.getByRole('heading', { name: /^Hand \d+$/ }).textContent())!.replace('Hand ', ''));
  await playOut(page);
  await page.getByRole('button', { name: 'Look back' }).waitFor({ timeout: 20_000 });
  await page.reload();
  await page.getByRole('button', { name: 'Look back' }).waitFor({ timeout: 20_000 });
  await page.goto('/#hands');
  await expect(page.getByText(new RegExp(`^${hand} hands? played`))).toBeVisible();
});

test('raising: pick a size, change your mind, then bet it', async ({ page }) => {
  await myTurn(page);
  await acts(page).filter({ hasText: /Raise|Bet/ }).click();
  await page.getByRole('button', { name: 'All in' }).click();
  await expect(acts(page)).toHaveText(/^All in/);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await acts(page).filter({ hasText: /Raise|Bet/ }).click();
  await page.locator('#size').fill('50');
  await acts(page).click();
  await expect(page.locator('.sizer')).toHaveCount(0);
});

test('the answer comes into view on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.goto('/#options');
  await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '6' }).click();
  await myTurn(page);
  await page.getByRole('button', { name: 'Show me' }).click();
  await page.locator('.caption.answer').waitFor({ timeout: 15_000 });
  await page.waitForTimeout(700);
  const [answer, bar] = [await page.locator('.caption.answer').boundingBox(), await page.locator('.study-bar').boundingBox()];
  expect(answer!.y).toBeGreaterThan(0);
  expect(answer!.y + answer!.height).toBeLessThan(bar!.y);
});

test('every size of table fits the screen', async ({ page }) => {
  for (const seats of ['2', '4', '6']) {
    await page.goto('/#options');
    await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: seats }).click();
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
