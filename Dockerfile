# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS frontend
WORKDIR /build
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY src ./src
COPY public ./public
# What the screens share with the server.
COPY backend/features/lite/*.json ./backend/features/lite/
COPY scripts/copy-decoders.mjs ./scripts/
COPY index.html tsconfig.json vite.config.ts components.json ./
RUN pnpm run build

FROM python:3.12-slim-bookworm AS python-dependencies
WORKDIR /build
COPY requirements.txt ./
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

# The coding-agent CLIs an administrator can connect in Connections (Claude Code and Codex), with the
# Node runtime Codex's launcher needs. Pinned: a CLI update changes how it talks to our tools.
FROM node:24-bookworm-slim AS agent-clis
ARG CLAUDE_CODE_VERSION=2.1.318
ARG CODEX_VERSION=0.164.0
RUN npm install --global --omit=dev --no-fund --no-audit \
      @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} @openai/codex@${CODEX_VERSION} \
    && claude --version && codex --version

FROM python:3.12-slim-bookworm AS runtime
ARG VCS_REF=local
ARG SOURCE_URL=https://github.com/tsiresymila1/checkpoint-configurator
LABEL org.opencontainers.image.title="CPG Studio" \
      org.opencontainers.image.source=$SOURCE_URL \
      org.opencontainers.image.revision=$VCS_REF
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CHECKPOINT_DATA_DIR=/data \
    HOME=/tmp
WORKDIR /app
COPY --from=python-dependencies /install /usr/local
COPY --from=agent-clis /usr/local/bin/node /usr/local/bin/node
COPY --from=agent-clis /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/@openai/codex/bin/codex.js /usr/local/bin/codex \
    && ln -s ../lib/node_modules/@anthropic-ai/claude-code/bin/claude.exe /usr/local/bin/claude \
    && codex --version && claude --version
RUN groupadd --gid 10001 studio && useradd --uid 10001 --gid studio --no-create-home studio \
    && mkdir /data && chown studio:studio /data
COPY --chown=studio:studio backend ./backend
COPY --from=frontend --chown=studio:studio /build/dist ./dist
USER studio:studio
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/ready',timeout=3)"
CMD ["granian","--interface","asgi","--factory","--host","0.0.0.0","--port","8000","--workers","1","backend.app:create_app"]
