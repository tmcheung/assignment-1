# Coop Messaging: Mastodon streaming MVP

Streams public posts from a Mastodon account on [mastodon.world](https://mastodon.world) to API clients in near real time, using Server-Sent Events (SSE).

The system has two services that talk through Redis Streams:

| Service | Responsibility |
|---|---|
| `mastodon-consumer` | Polls the Mastodon API for new posts from one account and writes them to Redis. One consumer per platform; e.g. a `facebook-consumer` would sit next to it. |
| `messaging-provider` | Stateless HTTP API. Serves recent messages as JSON and pushes new ones to clients over SSE. Runs as N replicas behind a load balancer. |

## Architecture

```mermaid
flowchart LR
  subgraph Platforms
    M[mastodon.world REST API]
    F[Facebook API]:::future
  end
  subgraph Consumers["Consumers (one per platform)"]
    MC[mastodon-consumer<br/>poll min_id every 3s]
    FC[facebook-consumer]:::future
  end
  subgraph Redis["Redis (AOF volume)"]
    SM[(messages:mastodon<br/>MAXLEN ~1000)]
    SF[(messages:facebook)]:::future
  end
  subgraph Providers["messaging-provider × N"]
    P1[replica 1]
    P2[replica N]
  end
  LB[loadbalancer]
  M -->|HTTP GET| MC -->|XADD| SM
  F -.-> FC -.-> SF
  SM -->|XREAD BLOCK| P1
  SM -->|XREAD BLOCK| P2
  P1 --> LB
  P2 --> LB
  LB -->|SSE / JSON| U[API clients]
  classDef future stroke-dasharray: 5 5,color:#888
```

Dashed boxes are not implemented. The load balancer is shown for the target architecture only; locally each replica gets its own port.

### Polling, restart and resume

```mermaid
sequenceDiagram
  participant C as mastodon-consumer
  participant R as Redis stream
  participant M as mastodon.world
  participant P as messaging-provider
  participant U as Client

  loop every 3s
    C->>R: XREVRANGE + - COUNT 1 (latest message = cursor)
    alt stream empty
      C->>M: GET /accounts/:id/statuses?limit=20 (warm-up)
    else
      C->>M: GET /accounts/:id/statuses?min_id=<cursor>&limit=40
    end
    C->>R: XADD (oldest first)
  end
  R-->>P: XREAD BLOCK (one loop per replica)
  U->>P: GET /mastodon/messages/stream (Last-Event-ID?)
  P-->>U: backlog (latest N, or everything after Last-Event-ID)
  P-->>U: live events, id = Redis entry id
```

## Demo quick start

Requirements: Docker with Compose v2.

**1. Find the account to stream.** Look up its id on the server the account lives on:

```bash
curl "https://mastodon.world/api/v1/accounts/lookup?acct=<username>"
# → {"id":"117736336305975078", ...}
```

If the account is on another Mastodon server (e.g. `@alice@fosstodon.org`), query *that* server instead (`https://fosstodon.org/api/v1/accounts/lookup?acct=alice`), and set `MASTODON_BASE_URL` to it in the next step. Account ids are only valid on their own server.

**2. Start the system** with that server and account:

```bash
MASTODON_BASE_URL=https://mastodon.world \
MASTODON_ACCOUNT_ID=117736336305975078 \
docker compose up --build
```

Both variables are optional and default to the values above. This starts Redis, the consumer and **two** provider replicas, on `localhost:8080` and `localhost:8081`.

**3. Watch the messages:**

```bash
# Live stream (history first, then new posts as they arrive)
curl -N localhost:8080/mastodon/messages/stream

# Same stream from the other replica: every replica receives every message
curl -N localhost:8081/mastodon/messages/stream

# Latest messages as JSON
curl localhost:8080/mastodon/messages?limit=5
```

> **Only public posts are visible.** The API is read without authentication, so unlisted, followers-only and private posts never show up. If the stream stays empty, post something public or pick a more active account.
>
> **Switching account or server:** the Redis stream holds the current account's posts, and its latest entry is the polling cursor. Wipe it first so the new account starts clean:
>
> ```bash
> docker compose down -v
> MASTODON_BASE_URL=https://fosstodon.org MASTODON_ACCOUNT_ID=<id on fosstodon.org> docker compose up --build
> ```

## API (`messaging-provider`)

| Method & path | Description |
|---|---|
| `GET /health` | `200 {"status":"ok"}` when Redis is reachable, otherwise `503`. |
| `GET /mastodon/messages?limit=20` | `{"messages": MastodonMessage[]}`, newest first. `limit` 1–100. |
| `GET /mastodon/messages/stream` | SSE. Sends the latest `HISTORY_COUNT` messages, then live ones. Each event is `event: message`, `id: <redis entry id>`, `data: <MastodonMessage JSON>`. Send `Last-Event-ID` to resume (browsers' `EventSource` does this automatically on reconnect). `: ping` heartbeat every 15s. |

Routes are per platform (`/mastodon/...`). The provider knows each platform's schema, so clients get platform-specific fields and can tell platforms apart by route and by the `platform` field.

## Data model

Defined with [zod](https://zod.dev) in `packages/messaging-core`, which is shared by all writers and the provider. It is the contract every consumer must follow.

```ts
// Infrastructure fields only: identity, routing, time
MessageBase = {
  urn: "urn:coop:messaging:<platform>:message:<nativeId>",
  platform: "mastodon",
  createdAt: "<ISO 8601, published on the source platform>",
}

// Platform-specific fields live in the platform schema. 
// Should ideally live in a Mastadon package, but kept here for simplicity.
MastodonMessage = MessageBase & {
  platform: "mastodon",
  id, url, content /* HTML */,
  account: { id, acct, displayName, avatar, url },
  mediaAttachments: [{ type, url, previewUrl }],
}
```

`MessageBase` is the architecture contract. Writers can only put messages on a stream if they satisfy it (`encodeEntry<M extends MessageBase>`), and its `platform` field is what any reader would use to route a message to its platform schema. There is deliberately no central union of all platforms: streams and routes are per platform, so every reader already knows which schema to use. If a combined feed is ever added, per-platform type guards (e.g. `isMastodonMessage`) can narrow a `MessageBase` to its concrete type.

Validation happens at every boundary:
1. The raw Mastodon response is parsed with a zod schema.
2. Each message is mapped to `MastodonMessage`.
3. The provider parses every Redis entry again and skips (and logs) invalid ones.

Redis layout: one stream per platform (`messages:mastodon`). Each entry has a single `payload` field holding the message JSON, trimmed with `MAXLEN ~ 1000`.

## Design decisions

**Polling, not Mastodon's streaming API.** Mastodon has no stream filtered by account. All its streams (`public`, `hashtag`, `list`, ...) require a *user* access token since v4.2, and mastodon.world returns `401` without one. Polling `GET /api/v1/accounts/:id/statuses` every 3s needs no credentials, and uses about 100 requests per 5 minutes against the 300 allowed for anonymous clients. The consumer honours `429` and `x-ratelimit-reset`.

**`min_id`, not `since_id`.** `since_id` returns the *newest* page, so if more than 40 posts arrive between polls, the ones in between are silently skipped. `min_id` returns the page *immediately after* the cursor, and the consumer keeps fetching while pages are full, so nothing is lost.

**Redis Streams, not Pub/Sub.** Pub/Sub keeps nothing: a client that connects late, or a replica that restarts, gets no history. A stream gives:
- fan-out: each provider replica runs its own `XREAD`, with no consumer group, so every replica gets every entry;
- bounded history for new clients;
- resumable ids that map directly to SSE `Last-Event-ID`.

**The latest message is the cursor.** No separate cursor key is needed, because each platform has its own stream and its consumer is the only writer. Restart catch-up, first-start warm-up and normal polling are the same code path. Entries are appended oldest first, so a crash mid-batch still leaves a valid cursor.

**One blocking reader per replica.** Each provider replica keeps a single `XREAD BLOCK` connection and fans entries out to its SSE clients in-process, rather than one Redis connection per client.

**No gaps or duplicates when connecting.** An SSE handler subscribes to live entries *before* loading the backlog, buffers them, and drops any entry whose id is at or below the last one sent.

**Stateless provider.** All state lives in Redis, so replicas can be scaled freely behind a load balancer. A reconnecting client can land on any replica and still resume via `Last-Event-ID`.


## Configuration

| Service | Variable | Default |
|---|---|---|
| mastodon-consumer | `MASTODON_BASE_URL` | `https://mastodon.world` |
| | `MASTODON_ACCOUNT_ID` | required (compose: `117736336305975078`) |
| | `POLL_INTERVAL_MS` | `3000` |
| | `WARMUP_COUNT` | `20` (max 40) |
| | `STREAM_MAXLEN` | `1000` |
| | `REDIS_URL` | `redis://localhost:6379` |
| messaging-provider | `PORT` | `8080` |
| | `HISTORY_COUNT` | `20` |
| | `REDIS_URL` | `redis://localhost:6379` |

## Development

Requirements: Node 20 and pnpm 9. The exact versions are pinned in `.tool-versions`. Install them with [asdf](https://asdf-vm.com):

```bash
asdf plugin add nodejs && asdf plugin add pnpm
asdf install
```

(Or, without asdf: Node 20+ and `corepack enable`.)

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test

# run services locally without Docker
docker run -d --rm -p 6379:6379 redis:7-alpine
pnpm build
MASTODON_ACCOUNT_ID=117736336305975078 pnpm --filter @coop/mastodon-consumer dev
pnpm --filter @coop/messaging-provider dev
```
