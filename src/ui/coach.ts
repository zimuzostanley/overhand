// Puts questions to the coach in a worker, so the table never stutters.
import type { Action } from '../core/hand.ts';
import { judge, type Judgement, type Question } from '../core/judge.ts';
import { handAt, playerAt, YOU, type Round } from './history.ts';

const waiting = new Map<number, { readonly question: Question; readonly done: (j: Judgement) => void }>();
let worker: Worker | undefined;
let broken = false;
let next = 0;

/** No worker here: slower, but the answer is the same. */
function giveUp(): void {
  broken = true;
  worker = undefined;
  for (const [id, w] of waiting) {
    waiting.delete(id);
    w.done(judge(w.question));
  }
}

function put(question: Question): Promise<Judgement> {
  if (!worker && !broken) {
    try {
      worker = new Worker(new URL('./judge.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; judgement: Judgement }>) => {
        waiting.get(e.data.id)?.done(e.data.judgement);
        waiting.delete(e.data.id);
      };
      worker.onerror = giveUp;
    } catch {
      broken = true;
    }
  }
  return new Promise((done) => {
    if (!worker) return void setTimeout(() => done(judge(question)));
    waiting.set(++next, { question, done });
    worker.postMessage({ id: next, question });
  });
}

const answers = new Map<string, Promise<Judgement>>();

/** The choice at `at`. Give the size that was bet to have that weighed too. */
export async function ask(r: Round, at: number, taken?: Action): Promise<Judgement> {
  const actions = r.actions.slice(0, at);
  const get = (also?: Action): Promise<Judgement> => {
    const key = [r.id, at, also].join();
    let answer = answers.get(key);
    if (!answer) {
      if (answers.size > 40) answers.clear();
      const styles = r.start.stacks.map((_, seat) => (seat === YOU ? undefined : playerAt(r, seat).style));
      answer = put({ start: r.start, actions, styles, guess: r.players[0] === 'friend', ...(also === undefined ? {} : { also }) });
      answers.set(key, answer);
    }
    return answer;
  };
  const j = await get();
  return taken === undefined || j.options.some((o) => o.action === taken) ? j : get(taken);
}

export const yourTurns = (r: Round): number[] => r.actions.flatMap((_, i) => (handAt(r, i).toAct === YOU ? [i] : []));
