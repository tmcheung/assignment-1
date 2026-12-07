# Shared multi-stage build for all services: docker build --build-arg SERVICE=<mastodon-consumer|messaging-provider> .
FROM node:20-alpine AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo

# Install dependencies first (cached unless manifests change)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/messaging-core/package.json packages/messaging-core/
COPY services/mastodon-consumer/package.json services/mastodon-consumer/
COPY services/messaging-provider/package.json services/messaging-provider/
RUN pnpm install --frozen-lockfile

COPY packages packages
COPY services services

ARG SERVICE
# Build the service and its workspace dependencies, then produce a self-contained prod bundle
RUN pnpm --filter "@coop/${SERVICE}..." build \
 && pnpm --filter "@coop/${SERVICE}" deploy --prod /out

FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
CMD ["node", "dist/index.js"]
