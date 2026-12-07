import { messageUrn, type MastodonMessage } from '@coop/messaging-core';
import type { MastodonStatus } from './mastodonClient.js';

export const toMastodonMessage = (status: MastodonStatus): MastodonMessage => ({
  urn: messageUrn('mastodon', status.id),
  platform: 'mastodon',
  id: status.id,
  createdAt: status.created_at,
  url: status.url,
  content: status.content,
  account: {
    id: status.account.id,
    acct: status.account.acct,
    displayName: status.account.display_name,
    avatar: status.account.avatar,
    url: status.account.url,
  },
  mediaAttachments: status.media_attachments.map((m) => ({
    type: m.type,
    url: m.url,
    previewUrl: m.preview_url,
  })),
});

/** Mastodon ids are numeric strings that grow over time; compare them as BigInt. */
export const compareStatusIds = (a: string, b: string): number => {
  const diff = BigInt(a) - BigInt(b);
  return diff === 0n ? 0 : diff > 0n ? 1 : -1;
};
