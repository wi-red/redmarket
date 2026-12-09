FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV TURBO_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.23.0 && npm cache clean --force
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --filter @redmarket/api... --filter .
RUN pnpm --filter @redmarket/shared --filter @redmarket/db --filter @redmarket/queue --filter @redmarket/api build

FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter @redmarket/api...

FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS runtime
ENV NODE_ENV=production
WORKDIR /app/apps/api
COPY --from=deps --chown=1000:1000 /app/node_modules /app/node_modules
COPY --from=deps --chown=1000:1000 /app/packages/shared/node_modules /app/packages/shared/node_modules
COPY --from=deps --chown=1000:1000 /app/packages/db/node_modules /app/packages/db/node_modules
COPY --from=deps --chown=1000:1000 /app/packages/queue/node_modules /app/packages/queue/node_modules
COPY --from=deps --chown=1000:1000 /app/apps/api/node_modules /app/apps/api/node_modules
COPY --from=build --chown=1000:1000 /app/packages/shared/package.json /app/packages/shared/package.json
COPY --from=build --chown=1000:1000 /app/packages/shared/dist /app/packages/shared/dist
COPY --from=build --chown=1000:1000 /app/packages/db/package.json /app/packages/db/package.json
COPY --from=build --chown=1000:1000 /app/packages/db/dist /app/packages/db/dist
COPY --from=build --chown=1000:1000 /app/packages/db/migrations /app/packages/db/migrations
COPY --from=build --chown=1000:1000 /app/packages/queue/package.json /app/packages/queue/package.json
COPY --from=build --chown=1000:1000 /app/packages/queue/dist /app/packages/queue/dist
COPY --from=build --chown=1000:1000 /app/apps/api/package.json /app/apps/api/package.json
COPY --from=build --chown=1000:1000 /app/apps/api/dist /app/apps/api/dist
USER 1000:1000
EXPOSE 3001
CMD ["node", "dist/server.js"]
