FROM node:26-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV TURBO_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.23.0 && npm cache clean --force
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --filter @redmarket/scraper... --filter .
RUN pnpm --filter @redmarket/shared --filter @redmarket/db --filter @redmarket/queue --filter @redmarket/net --filter @redmarket/scraper build

FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter @redmarket/scraper...

FROM node:26-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS runtime
ENV NODE_ENV=production
WORKDIR /app/apps/scraper
COPY --from=deps --chown=1000:1000 /app/node_modules /app/node_modules
COPY --from=deps --chown=1000:1000 /app/packages/shared/node_modules /app/packages/shared/node_modules
COPY --from=deps --chown=1000:1000 /app/packages/db/node_modules /app/packages/db/node_modules
COPY --from=deps --chown=1000:1000 /app/packages/queue/node_modules /app/packages/queue/node_modules
COPY --from=deps --chown=1000:1000 /app/packages/net/node_modules /app/packages/net/node_modules
COPY --from=deps --chown=1000:1000 /app/apps/scraper/node_modules /app/apps/scraper/node_modules
COPY --from=build --chown=1000:1000 /app/packages/shared/package.json /app/packages/shared/package.json
COPY --from=build --chown=1000:1000 /app/packages/shared/dist /app/packages/shared/dist
COPY --from=build --chown=1000:1000 /app/packages/db/package.json /app/packages/db/package.json
COPY --from=build --chown=1000:1000 /app/packages/db/dist /app/packages/db/dist
COPY --from=build --chown=1000:1000 /app/packages/queue/package.json /app/packages/queue/package.json
COPY --from=build --chown=1000:1000 /app/packages/queue/dist /app/packages/queue/dist
COPY --from=build --chown=1000:1000 /app/packages/net/package.json /app/packages/net/package.json
COPY --from=build --chown=1000:1000 /app/packages/net/dist /app/packages/net/dist
COPY --from=build --chown=1000:1000 /app/apps/scraper/package.json /app/apps/scraper/package.json
COPY --from=build --chown=1000:1000 /app/apps/scraper/dist /app/apps/scraper/dist
USER 1000:1000
CMD ["node", "dist/main.js"]
