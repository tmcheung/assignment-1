import { describe, expect, it, vi } from 'vitest';
import fixture from './__fixtures__/statuses.json' with { type: 'json' };
import { createMastodonClient } from './mastodonClient.js';

const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' }, ...init });

const setup = (response: Response) => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response);
  const client = createMastodonClient({
    baseUrl: 'https://mastodon.world',
    accountId: '42',
    fetch,
    now: () => Date.parse('2026-12-06T20:00:00Z'),
  });
  return { fetch, client };
};

const requestedUrl = (fetch: ReturnType<typeof vi.fn>) => new URL(String(fetch.mock.calls[0]?.[0]));

describe('createMastodonClient', () => {
  it('parses a real-shaped response and strips unused fields', async () => {
    const { client } = setup(jsonResponse(fixture));
    const result = await client.fetchStatuses({ limit: 20 });

    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.statuses).toHaveLength(1);
    expect(result.statuses[0]?.id).toBe('117741561835810062');
    expect(result.statuses[0]).not.toHaveProperty('favourites_count');
  });

  it('requests the account statuses endpoint with limit only when there is no cursor', async () => {
    const { fetch, client } = setup(jsonResponse([]));
    await client.fetchStatuses({ limit: 20 });

    const url = requestedUrl(fetch);
    expect(url.pathname).toBe('/api/v1/accounts/42/statuses');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.has('min_id')).toBe(false);
  });

  it('passes min_id when a cursor is given', async () => {
    const { fetch, client } = setup(jsonResponse([]));
    await client.fetchStatuses({ minId: '100', limit: 40 });

    expect(requestedUrl(fetch).searchParams.get('min_id')).toBe('100');
  });

  it('returns rate_limited with the time until x-ratelimit-reset on 429', async () => {
    const { client } = setup(
      new Response('', { status: 429, headers: { 'x-ratelimit-reset': '2026-12-06T20:00:30Z' } }),
    );
    expect(await client.fetchStatuses({ limit: 20 })).toEqual({ kind: 'rate_limited', retryAfterMs: 30_000 });
  });

  it('throws on other non-2xx responses', async () => {
    const { client } = setup(new Response('', { status: 503 }));
    await expect(client.fetchStatuses({ limit: 20 })).rejects.toThrow('503');
  });

  it('throws when the response does not match the schema', async () => {
    const { client } = setup(jsonResponse([{ id: 1 }]));
    await expect(client.fetchStatuses({ limit: 20 })).rejects.toThrow();
  });
});
