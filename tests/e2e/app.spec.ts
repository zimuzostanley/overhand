import { expect, test, type Page } from '@playwright/test';

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

/** The choices, once they can be pressed. */
const acts = (page: Page) => page.locator('.study-bar .act:enabled');
const next = (page: Page) => page.locator('.study-bar').getByRole('button', { name: /^(Next hand|Start the match|Play again|Play \w+)$/ }).last();
/** Bets the usual size, not so fast that it counts as a double tap. */
const bet = async (page: Page) => {
  await page.waitForTimeout(350);
  await page.locator('.sizer .act').filter({ hasText: /Usual|Half pot|All in|The most/ }).first().click();
};
/** Goes ahead, after long enough to have read why not. */
const insist = async (page: Page) => {
  await anyway(page).waitFor();
  await page.waitForTimeout(350);
  await anyway(page).click();
};
const anyway = (page: Page) => page.getByRole('button', { name: /anyway$/ });
/** Plays on to a turn with a raise in it, clear of the tap that dealt it. */
async function canRaise(page: Page): Promise<void> {
  while (!(await acts(page).filter({ hasText: /Raise|Bet/ }).count())) {
    await playOut(page);
    await next(page).click();
    await acts(page).first().waitFor();
  }
  await page.waitForTimeout(350);
}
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
    if (await anyway(page).count()) await insist(page);
    else await acts(page).filter({ hasText: /Call|Check/ }).click();
    await page.waitForTimeout(120);
  }
}

