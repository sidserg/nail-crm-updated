# Альтернатива amvera.yml: сборка и запуск в Docker.
# Нужна, если хочется зафиксировать окружение целиком (например, для локального
# `docker run` или переноса на другой хостинг). Для Amvera достаточно amvera.yml.

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Ставим все зависимости: vite/tailwind/typescript нужны на этапе сборки
RUN npm ci

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=3000

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY package.json ./

RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "start"]
