import { z } from 'zod';
import { MessageBase } from './messageBase.js';

// Should ideally live in its own package to decouple from other consumers than mastadon-consumer
export const MastodonMessage = MessageBase.extend({
  platform: z.literal('mastodon'),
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
