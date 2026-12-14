# Start-Auction platform. Build on the server, never on a laptop with a slow line:
#   docker build --memory=1200m -t start-auction .
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && NODE_OPTIONS=--max-old-space-size=900 npx next build

# The web app
FROM node:22-alpine AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
CMD ["node", "server.js"]

# Tools: migrations, seed and the nightly feed download (same image, full node_modules)
FROM node:22-alpine AS tools
WORKDIR /app
COPY --from=build /app ./
CMD ["npx", "tsx", "scripts/feed-pull.ts"]
