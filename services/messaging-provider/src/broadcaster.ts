import { setTimeout as sleep } from 'node:timers/promises';
import type { Redis } from 'ioredis';
import type { z } from 'zod';
import { decodeEntries, type RawEntry, type StreamEntry } from './streamEntry.js';

export type Listener<T> = (entry: StreamEntry<T>) => void;

export interface Broadcaster<T> {
  subscribe(listener: Listener<T>): () => void;
}

export interface RunningBroadcaster<T> extends Broadcaster<T> {
  stop(): void;
}

const RETRY_DELAY_MS = 1000;

/**
 * One blocking XREAD loop per replica, fanned out in-process to all SSE clients.
 * Needs a dedicated Redis connection because XREAD BLOCK occupies it.
 */
export const startBroadcaster = <S extends z.ZodType>(
  redis: Redis,
  key: string,
  schema: S,
): RunningBroadcaster<z.infer<S>> => {
  const listeners = new Set<Listener<z.infer<S>>>();
  let stopped = false;
  let lastId = '$';

  const loop = async () => {
    while (!stopped) {
      try {
        // Get data from requested streams
        const result = (await redis.xread('BLOCK', 0, 'STREAMS', key, lastId)) as [string, RawEntry[]][] | null;
        // Get entries
        const raw = result?.[0]?.[1] ?? [];
        const last = raw.at(-1);
        if (last) lastId = last[0];
        for (const entry of decodeEntries(schema, raw)) listeners.forEach((listener) => listener(entry));
      } catch (err) {
        if (stopped) return;
        console.error('broadcaster read failed, retrying', err);
        await sleep(RETRY_DELAY_MS);
      }
    }
  };
  void loop();

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      stopped = true;
      redis.disconnect();
    },
  };
};
