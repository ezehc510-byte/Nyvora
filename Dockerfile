# Production Dockerfile for Nyvora on Google Cloud Run (gen-lang-client-0689889677)
FROM node:22-bookworm-slim AS base

WORKDIR /app

# Build dependencies for native addons (better-sqlite3) if prebuild fallback is needed
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* bun.lock* ./
RUN npm ci

COPY . .

# Build frontend bundle into /app/dist
RUN npm run build && npm prune --omit=dev

# Ensure runtime directories exist for temporary SQLite payment ledger & uploads
RUN mkdir -p /app/data /app/uploads

ENV NODE_ENV=production
ENV PORT=8080
ENV APP_URL=https://nyvora.com.ng
ENV PUBLIC_WEBHOOK_BASE_URL=https://nyvora.com.ng
ENV PUBLIC_WEBHOOK_VERIFIED=true
ENV PAYMENT_BACKEND_PROVIDER=aistudio
ENV PAYMENT_SQLITE_PATH=/app/data/nyvora-payments.db

EXPOSE 8080

CMD ["npm", "start"]
