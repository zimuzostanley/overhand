// Pictures of every screen, phone and desktop, for a person to look at: .look/
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:4184';
mkdirSync('.look', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const LESSONS = ['cards', 'order', 'hand', 'seven', 'start', 'position', 'outs', 'price', 'reads', 'ways', 'bet', 'size', 'luck', 'home', 'story'];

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

const [, , , only = ''] = process.argv;
const jobs: Promise<void>[] = [];
for (const kind of ['phone', 'desktop'] as const) {
  if (only !== 'play') for (const id of LESSONS) {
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
  // The way in, a match with each player, and the big table.
  for (const where of ['match-robin', 'match-noor', 'match-kit', 'match-alex', 'table']) {
    jobs.push(shoot(kind, async (page, shot) => {
      await page.goto(base);
      if (where === 'match-robin') await shot('today-first');
      await page.goto(`${base}/#${where}`);
      const act = page.locator('.study-bar .act:enabled');
      const anyway = page.getByRole('button', { name: /anyway$/ });
      const next = page.locator('.study-bar').getByRole('button', { name: /^(Next hand|Start the match|Play again|Play \w+)$/ }).last();
      for (let n = 1, hand = 0, stops = 0; n < 34 && hand < 7; n++) {
        const more = page.locator('.study-bar').getByRole('button', { name: 'Next', exact: true });
        await act.first().or(next).or(anyway).or(more).first().waitFor({ timeout: 40_000 });
        for (let k = 1; await more.count(); k++) {
          await shot(`${where}-${String(n).padStart(2, '0')}-step${k}`);
          await more.click();
        }
        await page.waitForTimeout(500);
        await shot(`${where}-${String(n).padStart(2, '0')}`);
        if (await next.count()) { hand++; await next.click(); }
        else if (await anyway.count()) await (stops++ % 2 ? anyway : page.getByRole('button', { name: 'Choose again' })).click();
        else if (n % 5 === 4 && (await act.filter({ hasText: /Raise|Bet/ }).count())) {
          await act.filter({ hasText: /Raise|Bet/ }).click();
          await page.waitForTimeout(350);
          if (await page.locator('.sizer').count()) { await shot(`${where}-size`); await page.locator('.sizer .act').first().click(); }
        } else if (n % 7 === 3) { await page.getByRole('button', { name: 'Hint', exact: true }).click(); await page.locator('.hint.answer').waitFor(); await shot(`${where}-help`); await act.filter({ hasText: /Call|Check/ }).click(); }
        else await act.filter({ hasText: /Call|Check/ }).click();
        await page.waitForTimeout(150);
      }
      for (const [hash, name] of [['today', 'today'], ['hands', 'hands'], ['learn', 'learn'], ['options', 'options'], ['words', 'words']] as const) {
        await page.goto(`${base}/#${hash}`);
        await shot(`${name}-${where}`);
      }
      await page.goto(`${base}/#hands`);
      if (await page.locator('.row').count()) { await page.locator('.row').first().click(); await shot(`review-${where}`); }
    }));
  }
}
for (const r of await Promise.allSettled(jobs)) if (r.status === 'rejected') console.log(String(r.reason).slice(0, 600));
await browser.close();
