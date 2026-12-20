FROM node:24-bookworm-slim AS build

WORKDIR /app
RUN npm install --global pnpm@12.21.0 && chown node:node /app

USER node
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=node:node . .
# Next.js does not trace the separate migration entry point.
RUN pnpm exec esbuild scripts/migrate.mjs --bundle --platform=node --format=esm \
    --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" \
    --outfile=runtime/migrate.mjs
# Build-time placeholders only. Runtime secrets come from App Platform.
RUN DOCKER_STANDALONE=1 \
    DATABASE_URL=postgresql://127.0.0.1:5432/couples_build \
    BETTER_AUTH_URL=http://127.0.0.1:3000 \
    BETTER_AUTH_SECRET=couples-dashboard-build-only-placeholder-not-a-secret \
    YANDEX_CLIENT_ID=build-only-placeholder \
    YANDEX_CLIENT_SECRET=build-only-placeholder \
    pnpm build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
# App Platform can run its HTTP health probe inside the container.
RUN apt-get update \
    && apt-get install --yes --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && chown node:node /app
USER node
COPY --from=build --chown=node:node /app/runtime/migrate.mjs ./scripts/
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node scripts/check-env.ts ./scripts/
COPY --chown=node:node lib/server/deployment-env.ts ./lib/server/
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=3 \
    CMD ["curl", "--fail", "--silent", "--show-error", "--max-time", "4", "http://127.0.0.1:3000/api/health"]
CMD ["sh", "-c", "node scripts/check-env.ts && node scripts/migrate.mjs && HOSTNAME=0.0.0.0 PORT=3000 exec node server.js"]