test('a beginner’s first three hands each show something', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await expect(page.getByRole('heading', { name: 'Practice 1 of 3' })).toBeVisible();
  const act = async (name: RegExp) => {
    await page.waitForTimeout(350);
    await acts(page).filter({ hasText: name }).click();
  };
  /** Each thing is shown on its own, and there's nothing to choose until the last. */
  const steps = async (...heads: string[]) => {
    for (const [i, head] of heads.entries()) {
      await expect(page.locator('.study-side h2')).toHaveText(head, { timeout: 15_000 });
      await expect(page.locator('.study-side h2')).toHaveCount(1);
      const more = page.locator('.study-bar').getByRole('button', { name: 'Next', exact: true });
      if (i === heads.length - 1) await expect(more).toHaveCount(0);
      else {
        await expect(page.locator('.study-bar .act')).toHaveCount(0);
        await expect(page.locator('.felt .point, .study-side .choices').first()).toBeVisible();
        await page.waitForTimeout(350);
        await more.click();
      }
    }
  };

  /** The list of hands marks yours, and shows it with your own cards. */
  const marked = async (row: string, cards: number) => {
    await page.getByRole('button', { name: 'What beats what' }).click();
    const mine = page.locator('.order [aria-current]');
    await expect(mine).toContainText(row);
    await expect(mine).toContainText('You');
    await expect(mine.locator('.card')).toHaveCount(cards);
    // A thin line around the cards that make each hand: both pairs, and not the fifth.
    if (row !== 'Two pair') await expect(page.locator('.order li').filter({ hasText: 'Two pair' }).locator('.card.made')).toHaveCount(4);
    await expect(mine).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Close' }).click();
  };

  // The first choice is never told off. With aces, checking is stopped and betting gets paid.
  await steps('The bottom row is yours', 'The top row is Robin’s', 'The middle row is for you both', 'They come a few at a time', 'You’re playing for the pot', 'You’ve each paid a little already', 'Three things you can do', 'Now you choose');
  await expect(page.locator('.middle .card.space')).toHaveCount(5); await expect(page.locator('.middle-name')).toBeVisible();
  await marked('High card', 2);
  await act(/^Call/);
  await expect(page.locator('.middle .card:not(.space)')).toHaveCount(3, { timeout: 15_000 });
  await steps('The first three shared cards', 'You have a pair of aces', 'Robin checked. What will you do?');
  await marked('Pair', 5);
  await act(/^Bet/);
  await bet(page);
  await steps('A fourth card');
  await act(/^Check/);
  await insist(page);
  await steps('The fifth card, and the last');
  await act(/^Check/);
  await anyway(page).or(page.getByRole('heading', { name: /^You win/ })).first().waitFor();
  if (await anyway(page).count()) await insist(page);
  await expect(page.getByRole('heading', { name: /^You win with a pair of aces/ })).toBeVisible();
  await expect(page.getByText(/That was one hand of poker/)).toBeVisible();
  await page.waitForTimeout(350);
  await next(page).click();

  // Nothing: betting at Robin is stopped, before anything is lost.
  await steps('The D has moved', 'Not such good cards', 'But staying in is free');
  await act(/^Check/);
  await steps('Nothing here matches', 'You could bet anyway');
  await act(/^Bet/);
  await bet(page);
  await expect(page.getByRole('heading', { name: 'Better: check' })).toBeVisible();
  await expect(page.getByText(/^Robin (hardly ever folds|doesn’t fold often enough)/)).toBeVisible();
  await page.waitForTimeout(350);
  await page.getByRole('button', { name: 'Choose again' }).click();
  await act(/^Check/);
  await expect(page.locator('.praise')).toContainText('Good check');
  await steps('Still nothing');
  await act(/^Check/);
  await steps('Nothing at the end');
  await act(/^Check/);
  await page.waitForTimeout(350);
  await next(page).click();

  // Four hearts: a price, and then the flush.
  await steps('Both your cards are hearts', 'Worth seeing more');
  await act(/^Call/);
  await steps('Now you have four hearts', 'But Robin bets 4', 'The bar can tell you');
  await expect(page.locator('.odds-bar b')).toBeVisible();
  await act(/^Call 4/);
  await steps('That’s your flush', 'Now it’s your turn to bet');
  await playOut(page);
  await expect(page.getByRole('heading', { name: /with a flush/ })).toBeVisible();
  await expect(page.getByText(/Practice done/)).toBeVisible();
  await page.waitForTimeout(350);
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
  const hint = page.getByRole('button', { name: 'Hint' });
  await hint.click();
  await expect(hint).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hint .good')).toHaveText(/^(Fold|Check|Call|Bet|Raise|All in)/, { timeout: 15_000 });
  // Every button there is gets explained, in place of the hint.
  const buttons = page.getByRole('button', { name: 'Help', exact: true });
  await buttons.click();
  await expect(page.locator('.hint .good')).toHaveCount(0);
  await expect(hint).toHaveAttribute('aria-pressed', 'false');
  expect(await page.locator('.choices dt').allTextContents()).toEqual(await page.locator('.study-bar .act b').allTextContents());
  await buttons.click();
  await expect(page.locator('.choices')).toHaveCount(0);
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
  await canRaise(page);
  await acts(page).filter({ hasText: /Raise|Bet/ }).click();
  await expect(page.locator('.sizer .act')).not.toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sizer')).toHaveCount(0);
  await page.waitForTimeout(350);
  await acts(page).filter({ hasText: /Raise|Bet/ }).click();
  await page.waitForTimeout(350);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.waitForTimeout(350);
  await acts(page).filter({ hasText: /Raise|Bet/ }).click();
  await bet(page);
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
      const all = page.locator('.sizer .act').last();
      await page.waitForTimeout(350);
      if (await all.count()) await all.click();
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
  // Beaten, Robin joins the list. Not yet, Robin's still next.
  if (won) {
    const robin = page.locator('.row').filter({ hasText: 'Robin' });
    await expect(robin).toContainText(/Beaten$/);
    await robin.click();
  } else {
    await expect(page.getByRole('heading', { name: 'Next: Robin' })).toBeVisible();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
  }
  // Won or lost, there's another match to be had.
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.locator('.count')).toHaveText('Hand 1');
  await expect(page.locator('.seat.you .seat-chips')).toHaveText(/^3[89] chips$/);
  // Your chips are drawn too, one for one.
  const mine = Number.parseInt((await page.locator('.seat.you .seat-chips').textContent())!, 10);
  await expect(page.locator('.felt > .pile').last().locator('ellipse')).toHaveCount(mine);
});

