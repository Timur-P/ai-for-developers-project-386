FROM node:22.20.0-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci

FROM node:22.20.0-alpine AS frontend-build
WORKDIR /app
COPY --from=deps /app /app
COPY frontend frontend
COPY shared shared
COPY openapi openapi
COPY tspconfig.yaml tspconfig.yaml
RUN npm run openapi:typespec && npm run openapi:client && npm run build -w frontend

FROM node:22.20.0-alpine AS backend-build
WORKDIR /app
COPY --from=deps /app /app
COPY backend backend
COPY shared shared
RUN npm run build -w backend

FROM node:22.20.0-alpine AS runtime
WORKDIR /app
COPY --from=frontend-build /app/frontend/dist /app/frontend/dist
COPY --from=backend-build /app/backend/dist /app/backend/dist
COPY --from=backend-build /app/shared /app/shared
COPY --from=backend-build /app/node_modules /app/node_modules

ENV FRONTEND_DIST=/app/frontend/dist
ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "/app/backend/dist/server.js"]