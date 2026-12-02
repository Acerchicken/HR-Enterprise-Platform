# ---- build ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig*.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- runtime ----
FROM node:20-alpine
# Phiên bản trả ở /health (NFR-8.5); workflow deploy truyền commit SHA. Gắn vào image nên rollback bằng retag vẫn đúng.
ARG APP_VERSION=dev
RUN apk update && apk upgrade --no-cache
# Bỏ npm/npx đi kèm image node: runtime không cần, và npm mang theo cross-spawn, tar có CVE (CVE-2026-137199, CVE-2026-59873).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app
ENV NODE_ENV=production
ENV APP_VERSION=${APP_VERSION}
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 3000
# Chạy migration rồi mới khởi động API (an toàn khi chạy lại: migration đã chạy sẽ được bỏ qua).
CMD ["sh", "-c", "node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js && node dist/main.js"]