test('the words fit above the buttons on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await known(page, { seats: '6' });
  for (const where of ['#match-robin', '#table']) {
    await myTurn(page, where);
    // Both at once: the coach's answer can arrive, and redraw them, between two looks.
    const [words, bar] = await page.evaluate(() => [document.querySelector('.study-side h2')!.getBoundingClientRect().bottom, document.querySelector('.study-bar')!.getBoundingClientRect().top] as const);
    expect(words, where).toBeLessThan(bar);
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
  for (const id of ['cards', 'order', 'hand', 'seven', 'start', 'position', 'outs', 'price', 'reads', 'bet', 'size', 'luck', 'home', 'story']) {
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

test('a double tap never plays a choice you didn’t see', async ({ page }) => {
  await known(page, { coach: 'off' });
  await myTurn(page, '#match-kit');
  await canRaise(page);
  const before = await page.locator('.seat.you .seat-chips').textContent();
  const box = (await acts(page).filter({ hasText: /Raise|Bet/ }).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(x, y);
  await page.mouse.click(x, y);
  await page.waitForTimeout(500);
  await expect(page.locator('.sizer')).toBeVisible();
  await expect(page.locator('.seat.you .seat-chips')).toHaveText(before!);
});

test('all in: both hands are turned up and the cards come one at a time', async ({ page }) => {
  test.setTimeout(90_000);
  // Aces against kings, everyone's chips in before the flop.
  const id = 'suspense';
  const cards = [48, 49, 44, 45, 0, 5, 10, 15, 20];
  const round = { id, players: ['robin'], start: { stacks: [40, 40], button: 1, cards }, actions: [40] };
  await known(page, { coach: 'off', matches: { robin: { won: 0, lost: 1, session: { players: ['robin'], button: 1, count: 3, bought: 0, round } } } });
  await page.goto('/#match-robin');
  await acts(page).filter({ hasText: /^Call/ }).click();
  await expect(page.getByRole('heading', { name: /from here$/ })).toBeVisible();
  await expect(page.locator('.middle .card:not(.space)')).toHaveCount(0);
  await expect(page.locator('.seat .card.back')).toHaveCount(0);
  await expect(page.locator('.seat').first().getByText('Pair', { exact: true })).toBeVisible();
  await expect(page.locator('.middle .card:not(.space)')).toHaveCount(3);
  await expect(page.locator('.middle .card:not(.space)')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'You beat Robin!' })).toBeVisible();
  await page.goto('/#today');
  await expect(page.locator('.row').filter({ hasText: 'Robin' })).toContainText('Beaten');
});

test('two tabs don’t undo each other', async ({ page, context }) => {
  await known(page);
  const other = await context.newPage();
  await other.goto('/#options');
  await page.goto('/#options');
  await other.getByRole('button', { name: 'Dark', exact: true }).click();
  await page.waitForTimeout(200);
  await page.getByRole('group', { name: 'Players at the big table' }).getByRole('button', { name: '4' }).click();
  await page.waitForTimeout(200);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Dark', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Players at the big table' }).getByRole('button', { name: '4' })).toHaveAttribute('aria-pressed', 'true');
});

