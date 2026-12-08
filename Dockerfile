# ==============================================================================
# MyExam Standalone Server Dockerfile (Node.js 22 + SQLite)
# ==============================================================================
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Build dependencies for native better-sqlite3 module
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi

COPY . .
RUN npm run build

# ==============================================================================
# Production Runtime Stage
# ==============================================================================
FROM node:22-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_PATH=/app/data/myexam.db

RUN groupadd --system myexam && useradd --system --gid myexam myexam \
    && mkdir -p /app/data && chown -R myexam:myexam /app

COPY --from=builder --chown=myexam:myexam /app/node_modules ./node_modules
COPY --from=builder --chown=myexam:myexam /app/dist ./dist
COPY --from=builder --chown=myexam:myexam /app/src ./src
COPY --from=builder --chown=myexam:myexam /app/server.ts ./server.ts
COPY --from=builder --chown=myexam:myexam /app/package.json ./package.json

USER myexam

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.ts"]
