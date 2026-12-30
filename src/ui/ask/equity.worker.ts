import { equity, type Position } from '../../core/study.ts';
self.onmessage = ({ data }: MessageEvent<Position>) => postMessage(equity(data));
