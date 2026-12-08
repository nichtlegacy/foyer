# Bookworm instead of Alpine: glibc. node:sqlite is built into Node 24, no native module needed.
# Base image pinned by digest (multi-arch index of node:24-bookworm-slim); Dependabot (docker) proposes updates.
FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Release id (CI: commit SHA): Next appends it to assets so open tabs don't mix old chunks after an update.
ARG NEXT_DEPLOYMENT_ID=""
ENV NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID
# The build needs no credentials (configuration is only checked at runtime).
RUN npm run build

FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    FOYER_DB_PATH=/app/data/guide.db \
    FOYER_CACHE_DIR=/app/cache \
    FOYER_CONFIG=/app/config/foyer.yaml
COPY LICENSE NOTICE ./
COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
# Volumes: SQLite and image cache; the server writes .next/cache itself (otherwise EACCES in the log)
RUN install -d -o node -g node /app/data /app/cache /app/.next/cache
USER node
EXPOSE 3000
# No curl in the slim image: Node queries the health endpoint itself.
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]
