import { judge, type Question } from '../core/judge.ts';

onmessage = (e: MessageEvent<{ id: number; question: Question }>) => {
  postMessage({ id: e.data.id, judgement: judge(e.data.question) });
};
