# Image unique de Paryaj Paw (Railway) : l'API NestJS et les pages de la boutique (caisse, administration, écrans TV),
# servies par le même serveur et la même adresse. Le conteneur de Vercel reste décrit par backend/Dockerfile.

FROM node:22-slim AS build
WORKDIR /repo
# Outils de compilation pour les modules natifs (argon2) au cas où aucun binaire préconstruit ne correspond.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY backend/package.json backend/package-lock.json backend/
RUN cd backend && npm install --no-audit --no-fund
COPY backend/tsconfig.json backend/tsconfig.build.json backend/
COPY backend/src backend/src
RUN cd backend && npm run build && npm prune --omit=dev --no-audit --no-fund
# Pages de la boutique : web/scripts/copy-shop.mjs les rassemble dans web/dist (aucune dépendance à installer).
COPY *.html admin.webmanifest sw-admin.js ./
COPY js js
COPY css css
COPY assets assets
COPY web/scripts web/scripts
ARG SITE_URL=https://paryajpaw.online
RUN SITE_URL=$SITE_URL node web/scripts/copy-shop.mjs

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production FRONT_DIR=/app/front
COPY --from=build /repo/backend/package.json ./
COPY --from=build /repo/backend/node_modules ./node_modules
COPY --from=build /repo/backend/dist ./dist
# Les fichiers de migration sont lus à l'exécution (migrateOnBoot en production).
COPY backend/migrations ./migrations
COPY --from=build /repo/web/dist ./front
USER node
# Le serveur écoute sur process.env.PORT (fourni par la plateforme) ; 3000 par défaut.
EXPOSE 3000
CMD ["node", "dist/main.js"]
