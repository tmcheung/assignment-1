import type { Redis } from 'ioredis';
import type { z } from 'zod';
import { decodeEntries, type StreamEntry } from './streamEntry.js';

export interface MessageReader<T> {
  /** The latest `count` entries, oldest first. */
  latest(count: number): Promise<StreamEntry<T>[]>;
  /** All entries strictly after `entryId`, oldest first. */
  after(entryId: string): Promise<StreamEntry<T>[]>;
}

export const createMessageReader = <S extends z.ZodType>(
  redis: Redis,
  key: string,
  schema: S,
): MessageReader<z.infer<S>> => ({
  async latest(count) {
    if (count === 0) return [];
    const raw = await redis.xrevrange(key, '+', '-', 'COUNT', count);
    return decodeEntries(schema, raw.reverse());
  },
  async after(entryId) {
    return decodeEntries(schema, await redis.xrange(key, `(${entryId}`, '+'));
  },
});
