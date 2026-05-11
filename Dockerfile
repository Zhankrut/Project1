# ────────────────────────────────────────────────
# Stage 1: Dependencies
# ────────────────────────────────────────────────
FROM node:20-alpine AS deps

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# ────────────────────────────────────────────────
# Stage 2: Build (compile TypeScript)
# ────────────────────────────────────────────────
FROM node:20-alpine AS build

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json ./
COPY prisma ./prisma
COPY src ./src

# Generate Prisma client
RUN npx prisma generate

# Compile TypeScript
RUN npx tsc

# ────────────────────────────────────────────────
# Stage 3: Production image
# ────────────────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app
ENV NODE_ENV=production

# Copy production deps from stage 1
COPY --from=deps /app/node_modules ./node_modules

# Copy compiled JS from stage 2
COPY --from=build /app/dist ./dist

# Copy Prisma schema + generated client
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma

# Copy package.json for metadata
COPY package.json ./

EXPOSE 4000

CMD ["node", "dist/index.js"]
