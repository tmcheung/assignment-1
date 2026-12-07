import { z } from 'zod';

/** Raw Mastodon status: only the fields we use. Unknown fields are stripped. */
export const MastodonStatus = z.object({
  id: z.string(),
  created_at: z.iso.datetime(),
  url: z.url(),
  content: z.string(),
  account: z.object({
    id: z.string(),
    acct: z.string(),
    display_name: z.string(),
    avatar: z.url(),
    url: z.url(),
  }),
  media_attachments: z.array(
    z.object({
      type: z.string(),
      url: z.url().nullable(),
      preview_url: z.url().nullable(),
    }),
  ),
});
export type MastodonStatus = z.infer<typeof MastodonStatus>;

/** Max page size for the account statuses endpoint. */
export const MAX_PAGE_SIZE = 40;

export type FetchStatusesResult =
  | { kind: 'ok'; statuses: MastodonStatus[] }
  | { kind: 'rate_limited'; retryAfterMs: number };

export interface MastodonClient {
  fetchStatuses(params: { minId?: string; limit: number }): Promise<FetchStatusesResult>;
}

const DEFAULT_RETRY_AFTER_MS = 60_000;

const retryAfterMs = (resetHeader: string | null, now: number): number => {
  const resetAt = resetHeader ? Date.parse(resetHeader) : NaN;
  return Number.isNaN(resetAt) ? DEFAULT_RETRY_AFTER_MS : Math.max(resetAt - now, 0);
};

export const createMastodonClient = (opts: {
  baseUrl: string;
  accountId: string;
  fetch?: typeof fetch;
  now?: () => number;
}): MastodonClient => {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;

  return {
    async fetchStatuses({ minId, limit }) {
      const url = new URL(`/api/v1/accounts/${opts.accountId}/statuses`, opts.baseUrl);
      url.searchParams.set('limit', String(limit));
      if (minId) url.searchParams.set('min_id', minId);

      const res = await doFetch(url, { headers: { accept: 'application/json' } });
      if (res.status === 429) {
        return { kind: 'rate_limited', retryAfterMs: retryAfterMs(res.headers.get('x-ratelimit-reset'), now()) };
      }
      if (!res.ok) throw new Error(`Mastodon API responded ${res.status} for ${url.pathname}`);

      return { kind: 'ok', statuses: z.array(MastodonStatus).parse(await res.json()) };
    },
  };
};
