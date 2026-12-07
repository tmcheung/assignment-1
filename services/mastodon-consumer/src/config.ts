import { z } from 'zod';

const Env = z.object({
  REDIS_URL: z.string().default('redis://localhost:6379'),
  MASTODON_BASE_URL: z.url().default('https://mastodon.world'),
  MASTODON_ACCOUNT_ID: z.string().min(1),
  POLL_INTERVAL_MS: z.coerce.number().int().positive().default(3000),
  WARMUP_COUNT: z.coerce.number().int().min(1).max(40).default(20),
  STREAM_MAXLEN: z.coerce.number().int().positive().default(1000),
});

export type Config = {
  redisUrl: string;
  mastodonBaseUrl: string;
  accountId: string;
  pollIntervalMs: number;
  warmupCount: number;
  streamMaxLen: number;
};

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const e = Env.parse(env);
  return {
    redisUrl: e.REDIS_URL,
    mastodonBaseUrl: e.MASTODON_BASE_URL,
    accountId: e.MASTODON_ACCOUNT_ID,
    pollIntervalMs: e.POLL_INTERVAL_MS,
    warmupCount: e.WARMUP_COUNT,
    streamMaxLen: e.STREAM_MAXLEN,
  };
};
