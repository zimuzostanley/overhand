import { expect, test, type Page } from '@playwright/test';

const panel = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });
const ask = async (page: Page) => {
  await page.locator('.bar-top .ask-open').click();
  await expect(panel(page)).toBeVisible();
};
const token = 'z'.repeat(32);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
test.beforeEach(({ page }) => {
  page.on('pageerror', e => { throw e; });
});

test('the counting lesson marks a flush draw, changes streets and never changes the real board', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', r => { if (r.method() === 'POST') sent.push(r.url()); });
  await page.goto('/#lesson-outs');
  await ask(page);
  await button(page, 'Count cards').click();
  await button(page, 'Flush, 9 cards').click();
  await expect(panel(page).locator('.pip.seen')).toHaveCount(5);
  await expect(panel(page).locator('.pip.helps')).toHaveCount(9);
  await expect(panel(page).locator('.ask-bar').first()).toContainText('19%');
  await expect(panel(page).locator('.ask-bar').nth(1)).toContainText('35%');
  await expect(panel(page).locator('.katex').first()).toBeHidden();
  await panel(page).getByText('Show the maths').first().click();
  await expect(panel(page).locator('.katex').first()).toBeVisible();
  await button(page, 'Count with me').click();
  await expect(panel(page).locator('.current')).toHaveCount(1);
  await button(page, 'Pause count').click();
  await expect(button(page, 'Resume count')).toBeVisible();
  await button(page, 'Try three of spades').click();
  await expect(panel(page).locator('.ask-cards')).toContainText('Turn');
  await button(page, 'Flush, 9 cards').click();
  await expect(panel(page).locator('.ask-bar').first()).toContainText('20%');
  await button(page, 'Try queen of hearts, marked').click();
  await expect(panel(page).locator('.ask-cards')).toContainText('River');
  await expect(panel(page).locator('.ask-holding')).toContainText('flush');
  await expect(panel(page)).toContainText('All the cards are out');
  await button(page, 'Back to the real hand').click();
  await expect(panel(page).locator('.ask-cards')).toContainText('Flop');
  await button(page, 'Pot odds').click();
  await expect(panel(page).locator('.ask-bar').first()).toContainText('25%');
  await panel(page).getByRole('slider', { name: 'You pay to call' }).press('ArrowRight');
  await expect(panel(page).locator('.ask-bar').first()).toContainText('26%');
  await expect(panel(page)).toContainText('Fold: calling loses 0.8 chips on average');
  await panel(page).getByRole('slider', { name: 'You pay to call' }).press('Home');
  await expect(panel(page)).toContainText('Staying in is free');
  await button(page, 'Ask about this price').click();
  await expect(panel(page).getByLabel('Question')).toHaveValue(/call of 0/);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator('.progress')).toContainText('1 of 9');
  expect(sent).toEqual([]);
});

