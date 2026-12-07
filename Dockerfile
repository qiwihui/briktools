FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@8 --activate

COPY package.json pnpm-lock.yaml tsconfig.json vite.config.ts index.html ./
RUN pnpm install --frozen-lockfile

COPY src ./src
COPY public ./public
COPY scripts/build-selfhosted-sw.mjs ./scripts/build-selfhosted-sw.mjs

RUN VITE_DISABLE_TELEMETRY=1 npx vite build \
  && node scripts/build-selfhosted-sw.mjs \
  && rm -rf dist/og dist/briktools-indexnow-*.txt

FROM nginx:1.27-alpine-slim AS runner

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1
