import { runJob, forgetJobs, type JobRoute, type Receipt } from './jobs.ts';
// The helper on the user's own computer is shared with Overlearn. A setup
// link is only an invitation. Never contact or replace a computer on page load.
export const programs = { codex: 'ChatGPT via Codex', 'claude-code': 'Claude Code' } as const;
export type Program = keyof typeof programs;
export type Computer = Program | 'disconnected';
const name = /^[a-z0-9-]{1,63}\.[a-z0-9-]{1,63}\.ts\.net$/;
const code = /^[\w-]{32}$/;
const storage = 'ai-computer';
let invitation = '';
let temporary = '';

export function readLink(input: string): string {
  const target = input.trim().replace(/^https:\/\/(overhandpoker\.pages\.dev|overboard\.coach|overagain\.app|overlearn\.overboard\.workers\.dev)\/#computer=/, '');
  return name.test(target) || code.test(target) ? target : '';
}

export function takeLink(): boolean {
  if (!location.hash.startsWith('#computer=')) return false;
  invitation = readLink(location.hash.slice('#computer='.length));
  history.replaceState(history.state, '', location.pathname + location.search + '#options');
  return !!invitation;
}

export function paired(): string {
  try {
    const token = sessionStorage.getItem(storage) ?? '';
    const dns = localStorage.getItem(storage) ?? '';
    if (code.test(token)) return token;
    if (name.test(dns)) return dns;
  } catch { /* Storage may be disabled. */ }
  return temporary;
}

export const invited = () => invitation;
export function cancelLink() { invitation = ''; }
export const label = (target: string) => name.test(target) ? target : 'this computer';

export function remember(target: string) {
  if (target !== paired()) forgetJobs();
  invitation = '';
  temporary = '';
  try {
    sessionStorage.removeItem(storage);
    localStorage.removeItem(storage);
    if (target) (name.test(target) ? localStorage : sessionStorage).setItem(storage, target);
  } catch { temporary = target; }
}

export interface Call {
  name: string;
  input: Record<string, unknown>;
}
interface Reply {
  ready?: boolean;
  text?: string;
  calls?: Call[];
  error?: string;
}

export async function request(target: string, provider: Program, signal: AbortSignal, context?: object, task?: Receipt): Promise<Reply> {
  const res = context
    ? await runJob((route, body, stop) => helper(target, route, body, stop), {provider, context}, signal, task)
    : await helper(target, 'check', {provider}, signal);
  const data: Reply = await res.json();
  if (!res.ok) throw new Error(data.error || 'Your computer could not answer.');
  if (context ? !Array.isArray(data.calls) || typeof data.text !== 'string' : data.ready !== true)
    throw new Error('Update your computer helper.');
  return data;
}

async function helper(target: string, route: JobRoute | 'check', body: object, signal: AbortSignal) {
  const tail = name.test(target);
  if (!tail && !code.test(target)) throw new Error('Open your latest computer setup link.');
  const url = 'http://' + (tail ? target : '127.0.0.1') + ':47831/ask-local/' + route;
  const options: RequestInit & { targetAddressSpace: 'local' | 'loopback' } = {
    method: 'POST', credentials: 'omit', redirect: 'error', mode: 'cors', signal,
    targetAddressSpace: tail ? 'local' : 'loopback',
    headers: { 'Content-Type': 'application/json', 'X-Overlearn': tail ? 'tailscale' : target },
    body: JSON.stringify(body), keepalive: route === 'cancel',
  };
  let res: Response;
  try {
    res = await fetch(url, options);
  } catch {
    signal.throwIfAborted();
    throw new TypeError('Can’t reach your computer. Check the helper and local network access' + (tail ? ' on Tailscale.' : '.'));
  }
  if (res.status === 403) throw new Error(tail ? 'Check your Tailscale sign-in.' : 'Open the latest link from your computer.');
  return res;
}
