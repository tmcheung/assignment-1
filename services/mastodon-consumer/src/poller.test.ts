import { describe, expect, it, vi } from 'vitest';
import type { MastodonMessage } from '@coop/messaging-core';
import fixture from './__fixtures__/statuses.json' with { type: 'json' };
import { MastodonStatus, type FetchStatusesResult, type MastodonClient } from './mastodonClient.js';
import type { MessageStream } from './messageStream.js';
import { pollOnce } from './poller.js';
import { toMastodonMessage } from './toMastodonMessage.js';

const base = MastodonStatus.parse(fixture[0]);
const status = (id: string): MastodonStatus => ({ ...base, id, url: `https://mastodon.world/@example/${id}` });

const inMemoryStream = (initial: MastodonMessage[] = []) => {
  const entries = [...initial];
  const stream: MessageStream = {
    latest: async () => entries.at(-1),
    append: async (messages) => void entries.push(...messages),
  };
  return { stream, entries };
};

const fakeClient = (result: FetchStatusesResult) => {
  const fetchStatuses = vi.fn<MastodonClient['fetchStatuses']>().mockResolvedValue(result);
  return { client: { fetchStatuses }, fetchStatuses };
};

describe('pollOnce', () => {
  it('warms up with the latest statuses when the stream is empty', async () => {
    const { stream, entries } = inMemoryStream();
    const { client, fetchStatuses } = fakeClient({ kind: 'ok', statuses: [status('3'), status('2')] });

    const result = await pollOnce({ mastodonClient: client, stream, warmupCount: 20 });

    expect(fetchStatuses).toHaveBeenCalledWith({ limit: 20 });
    expect(entries.map((m) => m.id)).toEqual(['2', '3']);
    expect(result).toEqual({ kind: 'ok', count: 2, hasMore: false });
  });

  it('uses the latest stored message as min_id cursor', async () => {
    const { stream } = inMemoryStream([toMastodonMessage(status('5'))]);
    const { client, fetchStatuses } = fakeClient({ kind: 'ok', statuses: [] });

    await pollOnce({ mastodonClient: client, stream, warmupCount: 20 });

    expect(fetchStatuses).toHaveBeenCalledWith({ minId: '5', limit: 40 });
  });

  it('appends new statuses oldest first, comparing ids numerically', async () => {
    const { stream, entries } = inMemoryStream([toMastodonMessage(status('8'))]);
    const { client } = fakeClient({ kind: 'ok', statuses: [status('10'), status('9'), status('11')] });

    await pollOnce({ mastodonClient: client, stream, warmupCount: 20 });

    expect(entries.map((m) => m.id)).toEqual(['8', '9', '10', '11']);
  });

  it('reports hasMore when a full catch-up page is returned', async () => {
    const { stream } = inMemoryStream([toMastodonMessage(status('1'))]);
    const page = Array.from({ length: 40 }, (_, i) => status(String(i + 2)));
    const { client } = fakeClient({ kind: 'ok', statuses: page });

    expect(await pollOnce({ mastodonClient: client, stream, warmupCount: 20 })).toEqual({ kind: 'ok', count: 40, hasMore: true });
  });

  it('passes rate limiting through without writing anything', async () => {
    const { stream, entries } = inMemoryStream();
    const { client } = fakeClient({ kind: 'rate_limited', retryAfterMs: 1000 });

    expect(await pollOnce({ mastodonClient: client, stream, warmupCount: 20 })).toEqual({ kind: 'rate_limited', retryAfterMs: 1000 });
    expect(entries).toEqual([]);
  });
});
