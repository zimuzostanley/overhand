import base from './playwright.config';

// The same tests against the public site: npx playwright test -c playwright.live.config.ts
export default { ...base, workers: 4, webServer: undefined, use: { ...base.use, baseURL: 'https://overcard.overboard.workers.dev' } };
