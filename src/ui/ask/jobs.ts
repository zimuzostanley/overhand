// The helper owns the running process. The tab holds only the receipt needed
// to collect its result and enough information to find the original thread.
const prefix = 'pending-answer/';
const lifetime = 6 * 60 * 60 * 1000;
export interface Receipt<T = unknown> {
  id: string;
  slot: string;
  at: number;
  provider: string;
  data: T;
  resume: boolean;
}

const unique = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, '0')).join('');

export function receipt<T>(slot: string, provider: string, data: T): Receipt<T> {
  return { id: unique(), slot, at: Date.now(), provider, data, resume: false };
}

export function pending<T>(slot: string): Receipt<T> | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(prefix + slot) ?? 'null') as Receipt<T> | null;
    if (saved && saved.slot === slot && /^[0-9a-f]{48}$/.test(saved.id) && Date.now() - saved.at < lifetime)
      return { ...saved, resume: true };
    if (saved) sessionStorage.removeItem(prefix + slot);
  } catch {
    /* Private storage is optional. */
  }
  return undefined;
}

export function forgetJob(task?: Receipt) {
  if (!task) return;
  try {
    if (pending(task.slot)?.id === task.id) sessionStorage.removeItem(prefix + task.slot);
  } catch {
    /* Private storage is optional. */
  }
}

export function forgetJobs() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix)) sessionStorage.removeItem(key);
  } catch {
    /* Private storage is optional. */
  }
}

// Also wake up after bfcache restoration, network recovery, or a phone unlock.
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(wake, ms);
    function wake() {
      clearTimeout(timer);
      window.removeEventListener('online', wake);
      window.removeEventListener('pageshow', wake);
      document.removeEventListener('visibilitychange', wake);
      signal.removeEventListener('abort', wake);
      resolve();
    }
    window.addEventListener('online', wake);
    window.addEventListener('pageshow', wake);
    document.addEventListener('visibilitychange', wake);
    signal.addEventListener('abort', wake);
    if (signal.aborted) wake();
  });
}

export type JobRoute = 'answer' | 'result' | 'cancel';
type Post = (route: JobRoute, payload: object, signal: AbortSignal) => Promise<Response>;

export async function runJob(
  post: Post,
  payload: object,
  signal: AbortSignal,
  task?: Receipt,
): Promise<Response> {
  signal.throwIfAborted();
  const job = task?.id ?? unique();
  const stop = () => {
    forgetJob(task);
    void post('cancel', { job }, AbortSignal.timeout(8000)).catch(() => {});
  };
  signal.addEventListener('abort', stop, { once: true });
  let collect = !!task?.resume;
  let failures = 0;
  let interrupted: unknown;
  try {
    if (task && !collect) {
      try {
        sessionStorage.setItem(prefix + task.slot, JSON.stringify(task));
      } catch {
        /* This tab can still wait. */
      }
    }
    while (true) {
      signal.throwIfAborted();
      try {
        // A reconnect is always a read. Never start a second model run.
        const response = collect
          ? await post('result', { job }, AbortSignal.any([signal, AbortSignal.timeout(14000)]))
          : await post('answer', { ...payload, job }, signal);
        if (interrupted && response.status === 404) throw interrupted;
        if (response.status !== 202) {
          // A suspended tab may lose the connection while the body is arriving.
          const bytes = await response.arrayBuffer();
          // Leave the receipt intact if a hidden page gets evicted before
          // the user comes back. This also keeps browser tools in the foreground.
          while (document.hidden && !signal.aborted) await pause(30000, signal);
          signal.throwIfAborted();
          return new Response(bytes, { status: response.status, headers: response.headers });
        }
        collect = true;
        failures = 0;
        interrupted = undefined;
      } catch (error) {
        signal.throwIfAborted();
        if (
          !(error instanceof TypeError) &&
          !(error instanceof DOMException && error.name === 'TimeoutError')
        )
          throw error;
        if (interrupted === error) throw error;
        // A dropped upload acknowledgement is ambiguous. Probe the ID once
        // before reporting a connection problem, never repeat the upload.
        if (!collect) interrupted = error;
        collect = true;
        if (document.hidden || !navigator.onLine) {
          failures = 0;
          while ((document.hidden || !navigator.onLine) && !signal.aborted) await pause(30000, signal);
        } else {
          if (++failures > (interrupted ? 2 : 5)) throw error;
          await pause(Math.min(5000, 250 * 2 ** failures), signal);
        }
      }
    }
  } finally {
    signal.removeEventListener('abort', stop);
  }
}
