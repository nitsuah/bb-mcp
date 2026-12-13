# ── Build image for bb-mcp promo rendering ────────────────────────────────────
FROM node:22-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-pip python3-venv \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir numpy scipy

ENV PATH="/opt/venv/bin:$PATH"

WORKDIR /repo

# ── Test stage ────────────────────────────────────────────────────────────────
FROM base AS test

COPY package.json package-lock.json ./
RUN npm ci
COPY config/vitest.config.ts ./config/vitest.config.ts
COPY src/ ./src/
COPY tests/ ./tests/

COPY promo/render.cjs ./promo/render.cjs

RUN mkdir -p node_modules/.vitest-cache \
  && chown node:node /repo /repo/config \
  && chown -R node:node node_modules
USER node

CMD ["npm", "test"]

# ── Promo render stage ────────────────────────────────────────────────────────
FROM base AS promo

# Install browsers where the unprivileged user can read them.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY package.json package-lock.json ./
# Run the CLI of the package render.cjs loads: `npm install` brings dev packages
# back, and their older `playwright` command would fetch a different browser.
RUN npm ci --omit=dev && npm install playwright \
  && node node_modules/playwright/cli.js install-deps chromium \
  && node node_modules/playwright/cli.js install chromium

COPY promo/render.cjs /repo/render.cjs
COPY promo/ /repo/promo/
# COPY and the Playwright install leave these root-owned; hand them to the
# runtime user so reads never depend on default modes.
RUN chown -R node:node /repo/render.cjs /repo/promo /ms-playwright

USER node

CMD ["node", "/repo/render.cjs"]