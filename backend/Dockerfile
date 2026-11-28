# Veloce Fleet Backend — Multi-stage Dockerfile
# STATUS: not yet buildable — API runtime entry point (src/server.ts) is not implemented yet.
# See ../IMPLEMENTATION_STATUS.md.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY prisma ./prisma
COPY src ./src
RUN npx prisma generate && npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S veloce && adduser -S veloce -G veloce
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/dist ./dist
USER veloce
EXPOSE 5000
CMD ["node", "dist/server.js"]
