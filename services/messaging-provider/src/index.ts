import { Redis } from 'ioredis';
import { MastodonMessage, streamKey } from '@coop/messaging-core';
import { startBroadcaster } from './broadcaster.js';
import { loadConfig } from './config.js';
import { createMessageReader } from './messageReader.js';
import { createAppServer } from './server.js';

const config = loadConfig();
const redis = new Redis(config.redisUrl);
const blockingRedis = new Redis(config.redisUrl); // dedicated to XREAD BLOCK
for (const client of [redis, blockingRedis]) {
  client.on('error', (err) => console.error('redis connection error:', err.message)); // ioredis reconnects itself
}

const mastodonKey = streamKey('mastodon');
const broadcaster = startBroadcaster(blockingRedis, mastodonKey, MastodonMessage);

const server = createAppServer({
  mastodon: { reader: createMessageReader(redis, mastodonKey, MastodonMessage), broadcaster },
  isHealthy: async () => (await redis.ping().catch(() => null)) === 'PONG',
  historyCount: config.historyCount,
});

server.listen(config.port, () => console.log(`messaging-provider listening on :${config.port}`));

const shutdown = () => {
  console.log('messaging-provider shutting down');
  broadcaster.stop();
  server.closeAllConnections();
  server.close(() => void redis.quit());
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
