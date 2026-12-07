import type { Redis } from 'ioredis';
import { decodeEntry, encodeEntry, MastodonMessage, streamKey } from '@coop/messaging-core';

/** The consumer's view of its own Redis stream. */
export interface MessageStream {
  latest(): Promise<MastodonMessage | undefined>;
  append(messages: MastodonMessage[]): Promise<void>;
}

export const createRedisMessageStream = (redis: Redis, maxLen: number): MessageStream => {
  const key = streamKey('mastodon');
  return {
    async latest() {
      const [entry] = await redis.xrevrange(key, '+', '-', 'COUNT', 1);
      return entry ? decodeEntry(MastodonMessage, entry[1]) : undefined;
    },
    async append(messages) {
      for (const m of messages) {
        await redis.xadd(key, 'MAXLEN', '~', maxLen, '*', ...encodeEntry(m));
      }
    },
  };
};
