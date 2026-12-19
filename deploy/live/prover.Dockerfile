# The prover has its own image because zkFetch is AGPL-3.0 and downloads a native
# library. It holds no secret.
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@12.30.1
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter @dropback/prover... \
  && cd services/prover/zkfetch && pnpm install --frozen-lockfile \
  # Its installer only warns if the download fails, and a paid proof would fail later.
  && test -s node_modules/@reclaimprotocol/zk-fetch/lib/libreclaim-linux-*.so
# The count of used proofs goes here. Docker copies this owner to a new volume.
RUN install -d -o node -g node /data
ENV NODE_ENV=production
USER node
WORKDIR /app/services/prover
CMD ["node", "src/main.ts"]
