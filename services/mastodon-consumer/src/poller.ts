import { MAX_PAGE_SIZE, type MastodonClient } from './mastodonClient.js';
import type { MessageStream } from './messageStream.js';
import { compareStatusIds, toMastodonMessage } from './toMastodonMessage.js';

export type PollResult =
  | { kind: 'ok'; count: number; hasMore: boolean }
  | { kind: 'rate_limited'; retryAfterMs: number };

/**
 * One poll cycle. The latest message in Redis is the cursor:
 * - empty stream → warm up with the latest `warmupCount` statuses
 * - otherwise    → fetch statuses newer than the cursor (min_id), which also fills gaps after a restart
 */
export async function pollOnce(deps: {
  mastodonClient: MastodonClient;
  stream: MessageStream;
  warmupCount: number;
}): Promise<PollResult> {
  const cursor = (await deps.stream.latest())?.id;
  const result = await deps.mastodonClient.fetchStatuses(
    cursor ? { minId: cursor, limit: MAX_PAGE_SIZE } : { limit: deps.warmupCount },
  );
  if (result.kind === 'rate_limited') return result;

  const messages = result.statuses.map(toMastodonMessage).sort((a, b) => compareStatusIds(a.id, b.id));
  await deps.stream.append(messages);

  // Only a full min_id page can mean there is more to catch up on.
  return { kind: 'ok', count: messages.length, hasMore: cursor !== undefined && messages.length === MAX_PAGE_SIZE };
}