test('without a connection, the next-card filters count only the highlighted cards', async ({ page }) => {
  await page.setViewportSize({width: 320, height: 630});
  await page.goto('/#lesson-outs');
  await ask(page);
  await expect(button(page, 'Connect AI')).toBeVisible();
  await button(page, 'Count cards').click();
  const marked = panel(page).locator('.study-deck .helps');
  await expect(button(page, 'Any of these, 15 cards')).toHaveAttribute('aria-pressed', 'true');
  await expect(marked).toHaveCount(15);
  await button(page, 'Try ace of clubs, marked').click();
  await button(page, 'Two pair, 3 cards').click();
  await expect(marked).toHaveCount(3);
  for (const cell of await marked.all()) await expect(cell).toHaveAccessibleName(/^Try seven of /);
  const meaning = panel(page).locator('.count-detail');
  await expect(meaning).toHaveText('Any of the 3 sevens gives you two pair.');
  await button(page, 'Flush, 9 cards').click();
  await expect(marked).toHaveCount(9);
  await expect(meaning).toHaveText('Any of the 9 hearts gives you a flush.');
  // The line under the cards says what they're worth, and goes to the sum.
  await panel(page).locator('.ask-holding button').click();
  await expect(panel(page).getByRole('heading', { name: 'How often would you win?' })).toBeInViewport();
  await expect(panel(page)).not.toContainText('·');
  expect(await panel(page).locator('.ask-scroll').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('pairing, switching, cancellation and failure stay separate from saved API credentials', async ({ page }) => {
  const sent: string[] = [];
  let waiting = false;
  await page.addInitScript(() => localStorage.setItem('overhand-ai', JSON.stringify({ active: 'openai', keys: { openai: { key: 'secret-token', choices: ['gpt-5'], model: 'gpt-5' } } })));
  await page.route('https://api.openai.com/**', () => { throw Error('unexpected API call'); });
  await page.route('http://127.0.0.1:47831/ask-local/**', async route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    expect(r.headers()['x-overlearn']).toBe(token);
    expect(r.postData()).not.toContain('secret-token');
    if (r.url().endsWith('/cancel')) return route.fulfill({ headers: cors, json: { stopped: true } });
    const { provider, context } = r.postDataJSON();
    sent.push(provider);
    if (!context) return route.fulfill({ json: { ready: true }, headers: cors });
    const info = JSON.parse(context.system.split('\n\n').at(-1));
    expect(info.cards.mine).toEqual(['ace of spades', 'king of hearts']);
    expect(info.cards.shared).toEqual([]);
    expect(Object.keys(info.cards).sort()).toEqual(['bestFive','holding','improvementCardsByStrongestNewCategory','mine','shared','showdownAgainstOneRandomHand','street','unseen','hitOneOfThoseCards'].sort());
    // The scripted turn and river must be unknown. The ace of diamonds is
    // also a possible pairing card, on equal footing with the other five.
    expect(info.cards.improvementCardsByStrongestNewCategory).toEqual({
      Pair: ['king of spades', 'king of diamonds', 'king of clubs', 'ace of hearts', 'ace of diamonds', 'ace of clubs'],
    });
    expect(r.postData()).not.toMatch(/Robin|eight of spades|seven of spades|five of spades|nine of diamonds|stacks|roomId/);
    if (waiting) return;
    if (provider === 'claude-code') return route.fulfill({ status: 429, json: { error: 'Claude Code reached its weekly usage limit.' }, headers: cors });
    return route.fulfill({ headers: cors, json: { calls: [], text: '**Pair**\n1. Count the ranks.\n2. Divide.\n\\[\\frac{6}{50}\\]\n<img src=x onerror=alert(1)>' } });
  });
  await page.goto('/#computer=' + token);
  await expect(page.getByRole('button', { name: 'ChatGPT via Codex' })).toBeVisible();
  expect(sent).toEqual([]);
  expect(page.url()).not.toContain(token);
  await page.getByRole('button', { name: 'ChatGPT via Codex' }).click();
  await expect(page.locator('.ask-setup')).toContainText('is ready');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(token);
  await page.goto('/#match-robin');
  await page.locator('.seat.you .card').first().click();
  const field = panel(page).getByLabel('Question');
  await expect(field).toHaveValue(/ace of spades/);
  await expect(panel(page)).not.toContainText('ChatGPT via Codex');
  await field.pressSequentially(' fcrn');
  await field.press('Enter');
  await expect(panel(page).locator('strong').filter({ hasText: 'Pair' })).toBeVisible();
  await expect(panel(page).locator('ol li')).toHaveCount(2);
  await expect(panel(page).locator('.katex')).toHaveCount(1);
  await expect(panel(page).locator('img')).toHaveCount(0);
  await button(page, 'AI settings').click();
  await button(page, 'Claude Code').click();
  await field.fill('Count again.');
  await field.press('Enter');
  await expect(panel(page).getByRole('alert')).toContainText('weekly usage limit');
  await expect(field).toHaveValue('Count again.');
  await expect(panel(page)).not.toContainText('My computer');
  await field.fill('Unsent draft');
  waiting = true;
  await button(page, 'Try again').click();
  await expect.poll(() => sent.length).toBe(5);
  await expect(button(page, 'Stop')).toHaveCount(0);
  await expect(field).toHaveValue('Unsent draft');
  const cancelled = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/ask-local/cancel'));
  await button(page, 'Close coach').click();
  await cancelled;
  await expect(page.locator('.study-side')).toContainText('The bottom row is yours');
  expect(sent).toEqual(['codex', 'codex', 'claude-code', 'claude-code', 'claude-code']);
});

for (const [name, host, id] of [['OpenAI', 'api.openai.com', 'gpt-5'], ['Claude', 'api.anthropic.com', 'claude-test'], ['Gemini', 'generativelanguage.googleapis.com', 'gemini-3-pro']] as const) {
  test(name + ' checks the key, answers from a lesson and can be removed', async ({ page }) => {
    let requests = 0;
    await page.route('https://' + host + '/**', async route => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      requests++;
      if (req.url().includes('/models')) return route.fulfill({ headers: cors, json: { data: [{ id }], has_more: false } });
      const text = 'Count nine hearts.';
      expect(req.postDataJSON().model).toBe(id);
      expect(req.postData()).toContain('king of hearts');
      const json = name === 'Claude' ? { stop_reason: 'end_turn', content: [{ type: 'text', text }] } :
        name === 'OpenAI' ? { object: 'response', status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] } :
        { choices: [{ finish_reason: 'stop', message: { content: text } }] };
      return route.fulfill({ headers: cors, json });
    });
    await page.goto('/#lesson-outs');
    await ask(page);
    await button(page, 'Connect AI').click();
    await button(page, 'API key').click();
    await button(page, name).click();
    await panel(page).getByLabel('API key').fill('test-key');
    await button(page, 'Use ' + name).click();
    await panel(page).getByLabel('Question').fill('How many hearts?');
    await button(page, 'Send').click();
    await expect(panel(page)).toContainText('Count nine hearts.');
    await button(page, 'AI settings').click();
    await expect(panel(page).getByLabel('Model')).toHaveValue(id);
    await button(page, 'Remove key').click();
    await expect(panel(page)).toContainText('No AI connected');
    expect(requests).toBe(2);
  });
}

