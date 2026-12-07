import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { MastodonMessage } from '@coop/messaging-core';
import type { Broadcaster } from './broadcaster.js';
import type { MessageReader } from './messageReader.js';
import { sseComment, sseEvent } from './sse.js';
import { isEntryId, type StreamEntry } from './streamEntry.js';

export type ServerDeps = {
  mastodon: { reader: MessageReader<MastodonMessage>; broadcaster: Broadcaster<MastodonMessage> };
  isHealthy: () => Promise<boolean>;
  historyCount: number;
  heartbeatMs?: number;
};

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const parseLimit = (value: unknown): number => {
  const n = typeof value === 'string' ? Number(value) : DEFAULT_LIMIT;
  return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_LIMIT) : DEFAULT_LIMIT;
};

const lastEventId = (req: IncomingMessage): string | undefined => {
  const header = req.headers['last-event-id'];
  const value = Array.isArray(header) ? header[0] : header;
  return value && isEntryId(value) ? value : undefined;
};

/**
 * SSE stream: subscribe to live entries first (buffering them), then send the backlog,
 * then flush the buffer. An entry written while the backlog loads can be in both; it is
 * skipped from the buffer if the backlog already contained it. No gaps, no duplicates.
 */
async function streamMessages<T>(
  req: IncomingMessage,
  res: ServerResponse,
  source: { reader: MessageReader<T>; broadcaster: Broadcaster<T> },
  opts: { historyCount: number; heartbeatMs: number },
): Promise<void> {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  res.write(sseComment('connected'));

  let live = false;
  const buffered: StreamEntry<T>[] = [];

  const send = (entry: StreamEntry<T>) => res.write(sseEvent(entry.entryId, entry.message));

  // subscribe to live entries first, buffering them until the backlog is sent
  const unsubscribe = source.broadcaster.subscribe((entry) => (live ? send(entry) : buffered.push(entry)));
  const heartbeat = setInterval(() => res.write(sseComment('ping')), opts.heartbeatMs);
  const cleanup = () => {
    unsubscribe();
    clearInterval(heartbeat);
  };
  req.on('close', cleanup);

  try {
    const resumeFrom = lastEventId(req);
    const backlog = resumeFrom ? await source.reader.after(resumeFrom) : await source.reader.latest(opts.historyCount);
    const inBacklog = new Set(backlog.map((e) => e.entryId));
    backlog.forEach(send);
    buffered.filter((e) => !inBacklog.has(e.entryId)).forEach(send);
    live = true;
  } catch (err) {
    console.error('failed to load backlog', err);
    cleanup();
    res.end();
  }
}

export const createAppServer = (deps: ServerDeps): Server => {
  const app = express();

  app.get('/health', async (_req, res) => {
    const healthy = await deps.isHealthy();
    res.status(healthy ? 200 : 503).json({ status: healthy ? 'ok' : 'unavailable' });
  });

  app.get('/mastodon/messages', async (req, res) => {
    const entries = await deps.mastodon.reader.latest(parseLimit(req.query.limit));
    res.json({ messages: entries.map((e) => e.message).reverse() });
  });

  app.get('/mastodon/messages/stream', (req, res) =>
    streamMessages(req, res, deps.mastodon, {
      historyCount: deps.historyCount,
      heartbeatMs: deps.heartbeatMs ?? 15_000,
    }),
  );

  // 404: no route matched
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'not found' });
  });

  // 500: Express 5 forwards rejected promises from async handlers here (4 params marks an error handler)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error(`${req.method} ${req.path} failed`, err);
    if (res.headersSent) return void res.end();
    res.status(500).json({ error: 'internal error' });
  });

  return createServer(app);
};
