# One image for the store, the watcher and the keeper. It holds no secret.
FROM node:22-slim
RUN npm install --global pnpm@12.30.1
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm install --frozen-lockfile && pnpm build
ENV NODE_ENV=production
USER node
