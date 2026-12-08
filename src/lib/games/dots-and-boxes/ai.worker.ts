import { nextLine, type Level, type Seen } from './ai.ts';

onmessage = ({ data }: MessageEvent<{ level: Level; seen: Seen }>) => {
  postMessage(nextLine(data.level, data.seen));
};
