import { describe, expect, it } from 'vitest';
import { MastodonMessage } from './mastodonMessage.js';
import { MessageBase, messageUrn } from './messageBase.js';
import { decodeEntry, encodeEntry } from './stream.js';

const valid: MastodonMessage = {
  urn: 'urn:coop:messaging:mastodon:message:117741561835810062',
  platform: 'mastodon',
  id: '117741561835810062',
  createdAt: '2026-12-06T21:47:35.941Z',
  url: 'https://mastodon.world/@alice/117741561835810062',
  content: '<p>Hello</p>',
  account: {
    id: '1',
    acct: 'alice',
    displayName: 'Alice',
    avatar: 'https://example.com/a.png',
    url: 'https://mastodon.world/@alice',
  },
  mediaAttachments: [{ type: 'image', url: 'https://example.com/i.jpg', previewUrl: null }],
};

describe('messageUrn', () => {
  it('builds a urn from platform and native id', () => {
    expect(messageUrn('mastodon', '12345')).toBe('urn:coop:messaging:mastodon:message:12345');
  });
});

describe('MessageBase', () => {
  it('accepts the infrastructure fields of any platform message', () => {
    expect(MessageBase.parse(valid)).toEqual({ urn: valid.urn, platform: 'mastodon', createdAt: valid.createdAt });
  });

  it('rejects an invalid urn', () => {
    expect(() => MessageBase.parse({ ...valid, urn: '12345' })).toThrow();
  });

  it('rejects an unknown platform', () => {
    expect(() => MessageBase.parse({ ...valid, platform: 'myspace' })).toThrow();
  });

  it('rejects a missing createdAt', () => {
    expect(() => MessageBase.parse({ ...valid, createdAt: undefined })).toThrow();
  });
});

describe('MastodonMessage', () => {
  it('accepts a valid mastodon message', () => {
    expect(MastodonMessage.parse(valid)).toEqual(valid);
  });

  it('rejects another platform', () => {
    expect(() => MastodonMessage.parse({ ...valid, platform: 'facebook' })).toThrow();
  });

  it('rejects a message missing platform-specific fields', () => {
    expect(() => MastodonMessage.parse({ ...valid, account: undefined })).toThrow();
  });
});

describe('stream encoding', () => {
  it('round-trips a message through encode/decode', () => {
    expect(decodeEntry(MastodonMessage, encodeEntry(valid))).toEqual(valid);
  });

  it('throws when the payload is missing', () => {
    expect(() => decodeEntry(MastodonMessage, ['other', 'x'])).toThrow('no payload');
  });
});
