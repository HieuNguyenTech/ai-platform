# --- build ---
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json nest-cli.json ./
COPY src ./src
RUN npm run build

# --- runtime ---
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
COPY public ./public
# Thư mục file tải lên (gắn volume media trong docker-compose)
RUN mkdir -p /data/media && chown node:node /data/media
EXPOSE 3100
USER node
CMD ["sh", "-c", "node dist/db/migrate.js && node dist/main.js"]
