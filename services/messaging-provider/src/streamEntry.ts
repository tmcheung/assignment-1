import { decodeEntry } from '@coop/messaging-core';
import type { z } from 'zod';

/** A decoded Redis stream entry. `entryId` is the Redis id ("<ms>-<seq>") and is used as the SSE event id. */
export type StreamEntry<T> = { entryId: string; message: T };

/** Raw entry as returned by ioredis: [id, [field, value, ...]]. */
export type RawEntry = [string, string[]];

const ENTRY_ID = /^\d+-\d+$/;

export const isEntryId = (value: string): boolean => ENTRY_ID.test(value);

/** Decodes raw entries, skipping (and logging) entries that do not match the platform schema. */
export const decodeEntries = <S extends z.ZodType>(schema: S, raw: RawEntry[]): StreamEntry<z.infer<S>>[] =>
  raw.flatMap(([entryId, fields]) => {
    try {
      return [{ entryId, message: decodeEntry(schema, fields) }];
    } catch (err) {
      console.warn(`skipping invalid stream entry ${entryId}`, err);
      return [];
    }
  });
