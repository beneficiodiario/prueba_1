# syntax=docker/dockerfile:1
#
# ControlDiario · imagen de producción (Node 24, usuario sin privilegios).
# Vía secundaria: el despliegue principal es Vercel (ver docs/despliegue.md).
#
#   docker build -t caudal --build-arg NEXT_PUBLIC_APP_URL=https://caudal.tudominio.com .
#
# Con Upstash Redis (sin volumen):
#   docker run -d --name caudal -p 3000:3000 --env-file .env.production caudal
#   (.env.production lleva BD_DB_KV_REST_API_URL, BD_DB_KV_REST_API_TOKEN,
#    BETTER_AUTH_URL y BREVO_API_KEY; nunca en git)
#
# Con el almacén local en fichero (UNA sola instancia; exige BETTER_AUTH_SECRET):
#   docker run -d --name caudal -p 3000:3000 -v caudal-data:/app/data --env-file .env.production caudal
#
# El volumen /app/data guarda el almacén local (kv.json) y las fotos de tickets
# (STORAGE_DRIVER=disk). NEXT_PUBLIC_* se incrusta al compilar: pásalas con --build-arg.

ARG NODE_IMAGE=node:24-bookworm-slim

# ── Dependencias ─────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
# `postinstall` ejecuta scripts/tesseract-assets.mjs: tiene que existir antes de `npm ci`.
COPY scripts ./scripts
RUN npm ci --no-audit --no-fund

# ── Compilación ──────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

ARG NEXT_PUBLIC_APP_URL=https://app.beneficiodiario.com
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}

COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build \
 && npm prune --omit=dev --no-audit --no-fund \
 && rm -rf .next/cache

# ── Ejecución ────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    KV_FILE=/app/data/kv.json \
    STORAGE_DRIVER=disk \
    UPLOADS_DIR=/app/data/uploads

# La imagen oficial ya trae el usuario sin privilegios "node" (uid 1000).
COPY --from=build --chown=node:node /app/package.json /app/next.config.ts /app/tsconfig.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
RUN mkdir -p /app/data/uploads && chown -R node:node /app/data

USER node
VOLUME ["/app/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/manifest.webmanifest').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "node_modules/next/dist/bin/next", "start"]
