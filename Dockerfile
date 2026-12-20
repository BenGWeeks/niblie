FROM oven/bun:1.4.1 AS bun
FROM node:24-bookworm-slim
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/apps/web
COPY apps/web/package.json apps/web/bun.lock ./
RUN bun install --frozen-lockfile
COPY apps/web ./
COPY services/bridge /app/services/bridge
COPY services/recognition/frame-sample.ts /app/services/recognition/frame-sample.ts
COPY services/plaf103-link/trial-wire.ts /app/services/plaf103-link/trial-wire.ts
ENV NEXT_TELEMETRY_DISABLED=1
RUN DATABASE_URL=file:/tmp/niblie-build.db BETTER_AUTH_SECRET=isolated-build-only-placeholder-secret-2026 bun run build
RUN chown -R node:node /app
USER node
ARG NIBLIE_REVISION
ENV NIBLIE_REVISION=${NIBLIE_REVISION}
ENV NODE_ENV=production PORT=3100 DATABASE_URL=file:/data/niblie.db RECORDINGS_DIR=/data/recordings PET_PHOTOS_DIR=/data/pet-photos PET_REFERENCE_DIR=/data/pet-references FOOD_PHOTOS_DIR=/data/food-photos
EXPOSE 3100
CMD ["sh", "-c", "bun run db:migrate && exec bun run start -- --hostname 0.0.0.0 --port ${PORT:-3100}"]