test('the table can be seen on a phone held sideways', async ({ page }) => {
  await known(page);
  for (const [width, height] of [[568, 320], [667, 375], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    for (const where of ['#match-robin', '#table']) {
      await myTurn(page, where);
      const seen = await page.evaluate(() => ({ cards: [...document.querySelectorAll('.middle .card, .seat.you .card')].map((e) => e.getBoundingClientRect()).map((b) => [b.width, b.bottom] as const), bar: document.querySelector('.study-bar')!.getBoundingClientRect().bottom, wide: document.documentElement.scrollWidth > innerWidth }));
      for (const [w, bottom] of seen.cards) {
        expect(w, `${width} ${where}`).toBeGreaterThan(22);
        expect(bottom, `${width} ${where}`).toBeLessThanOrEqual(height);
      }
      expect(seen.bar).toBeLessThanOrEqual(height + 1);
      expect(seen.wide).toBe(false);
    }
  }
});

test('anyone who knows the rules can skip the practice, before it or during it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await expect(page.getByRole('heading', { name: 'Practice 1 of 3' })).toBeVisible();
  await page.goto('/#today');
  await expect(page.getByRole('button', { name: 'Carry on' })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip the practice' });
  await skip.click();
  await expect(page.getByRole('heading', { name: 'You and Robin' })).toBeVisible();
  await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
  await page.goto('/#today');
  await expect(skip).toHaveCount(0);

  // The same from the very first screen, and it stays skipped.
  await page.goto('/#options');
  await page.getByRole('button', { name: 'Start over from the beginning' }).click();
  await page.getByRole('button', { name: 'Start over', exact: true }).click();
  await skip.click();
  await expect(page.getByRole('heading', { name: 'You and Robin' })).toBeVisible();
  await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'You and Robin' })).toBeVisible();
});

test('each button’s name sits level with what it does', async ({ page }) => {
  await known(page, { coach: 'off' });
  await myTurn(page);
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  // Both at once, because the answer is still sliding into view.
  const gaps = await page.locator('.choices > div').evaluateAll((rows) => rows.map((row) => {
    const [name, does] = [...row.children].map((e) => {
      const words = document.createRange();
      words.selectNodeContents(e);
      return (words.getClientRects()[0] as DOMRect).y;
    }) as [number, number];
    return Math.abs(name - does);
  }));
  expect(gaps.length).toBeGreaterThan(1);
  for (const gap of gaps) expect(gap).toBeLessThan(1);
});

test('a hint outlines the cards that make your hand, and only while it’s open', async ({ page }) => {
  // Aces, and nothing that goes with them in the middle.
  const round = { id: 'aces', players: ['robin'], start: { stacks: [40, 40], button: 1, cards: [48, 49, 44, 41, 0, 5, 10, 15, 20] }, actions: [0, 0] };
  await known(page, { coach: 'off', matches: { robin: { won: 0, lost: 1, session: { players: ['robin'], button: 1, count: 3, bought: 0, round } } } });
  await myTurn(page);
  await expect(page.getByRole('heading', { name: 'A pair of aces' })).toBeVisible();
  const made = page.locator('.felt .card.made');
  await expect(made).toHaveCount(0);
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(made).toHaveCount(2);
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(made).toHaveCount(0);
});

test('a hint asked for early is all in view when it comes, even on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  // Four diamonds, and a bet to pay.
  const round = { id: 'price', players: ['robin'], start: { stacks: [40, 40], button: 1, cards: [50, 22, 44, 41, 46, 30, 1, 15, 20] }, actions: [0, 0, 0, 4] };
  await known(page, { coach: 'off', matches: { robin: { won: 0, lost: 1, session: { players: ['robin'], button: 1, count: 3, bought: 0, round } } } });
  await page.goto('/#match-robin');
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.locator('.hint .odds-bar')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelector('.hint .good')!.getBoundingClientRect().bottom <= document.querySelector('.study-bar')!.getBoundingClientRect().top + 1)).toBe(true);
});

