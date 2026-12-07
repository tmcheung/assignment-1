import { z } from 'zod';

/**
 * Platforms known to the messaging architecture.
 * Adding a platform: extend this enum, add a `<Platform>Message` schema and add it to the `Message` union.
 */
export const Platform = z.enum(['mastodon']);
export type Platform = z.infer<typeof Platform>;

export const messageUrn = (platform: Platform, nativeId: string): string =>
  `urn:coop:messaging:${platform}:message:${nativeId}`;

/** Infrastructure fields only (identity, routing, time). Every platform message must include these. */
export const MessageBase = z.object({
  urn: z.string().regex(/^urn:coop:messaging:[a-z]+:message:.+$/),
  platform: Platform,
  /** When the message was published on the source platform (ISO 8601). */
  createdAt: z.iso.datetime(),
});
export type MessageBase = z.infer<typeof MessageBase>;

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

/** Every message written to Redis must comply with this union. */
export const Message = z.discriminatedUnion('platform', [MastodonMessage]);
export type Message = z.infer<typeof Message>;
