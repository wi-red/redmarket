FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
ENV NEXT_TELEMETRY_DISABLED=1 CI=1
RUN npm install -g pnpm@12.23.0 && npm cache clean --force
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter @redmarket/web...
ARG APP_URL
ARG API_INTERNAL_URL
ENV NODE_ENV=production
RUN pnpm --filter @redmarket/web build

FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build --chown=1000:1000 /app/apps/web/.next/standalone ./
COPY --from=build --chown=1000:1000 /app/apps/web/.next/static ./apps/web/.next/static
USER 1000:1000
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["node", "server.js"]