test('save and replay a local count with the same target after reload', async ({page})=>{
  const sent: string[] = [];
  page.on('request',r=>{ if(r.method()==='POST') sent.push(r.url()); });
  await page.goto('/#lesson-outs');
  await ask(page);
  await button(page,'Count cards').click();
  await button(page,'Flush, 9 cards').click();
  await button(page,'Save drill to Learn').click();
  await expect(button(page,'Remove from Learn')).toBeVisible();
  await page.goto('/#learn');
  await page.reload();
  await page.locator('.saved-drill summary').click();
  await page.getByLabel('Your count').fill('9');
  await page.getByRole('button',{name:'Check count'}).click();
  await expect(page.locator('.saved-drill [role=status]')).toContainText('Correct9 of the 47 cards you can’t see, or 19%');
  await page.getByRole('button',{name:'Review count'}).click();
  await expect(button(page,'Flush, 9 cards')).toHaveAttribute('aria-pressed','true');
  await page.reload();
  await page.locator('.saved-drill summary').click();
  await page.getByRole('button',{name:'Remove drill'}).click();
  await expect(page.locator('.saved-drill')).toHaveCount(0);
  expect(sent).toEqual([]);
});

test('a double tap and a reload recover the same computer answer for this hand', async ({ page }) => {
  await page.addInitScript(token => {
    sessionStorage.setItem('ai-computer', token);
    localStorage.setItem('overhand-ai', JSON.stringify({ active:'codex', keys:{} }));
  }, token);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/assets/equity.worker-*.js', async route => {
    await held;
    await route.continue();
  });
  const jobs: string[] = [];
  let deliver = false;
  await page.route('http://127.0.0.1:47831/ask-local/**', route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status:204, headers:cors });
    if (r.url().endsWith('/answer')) {
      jobs.push(r.postDataJSON().job);
      return route.fulfill({ status:202, headers:cors, json:{ pending:true } });
    }
    expect(r.url()).toContain('/result');
    expect(r.postDataJSON()).toEqual({ job:jobs[0] });
    if (!deliver) return route.abort();
    return route.fulfill({ headers:cors, json:{ calls:[], text:'Recovered hand odds.' } });
  });
  await page.goto('/#lesson-outs');
  await ask(page);
  const field = panel(page).getByLabel('Question');
  const form = panel(page).locator('.ask-compose');
  const height = (await form.boundingBox())!.height;
  expect(height).toBeLessThanOrEqual(53);
  await field.fill('Which hearts?');
  await field.press('Shift+Enter');
  await field.pressSequentially('And why?');
  expect((await form.boundingBox())!.height).toBeGreaterThan(height);
  await field.fill('How many cards improve this hand?');
  const box = (await button(page, 'Send').boundingBox())!;
  const left = (await field.boundingBox())!.x;
  await button(page, 'Send').click();
  await page.mouse.click(box.x + box.width/2, box.y + box.height/2);
  await expect(panel(page).getByRole('status')).toHaveText('Counting');
  const spinner = panel(page).getByRole('status').locator('.ask-wait');
  await expect(spinner).toHaveCSS('width', '11px');
  await expect(form.locator('.ask-wait')).toHaveCount(0);
  expect((await spinner.boundingBox())!.y).toBeLessThan((await form.boundingBox())!.y);
  expect((await form.boundingBox())!.height).toBe(height);
  await expect(form.getByRole('button')).toHaveCount(0);
  expect((await field.boundingBox())!.x).toBe(left);
  expect(jobs).toHaveLength(0);
  // The request is blocked until the equity worker can run.
  const started = page.waitForRequest('**/ask-local/result', { timeout: 15000 });
  release();
  await started;
  await expect(panel(page).getByRole('status')).toHaveText('Thinking');
  await expect(button(page, 'Stop')).toHaveCount(0);
  await page.reload();
  deliver = true;
  await expect(panel(page)).toContainText('Recovered hand odds.', { timeout:15000 });
  await expect(button(page, 'Send')).toBeVisible();
  expect(jobs).toHaveLength(1);
});