/** Whatever the hint says, it's drawn, with something to go on, and the answer is in view. */
async function explained(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.locator('.hint .good')).toHaveText(/^(Fold|Check|Call|Bet|Raise|All in)/, { timeout: 15_000 });
  const lines = page.locator('.hint .weigh dl > div');
  const says = (await lines.allTextContents()).join(' / ');
  expect(await lines.count(), says).toBeGreaterThanOrEqual(2);
  expect(says).toMatch(/\d|almost/);
  await expect.poll(() => page.evaluate(() => document.querySelector('.hint .good')!.getBoundingClientRect().bottom <= document.querySelector('.study-bar')!.getBoundingClientRect().top + 1)).toBe(true);
  const { fill, mark, wide } = await page.evaluate(() => {
    const bar = document.querySelector('.hint .odds-bar')!;
    const width = [...bar.querySelectorAll('i')].reduce((a, e) => a + Number.parseFloat(e.style.width), 0);
    const b = bar.querySelector('b');
    return { fill: width, mark: b ? Number.parseFloat(b.style.left) : undefined, wide: document.documentElement.scrollWidth > innerWidth };
  });
  expect(wide).toBe(false);
  const answer = (await page.locator('.hint .good').textContent())!;
  if (mark !== undefined && (answer.startsWith('Call') ? fill < mark - 0.01 : answer.startsWith('Fold') && fill > mark + 0.01)) expect(says).toContain('But');
}

for (const where of ['match-robin', 'match-noor', 'match-kit', 'match-alex', 'match-sam', 'table']) {
  test(`every hint gives its reasons, hand after hand: ${where}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 360, height: 640 });
    await known(page, { coach: 'off', seats: '6' });
    await page.goto(`/#${where}`);
    let hints = 0;
    for (let i = 0; i < 40 && hints < 7; i++) {
      await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
      await page.waitForTimeout(350);
      if (await next(page).count()) { await next(page).click(); continue; }
      await explained(page);
      hints++;
      await acts(page).filter({ hasText: /Call|Check/ }).click();
    }
    expect(hints).toBe(7);
  });
}

test('a raise says it is the total, and fits a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await known(page, { coach: 'off', seats: '6' });
  await myTurn(page, '#table');
  await acts(page).filter({ hasText: /^Raise/ }).click();
  await expect(page.locator('.sizer .act').first()).toContainText(/\d+ in total$/);
  expect(await page.locator('.sizer .act').evaluateAll((all) => all.every((b) => b.scrollWidth <= b.clientWidth))).toBe(true);
});

test('betting far too much is stopped with what it risks and what it could win', async ({ page }) => {
  const round = { id: 'big', players: ['noor'], start: { stacks: [40, 40], button: 1, cards: [29, 2, 45, 34, 48, 26, 15, 9, 20] }, actions: [0, 0] };
  await known(page, { coach: 'on', matches: { robin: { won: 0, lost: 1 }, noor: { won: 0, lost: 1, session: { players: ['noor'], button: 1, count: 3, bought: 0, round } } } });
  await page.goto('/#match-noor');
  await acts(page).filter({ hasText: /^Bet/ }).click();
  await page.waitForTimeout(350);
  await page.locator('.sizer .act').filter({ hasText: 'All in' }).click();
  await anyway(page).waitFor();
  await expect(page.locator('.weigh')).toContainText(/Your betrisk 38 to win 4/);
  await expect(page.locator('.weigh')).toContainText(/Instead(risk \d+ to win 4|risk nothing)/);
});

test('words are explained only when asked, and the explanation can be put away', async ({ page }) => {
  await known(page, { coach: 'off', told: ['blinds'] });
  await myTurn(page);
  const help = page.getByRole('button', { name: 'Help', exact: true });
  const text = page.locator('.say-note');
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  await expect(text).toHaveCount(0);
  await help.click();
  await expect(help).toHaveAttribute('aria-pressed', 'true');
  await expect(text).toBeInViewport({ ratio: 1 });
  // One answer at a time.
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(text).toHaveCount(0);
  await help.click();
  await expect(text).toHaveCount(1);
  // Choosing a size starts afresh, and then Help is about the sizes.
  await page.waitForTimeout(350);
  await acts(page).filter({ hasText: /Raise|Bet/ }).click();
  await expect(text).toHaveCount(0);
  await help.click();
  expect(await page.locator('.choices dt').allTextContents()).toEqual(await page.locator('.sizer .act b').allTextContents());
  await help.click();
  await expect(page.locator('.choices')).toHaveCount(0);
});

