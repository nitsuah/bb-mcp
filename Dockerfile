# ── Test stage ───────────────────────────────────────────────────────────────
FROM node:22-slim AS test

WORKDIR /app

COPY package.json ./
COPY package-lock.json ./
COPY tsconfig.json ./
COPY config/vitest.config.ts ./config/vitest.config.ts
COPY config/eslint.config.mjs ./config/eslint.config.mjs
COPY config/mcp-inspector.config.example.json ./config/mcp-inspector.config.example.json
COPY scripts ./scripts
COPY src ./src
COPY tests ./tests
RUN npm ci
RUN npm run build

# Run as the unprivileged user. Coverage writes to /app, and vitest writes a
# temporary file beside its config.
RUN mkdir -p node_modules/.vitest-cache \
  && chown node:node /app /app/config node_modules/.vitest-cache
USER node

CMD ["npm", "test"]
# ── Build stage ───────────────────────────────────────────────────────────────
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json ./
COPY package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src

RUN npm run build

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM node:22-slim AS runtime

WORKDIR /app

# Only copy production deps + compiled output
COPY package.json ./
COPY package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

# The container listens on all of its own interfaces; the published port is
# bound to loopback by default in config/docker-compose.yml.
# HOST defaults to 127.0.0.1 in config; docker-compose publishes to 127.0.0.1 by default.
EXPOSE 3100

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3100/health', (r) => { r.resume(); r.on('end', () => process.exit(r.statusCode === 200 ? 0 : 1)); }).on('error', () => process.exit(1))"

USER node

CMD ["node", "dist/index.js"]
