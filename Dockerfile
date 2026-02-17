# Privacy Proxy Agent — Docker image for on-prem enterprise deployment
# Includes: local agent + Ollama for LLM detection

FROM node:22-slim AS builder

WORKDIR /app

# Copy monorepo files
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/tsconfig.json packages/core/
COPY packages/agent/package.json packages/agent/tsconfig.json packages/agent/

# Install dependencies
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
RUN pnpm install --frozen-lockfile

# Copy source
COPY packages/core/src packages/core/src/
COPY packages/agent/src packages/agent/src/

# Build
RUN pnpm run build

# --- Runtime ---
FROM node:22-slim

WORKDIR /app

# Install production deps only
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml ./
COPY --from=builder /app/packages/core/package.json packages/core/
COPY --from=builder /app/packages/agent/package.json packages/agent/

RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
RUN pnpm install --prod --frozen-lockfile

# Copy built files
COPY --from=builder /app/packages/core/dist packages/core/dist/
COPY --from=builder /app/packages/agent/dist packages/agent/dist/

# Environment variables
ENV PORT=8787
ENV HOST=0.0.0.0
ENV OLLAMA_ENDPOINT=http://host.docker.internal:11434
ENV OLLAMA_MODEL=llama3.2
ENV LLM_DETECTION=true

EXPOSE 8787

CMD ["node", "packages/agent/dist/cli.js", \
     "--port", "8787", \
     "--ollama-endpoint", "${OLLAMA_ENDPOINT}", \
     "--ollama-model", "${OLLAMA_MODEL}"]
