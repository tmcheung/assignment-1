import { z } from 'zod';
import { MessageBase } from './messageBase.js';

export const MastodonMessage = MessageBase.extend({
  platform: z.literal('mastodon'),
  /** Mastodon status id. Time-ordered (snowflake-like), used as the polling cursor. */
  id: z.string(),
  url: z.url(),
  /** HTML as delivered by Mastodon. */
  content: z.string(),
  account: z.object({
    id: z.string(),
    acct: z.string(),
    displayName: z.string(),
    avatar: z.url(),
    url: z.url(),
  }),
  mediaAttachments: z.array(
    z.object({
      type: z.string(),
      url: z.url().nullable(),
      previewUrl: z.url().nullable(),
    }),
  ),
});
export type MastodonMessage = z.infer<typeof MastodonMessage>;
