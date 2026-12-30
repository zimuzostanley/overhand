import { paired, programs, request, type Program } from './computer.ts';
import { signal } from '../dom.ts';

export const companies = { claude: 'Claude', openai: 'OpenAI', gemini: 'Gemini' } as const;
export type Company = keyof typeof companies;
export type Provider = Company | Program;
export const names = { ...programs, ...companies };
export const local = (p: Provider): p is Program => Object.hasOwn(programs, p);
type Key = { key: string; model: string; choices: string[] };
interface Setup {
  active: Provider | null;
  keys: Partial<Record<Company, Key>>;
}
const store = 'overhand-ai';
function load(): Setup {
  try {
    const saved = JSON.parse(localStorage.getItem(store) ?? 'null') as Setup;
    if (saved?.keys && (!saved.active || Object.hasOwn(names, saved.active))) return saved;
  } catch { /* private browsing */ }
  return { active: null, keys: {} };
}
export const setup = signal(load());
export const active = (): Provider | null => {
  const { active, keys } = setup();
  return active && (local(active) ? paired() : keys[active]?.key) ? active : null;
};
export function save(next: Setup): void {
  setup.set(next);
  try { localStorage.setItem(store, JSON.stringify(next)); } catch { /* keep for this page */ }
}

async function claude(apiKey: string) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 0 });
}

async function openAI(apiKey: string, google: boolean) {
  const { default: OpenAI } = await import('openai');
  return new OpenAI({
    apiKey, dangerouslyAllowBrowser: true, maxRetries: 0,
    ...(google ? {
      baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      fetch: (url: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        for (const k of [...headers.keys()]) if (k.startsWith('x-stainless-')) headers.delete(k);
        return fetch(url, { ...init, headers });
      },
    } : {}),
  });
}

export async function models(company: Company, key: string, signal: AbortSignal) {
  const ids: string[] = [];
  if (company === 'claude') {
    for await (const model of (await claude(key)).models.list({}, { signal })) ids.push(model.id);
  } else {
    const google = company === 'gemini';
    for await (const m of (await openAI(key, google)).models.list({ signal })) {
      const id = m.id.replace(/^models\//, '');
      if ((google ? /^gemini-\d/ : /^(gpt-\d|o\d|chatgpt)/).test(id) && !/audio|image|tts|realtime|embedding|live|transcribe|instruct|search/.test(id)) ids.push(id);
    }
  }
  return [...new Set(ids)];
}

export type Turn = { role: 'user' | 'assistant'; text: string };
export async function answer(provider: Provider, system: string, turns: Turn[], signal: AbortSignal): Promise<string> {
  if (local(provider)) {
    const reply = await request(paired(), provider, signal, { system, turns, tools: [], results: [] });
    if (!reply.calls?.length && reply.text?.trim()) return reply.text.trim();
    throw new Error('Your computer could not finish this answer.');
  }
  const { key, model } = setup.peek().keys[provider]!;
  const messages = turns.map(({ role, text }) => ({ role, content: text }));
  let text: string | undefined;
  if (provider === 'claude') {
    const res = await (await claude(key)).messages.create({ model, system, max_tokens: 4096, messages }, { signal });
    if (res.stop_reason === 'end_turn') text = res.content.map(block => block.type === 'text' ? block.text : '').join('');
  } else if (provider === 'openai') {
    const res = await (await openAI(key, false)).responses.create({ model, instructions: system, input: messages, store: false }, { signal });
    if (res.status === 'completed') text = res.output_text;
  } else {
    const res = await (await openAI(key, true)).chat.completions.create({ model, messages: [{ role: 'system', content: system }, ...messages] }, { signal });
    const top = res.choices[0];
    if (top?.finish_reason === 'stop') text = top.message.content ?? '';
  }
  if (!text?.trim()) throw new Error('Incomplete answer');
  return text.trim();
}

export function problem(provider: Provider, error: unknown): string {
  if (local(provider) && error instanceof Error) return error.message;
  const status = (error as { status?: number })?.status;
  if (status === 429) return names[provider] + ' reached its usage limit. Try again later or switch providers.';
  if (status === 401 || status === 403 || status === 400) return names[provider] + ' rejected the request. Check the API key and model.';
  return 'Could not get a response from ' + names[provider] + '. Check your connection and model, then try again.';
}