test('your turn is two short lines, and nothing else until you ask', async ({ page }) => {
  await known(page, { coach: 'off' });
  await myTurn(page);
  expect((await page.locator('.study-side').innerText()).split(/\s+/).length).toBeLessThanOrEqual(16);
});

test('one-on-one, the chips line up down the left, each beside its own cards', async ({ page }) => {
  await known(page);
  await myTurn(page);
  const box = async (at: string) => (await page.locator(at).boundingBox()) as { x: number; y: number; width: number; height: number };
  // The first chip of each pile, and the words under the pot.
  const starts = await page.locator('.felt .pile, .pot-text').evaluateAll((els) => els.map((e) => (e.querySelector('ellipse') ?? e).getBoundingClientRect().x));
  expect(starts).toHaveLength(4);
  for (const x of starts) expect(Math.abs(x - (starts[0] as number))).toBeLessThan(2);
  const size = (at: string) => page.locator(at).evaluate((e) => getComputedStyle(e).fontSize);
  expect(await size('.pot-text')).toBe(await size('.middle-name'));
  const [pot, middle] = [await box('.pot'), await box('.middle')];
  expect(pot.x + pot.width).toBeLessThanOrEqual(middle.x);
  expect(Math.abs(pot.y + pot.height - (middle.y + middle.height))).toBeLessThan(2);
});

test('the words behind the game can be looked up', async ({ page }) => {
  await page.goto('/#learn');
  await page.getByRole('link', { name: /Poker words/ }).click();
  await expect(page.getByText('Nobody knows who named it', { exact: false })).toBeVisible();
  await page.goto('/#match-constructor');
  await expect(page.getByRole('button', { name: 'Deal me in' })).toBeVisible();
});

