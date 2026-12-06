FROM node:24-bookworm-slim AS build

WORKDIR /app
RUN npm install --global pnpm@12.21.0 && chown node:node /app

USER node
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=node:node . .
# Build-time placeholders only. Runtime secrets come from App Platform.
RUN DATABASE_URL=postgresql://127.0.0.1:5432/couples_build \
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
    && npm install --global pnpm@12.21.0 \
    && chown node:node /app
USER node
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --chown=node:node next.config.ts ./
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node scripts/check-env.ts scripts/migrate.mjs ./scripts/
COPY --chown=node:node lib/server/deployment-env.ts ./lib/server/
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=3 \
    CMD ["curl", "--fail", "--silent", "--show-error", "--max-time", "4", "http://127.0.0.1:3000/api/health"]
CMD ["pnpm", "start", "--port", "3000"]
