import { setTimeout as sleep } from 'node:timers/promises';
import { Redis } from 'ioredis';
import { loadConfig } from './config.js';
import { createMastodonClient } from './mastodonClient.js';
import { createRedisMessageStream } from './messageStream.js';
import { pollOnce, type PollResult } from './poller.js';

const MAX_BACKOFF_MS = 60_000;

const nextDelay = (result: PollResult, pollIntervalMs: number): number => {
  if (result.kind === 'rate_limited') return result.retryAfterMs;
  return result.hasMore ? 0 : pollIntervalMs;
};

async function main(): Promise<void> {
  const config = loadConfig();
  const redis = new Redis(config.redisUrl);
  redis.on('error', (err) => console.error('redis connection error:', err.message)); // ioredis reconnects itself
  const client = createMastodonClient({ baseUrl: config.mastodonBaseUrl, accountId: config.accountId });
  const stream = createRedisMessageStream(redis, config.streamMaxLen);

  const abort = new AbortController();
  const shutdown = () => abort.abort();
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  console.log(`mastodon-consumer polling account ${config.accountId} every ${config.pollIntervalMs}ms`);
  let consecutiveErrors = 0;

  while (!abort.signal.aborted) {
    let delay: number;
    try {
      const result = await pollOnce({ client, stream, warmupCount: config.warmupCount });
      if (result.kind === 'ok' && result.count > 0) console.log(`published ${result.count} message(s)`);
      if (result.kind === 'rate_limited') console.warn(`rate limited, retrying in ${result.retryAfterMs}ms`);
      consecutiveErrors = 0;
      delay = nextDelay(result, config.pollIntervalMs);
    } catch (err) {
      consecutiveErrors += 1;
      delay = Math.min(config.pollIntervalMs * 2 ** consecutiveErrors, MAX_BACKOFF_MS);
      console.error(`poll failed (attempt ${consecutiveErrors}), retrying in ${delay}ms`, err);
    }
    await sleep(delay, undefined, { signal: abort.signal }).catch(() => undefined);
  }

  await redis.quit();
  console.log('mastodon-consumer stopped');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
