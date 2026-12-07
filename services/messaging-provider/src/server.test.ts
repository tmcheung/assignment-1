import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MessageReader } from './messageReader.js';
import { createAppServer } from './server.js';
import { testEntry, fakeStream } from './testUtils.js';
import type { MastodonMessage } from '@coop/messaging-core';

let server: Server | undefined;

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
});

const start = async (stream: ReturnType<typeof fakeStream>, opts: { reader?: MessageReader<MastodonMessage> } = {}) => {
  server = createAppServer({
    mastodon: { reader: opts.reader ?? stream.reader, broadcaster: stream.broadcaster },
    isHealthy: async () => true,
    historyCount: 2,
  });
  await new Promise<void>((resolve) => server?.listen(0, resolve));
  return `http://localhost:${(server?.address() as AddressInfo).port}`;
};

/** Opens an SSE connection and collects the ids of `message` events. */
const openStream = async (url: string, headers: Record<string, string> = {}) => {
  const controller = new AbortController();
  const res = await fetch(url, { headers, signal: controller.signal });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const ids: string[] = [];
  let text = '';

  const waitForEvents = async (count: number) => {
    while (ids.length < count) {
      const { value, done } = await reader.read();
      if (done) break;
      text += value;
      const frames = text.split('\n\n');
      text = frames.pop() ?? '';
      for (const frame of frames) {
        const id = /^id: (.+)$/m.exec(frame)?.[1];
        if (id) ids.push(id);
      }
    }
    return ids;
  };

  return { res, waitForEvents, close: () => controller.abort() };
};

describe('messaging-provider server', () => {
  it('GET /health reports ok', async () => {
    const base = await start(fakeStream());
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('GET /mastodon/messages returns the latest messages newest first', async () => {
    const base = await start(fakeStream([testEntry(1), testEntry(2), testEntry(3)]));
    const body = await (await fetch(`${base}/mastodon/messages?limit=2`)).json();
    expect(body.messages.map((m: MastodonMessage) => m.id)).toEqual(['3', '2']);
    expect(body.messages[0].platform).toBe('mastodon');
  });

  it('returns 404 for unknown routes', async () => {
    const base = await start(fakeStream());
    expect((await fetch(`${base}/facebook/messages`)).status).toBe(404);
  });

  it('falls back to the default limit for an invalid limit', async () => {
    const entries = Array.from({ length: 25 }, (_, i) => testEntry(i + 1));
    const base = await start(fakeStream(entries));
    const body = await (await fetch(`${base}/mastodon/messages?limit=abc`)).json();
    expect(body.messages).toHaveLength(20);
  });

  it('SSE sends recent history, then live messages', async () => {
    const stream = fakeStream([testEntry(1), testEntry(2), testEntry(3)]);
    const base = await start(stream);
    const sse = await openStream(`${base}/mastodon/messages/stream`);

    expect(sse.res.headers.get('content-type')).toBe('text/event-stream');
    expect(await sse.waitForEvents(2)).toEqual(['2-0', '3-0']);

    stream.publish(testEntry(4));
    expect(await sse.waitForEvents(3)).toEqual(['2-0', '3-0', '4-0']);
    sse.close();
  });

  it('SSE resumes after Last-Event-ID', async () => {
    const base = await start(fakeStream([testEntry(1), testEntry(2), testEntry(3), testEntry(4)]));
    const sse = await openStream(`${base}/mastodon/messages/stream`, { 'last-event-id': '1-0' });

    expect(await sse.waitForEvents(3)).toEqual(['2-0', '3-0', '4-0']);
    sse.close();
  });

  it('SSE does not duplicate or drop entries published while the backlog loads', async () => {
    const stream = fakeStream([testEntry(1), testEntry(2)]);
    // Simulate a live entry arriving while history is being read: it shows up in both.
    const slowReader: MessageReader<MastodonMessage> = {
      ...stream.reader,
      latest: async (count) => {
        stream.publish(testEntry(3));
        return stream.reader.latest(count);
      },
    };
    const base = await start(stream, { reader: slowReader });
    const sse = await openStream(`${base}/mastodon/messages/stream`);

    expect(await sse.waitForEvents(2)).toEqual(['2-0', '3-0']);
    stream.publish(testEntry(4));
    expect(await sse.waitForEvents(3)).toEqual(['2-0', '3-0', '4-0']);
    sse.close();
  });

  it('SSE unsubscribes when the client disconnects', async () => {
    const stream = fakeStream([testEntry(1)]);
    const base = await start(stream);
    const sse = await openStream(`${base}/mastodon/messages/stream`);
    await sse.waitForEvents(1);
    expect(stream.listenerCount()).toBe(1);

    sse.close();
    await expect.poll(() => stream.listenerCount()).toBe(0);
  });
});
