import { nextShot, type Level, type Seen } from './ai.ts';

onmessage = ({ data }: MessageEvent<{ level: Level; seen: Seen }>) => {
  postMessage(nextShot(data.level, data.seen));
};
