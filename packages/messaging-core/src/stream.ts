import type { z } from 'zod';
import type { MessageBase, Platform } from './messageBase.js';

/** One Redis stream per platform, so each consumer can use its own latest entry as its cursor. */
export const streamKey = (platform: Platform): string => `messages:${platform}`;

const PAYLOAD_FIELD = 'payload';

/** Accepts any platform message, as long as it satisfies the `MessageBase` contract. */
export const encodeEntry = <M extends MessageBase>(message: M): [string, string] => [
  PAYLOAD_FIELD,
  JSON.stringify(message),
];

/** Decodes the flat [field, value, ...] array returned by ioredis for a stream entry. */
export const decodeEntry = <S extends z.ZodType>(schema: S, fields: string[]): z.infer<S> => {
  const index = fields.indexOf(PAYLOAD_FIELD);
  const payload = index >= 0 ? fields[index + 1] : undefined;
  if (payload === undefined) throw new Error('Stream entry has no payload field');
  return schema.parse(JSON.parse(payload));
};
