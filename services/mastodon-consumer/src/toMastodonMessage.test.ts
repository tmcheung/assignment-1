import { describe, expect, it } from 'vitest';
import { MastodonMessage } from '@coop/messaging-core';
import fixture from './__fixtures__/statuses.json' with { type: 'json' };
import { MastodonStatus } from './mastodonClient.js';
import { compareStatusIds, toMastodonMessage } from './toMastodonMessage.js';

describe('toMastodonMessage', () => {
  const status = MastodonStatus.parse(fixture[0]);

  it('maps a raw status to a valid MastodonMessage', () => {
    const message = toMastodonMessage(status);

    expect(MastodonMessage.parse(message)).toEqual(message);
    expect(message).toMatchObject({
      urn: 'urn:coop:messaging:mastodon:message:117741561835810062',
      platform: 'mastodon',
      id: '117741561835810062',
      createdAt: '2026-12-06T21:47:35.941Z',
      account: { acct: 'example', displayName: 'Example Account' },
      mediaAttachments: [
        {
          type: 'image',
          url: 'https://files.mastodon.world/media_attachments/original/example.jpg',
          previewUrl: 'https://files.mastodon.world/media_attachments/small/example.jpg',
        },
      ],
    });
  });
});

describe('compareStatusIds', () => {
  it('compares numerically, not lexicographically', () => {
    expect(compareStatusIds('9', '10')).toBe(-1);
    expect(compareStatusIds('117741561835810062', '117741561835810061')).toBe(1);
    expect(compareStatusIds('5', '5')).toBe(0);
  });
});
