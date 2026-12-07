import { messageUrn, type MastodonMessage } from '@coop/messaging-core';
import type { Broadcaster, Listener } from './broadcaster.js';
import type { MessageReader } from './messageReader.js';
import type { StreamEntry } from './streamEntry.js';

export const mastodonMessage = (id: string): MastodonMessage => ({
  urn: messageUrn('mastodon', id),
  platform: 'mastodon',
  id,
  createdAt: '2026-12-06T21:47:35.941Z',
  url: `https://mastodon.world/@example/${id}`,
  content: `<p>post ${id}</p>`,
  account: {
    id: '1',
    acct: 'example',
    displayName: 'Example',
    avatar: 'https://example.com/a.png',
    url: 'https://mastodon.world/@example',
  },
  mediaAttachments: [],
});

export const testEntry = (n: number): StreamEntry<MastodonMessage> => ({
  entryId: `${n}-0`,
  message: mastodonMessage(String(n)),
});

/** In-memory stand-in for a Redis stream: reader + broadcaster over the same entries. */
export const fakeStream = (initial: StreamEntry<MastodonMessage>[] = []) => {
  const entries = [...initial];
  const listeners = new Set<Listener<MastodonMessage>>();

  const reader: MessageReader<MastodonMessage> = {
    latest: async (count) => entries.slice(-count),
    after: async (entryId) => entries.filter((e) => Number(e.entryId.split('-')[0]) > Number(entryId.split('-')[0])),
  };
  const broadcaster: Broadcaster<MastodonMessage> = {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const publish = (e: StreamEntry<MastodonMessage>) => {
    entries.push(e);
    listeners.forEach((l) => l(e));
  };

  return { reader, broadcaster, publish, listenerCount: () => listeners.size };
};
