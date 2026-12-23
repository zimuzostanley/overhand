// Pictures of every screen, phone and desktop, for a person to look at: .look/
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:4184';
mkdirSync('.look', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const LESSONS = ['cards', 'order', 'hand', 'seven', 'start', 'position', 'outs', 'price', 'reads', 'bet', 'size', 'luck', 'home'];

async function shoot(kind: 'phone' | 'desktop', work: (page: Page, shot: (n: string) => Promise<void>) => Promise<void>): Promise<void> {
  const context = await browser.newContext(kind === 'phone' ? { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, hasTouch: true } : { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(kind, 'ERROR', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log(kind, 'console', m.text()));
  await work(page, async (n) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: `.look/${kind}-${n}.png` });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (wide) console.log(kind, n, 'is too wide');
  });
  await context.close();
}

const jobs: Promise<void>[] = [];
for (const kind of ['phone', 'desktop'] as const) {
  for (const id of LESSONS) {
    jobs.push(shoot(kind, async (page, shot) => {
      await page.goto(`${base}/#lesson-${id}`);
      for (let i = 1; i < 22; i++) {
        await page.waitForSelector('.study');
        if (id === 'order' && i === 2) await page.getByRole('button', { name: 'Deal 5,000 hands' }).click();
        await shot(`lesson-${id}-${String(i).padStart(2, '0')}`);
        const show = page.locator('.study-side').getByRole('button', { name: 'Show me' });
        if (await show.count()) await show.click();
        const next = page.locator('.study-bar').getByRole('button', { name: 'Next', exact: true });
        if (!(await next.count())) break;
        await next.click();
      }
    }));
  }
  for (const seats of ['2', '4', '6']) {
    jobs.push(shoot(kind, async (page, shot) => {
      await page.goto(base);
      await shot('first');
      await page.goto(`${base}/#options`);
      await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: seats }).click();
      await shot('options');
      await page.goto(`${base}/#table`);
      const act = page.locator('.study-bar .act');
      const next = page.getByRole('button', { name: 'Next hand' });
      let hinted = 0;
      for (let turn = 0, hand = 0; hand < 4 && turn < 40; turn++) {
        await act.first().or(next).first().waitFor({ timeout: 40_000 });
        if (await next.count()) {
          await page.getByRole('button', { name: 'Look back' }).waitFor({ timeout: 15_000 }).catch(() => {});
          await shot(`play${seats}-${hand}-over`);
          hand++;
          await next.click();
          continue;
        }
        if (hinted++ < 5) {
          await shot(`play${seats}-turn${hinted}`);
          await page.getByRole('button', { name: 'Hint' }).click();
          await page.locator('p.answer').waitFor({ timeout: 15_000 });
          await shot(`play${seats}-hint${hinted}`);
          await page.getByRole('button', { name: 'Show me' }).click();
          await shot(`play${seats}-show${hinted}`);
        }
        if (hinted === 2 && (await page.getByRole('button', { name: /^(Raise|Bet)$/ }).count())) {
          await page.getByRole('button', { name: /^(Raise|Bet)$/ }).click();
          await shot(`play${seats}-size`);
          await page.locator('.sizer .act').click();
        } else await act.filter({ hasText: /Call|Check/ }).click();
      }
      await page.goto(`${base}/#hands`);
      await shot(`hands${seats}`);
      await page.locator('.row').last().click();
      await shot(`review${seats}`);
      const show = page.getByRole('button', { name: 'Show me' });
      if (await show.count()) await show.click();
      await shot(`review${seats}-shown`);
      await page.locator('.tabs a').first().evaluate((a: HTMLAnchorElement) => a.click());
      await shot(`today${seats}`);
      await page.goto(`${base}/#learn`);
      await shot('learn');
    }));
  }
}
for (const r of await Promise.allSettled(jobs)) if (r.status === 'rejected') console.log(String(r.reason).slice(0, 600));
await browser.close();