test('what a chance is made of is shown at the table, and the back button leads back to the same cards', async ({ page }) => {
  await known(page);
  await page.goto('/#today');
  await page.locator('.row').filter({ hasText: 'Noor' }).click();
  await acts(page).first().or(next(page)).first().waitFor({ timeout: 20_000 });
  const mine = () => page.locator('.seat.you .card').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const before = await mine();
  if (await acts(page).count()) {
    await page.getByRole('button', { name: 'Hint' }).click();
    const how = page.getByRole('button', { name: 'Count the cards' });
    await how.click({ timeout: 15_000 });
    await expect(page.locator('.worked h3').first()).toHaveText('Cards that help you');
    await expect(page.locator('.worked .pip.helps').first()).toBeVisible();
    await expect(page.locator('.worked .pip.seen')).toHaveCount(2);
    await expect(page.locator('.worked')).toContainText(/You’ll get one \d+% of the time/);
    await how.click();
    await expect(page.locator('.worked')).toHaveCount(0);
  }
  await page.goBack();
  await expect(page).toHaveURL(/#today$/);
  await expect(page.getByRole('heading', { name: 'Play the computer' })).toBeVisible();
  await page.goForward();
  await expect(page.locator('.seat.you')).toBeVisible();
  expect(await mine()).toEqual(before);
  await page.goto('/#lesson-outs');
  await expect(page.locator('.study h1')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.seat.you')).toBeVisible();
  expect(await mine()).toEqual(before);
});

test('starting over asks first, then goes back to the first practice round', async ({ page }) => {
  await known(page);
  await page.goto('/#options');
  await page.getByRole('button', { name: 'Start over from the beginning' }).click();
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await page.goto('/#today');
  await expect(page.getByRole('heading', { name: 'Play the computer' })).toBeVisible();
  await page.goto('/#options');
  await page.getByRole('button', { name: 'Start over from the beginning' }).click();
  await page.getByRole('button', { name: 'Start over', exact: true }).click();
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await expect(page.getByRole('heading', { name: 'Practice 1 of 3' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Practice 1 of 3' })).toBeVisible();
});

test('the screen stays on at the table, in a lesson and looking back, and only there', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await page.addInitScript(() => {
    const w = window as unknown as { held: number; most: number; refuse: boolean; hide: (on: boolean) => void };
    const locks = new Set<{ released: boolean; release: () => Promise<void> }>();
    const count = () => { w.held = locks.size; w.most = Math.max(w.most, locks.size); };
    Object.assign(w, { held: 0, most: 0, refuse: false });
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      await Promise.resolve();
      if (w.refuse || document.visibilityState !== 'visible') throw new DOMException('No', 'NotAllowedError');
      const lock = { released: false, release: async () => { lock.released = true; locks.delete(lock); count(); } };
      locks.add(lock);
      count();
      return lock;
    } } });
    let hidden = false;
    Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
    w.hide = (on) => {
      hidden = on;
      if (on) for (const l of [...locks]) void l.release();
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });
  const on = (n: number) => expect.poll(() => page.evaluate(() => (window as unknown as { held: number }).held)).toBe(n);
  const refuse = (no: boolean) => page.evaluate((x) => { (window as unknown as { refuse: boolean }).refuse = x; }, no);
  const hide = (yes: boolean) => page.evaluate((x) => (window as unknown as { hide: (on: boolean) => void }).hide(x), yes);
  const touch = () => page.locator('main').dispatchEvent('pointerdown');
  await known(page);
  await touch();
  await on(0);
  await myTurn(page);
  await on(1);
  await playOut(page);
  await on(1);
  // Thinking for a while is fine; being gone isn't. A touch brings it back.
  await touch();
  await page.clock.fastForward('04:00');
  await on(1);
  await page.clock.fastForward('01:30');
  await on(0);
  await touch();
  await on(1);
  // Another app, and back. A phone saving its battery says no, until it doesn't.
  await hide(true);
  await on(0);
  await hide(false);
  await on(1);
  await hide(true);
  await refuse(true);
  await hide(false);
  await touch();
  await on(0);
  await refuse(false);
  await touch();
  await on(1);
  // Lists and settings let it sleep; a lesson and an old hand don't.
  await page.goto('/#options');
  await on(0);
  await touch();
  await on(0);
  await page.goto('/#lesson-price');
  await on(1);
  await page.goto('/#hands');
  await on(0);
  await page.locator('a[href^="#hand-"]').first().click();
  await on(1);
  expect(await page.evaluate(() => (window as unknown as { most: number }).most)).toBe(1);
});

test('how rare a hand is, and where it’s from, is told a step at a time and leads back to the lesson', async ({ page }) => {
  await page.goto('/#lesson-cards');
  const go = page.locator('.study-bar').getByRole('button', { name: 'Next', exact: true });
  const head = page.locator('.study-side h2');
  while ((await head.textContent()) !== 'Five in a row') await go.click();
  const [rare, past] = [page.getByRole('button', { name: 'Why is it rare?' }), page.getByRole('button', { name: 'Where it’s from' })];
  await rare.click();
  await expect(rare).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.ladder .on')).toHaveCount(50);
  await go.click();
  await expect(page.locator('.total b')).toHaveText('10,240');
  await go.click();
  await expect(page.locator('.total b')).toHaveText('10,200');
  await go.click();
  await expect(page.locator('.key')).toHaveText('Straight 39Three of a kind 211');
  // The other one takes its place; tapping it again puts the lesson back.
  await past.click();
  await expect(rare).toHaveAttribute('aria-pressed', 'false');
  await expect(head).toHaveText('It means one after another');
  await past.click();
  await expect(head).toHaveText('Five in a row');
  // Back from the first step closes it, and Next after the last goes on.
  await rare.click();
  await page.getByRole('button', { name: 'Previous step' }).click();
  await expect(head).toHaveText('Five in a row');
  await past.click();
  await go.click();
  await go.click();
  await expect(head).toHaveText('The ace fits at both ends');
});
