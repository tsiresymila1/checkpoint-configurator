# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS frontend
WORKDIR /build
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY src ./src
COPY public ./public
COPY index.html tsconfig.json vite.config.ts components.json ./
RUN pnpm run build

FROM python:3.12-slim-bookworm AS python-dependencies
WORKDIR /build
COPY requirements.txt ./
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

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
RUN groupadd --gid 10001 studio && useradd --uid 10001 --gid studio --no-create-home studio \
    && mkdir /data && chown studio:studio /data
COPY --chown=studio:studio backend ./backend
COPY --from=frontend --chown=studio:studio /build/dist ./dist
USER studio:studio
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/ready',timeout=3)"
CMD ["granian","--interface","asgi","--factory","--host","0.0.0.0","--port","8000","--workers","1","backend.app:create_app"]
