import { z } from 'zod';

/**
 * Platforms known to the messaging architecture.
 * Adding a platform: extend this enum and add a `<platform>Message.ts` schema extending `MessageBase`.
 */
export const Platform = z.enum(['mastodon']);
export type Platform = z.infer<typeof Platform>;

export const messageUrn = (platform: Platform, nativeId: string): string =>
  `urn:coop:messaging:${platform}:message:${nativeId}`;

/**
 * Infrastructure fields only (identity, routing, time). Every platform message extends this,
 * and writers can only encode messages that satisfy it (see `encodeEntry`).
 * `platform` is the discriminator for routing a message to its platform schema.
 */
export const MessageBase = z.object({
  urn: z.string().regex(/^urn:coop:messaging:[a-z]+:message:.+$/),
  platform: Platform,
  /** When the message was published on the source platform (ISO 8601). */
  createdAt: z.iso.datetime(),
});
export type MessageBase = z.infer<typeof MessageBase>;
