# The live site

`https://drop-back.app` runs on one server, next to unrelated sites. Everything of DropBack's is in `/opt/dropback` and in containers whose names start with `dropback-`.

| Part | Where | Reachable from |
|---|---|---|
| nginx site | `/etc/nginx/sites-available/drop-back.app`, a copy of `nginx.conf` | The internet |
| `store` | Container, `127.0.0.1:3300` | nginx only |
| `store24` | The same shop with the 24-hour wait, `127.0.0.1:3301` | nginx only |
| `db` | Container, Postgres 18, volume `dropback_db`. `store24` uses the database `dropback24` in it | Containers only |
| `watcher` | Container. Our one of the three watchers; Mike and Abby run the other two on their own servers | Containers only |
| `keeper` | Container. It answers questions about its health on port 8070 | Containers only |
| `monitor` | Container. Reads `/api/health` every minute and writes to the owner | Nothing; it only makes requests |
| `watcher24`, `keeper24` | The same for the 24-hour contracts | Containers only |
| Secrets | `/opt/dropback/secrets/*.env`, readable by root only | Each container gets its own file |

`store.env` also holds `RELAYER_SECRET`, the testnet account that pays shoppers' network fees. It has no role in any contract. When its balance runs low, fund it from Friendbot or replace it with a new funded account. `TILL_SECRET` is the shop's own account: it takes payments and gives wallets their test money. `OWNER_PASSKEYS` lists the public keys that may change the main shop; after changing it, run `docker compose up -d store`.

Only the store's signing key, the fee payer's key, the till's key, the keeper's key and one watcher key (`watcher-own.env`) are on the server. The admin and token issuer keys are not.

**The watchers' AI model.** The service `model` runs Qwen3.5 4B. Its file, 3.3 GB, is downloaded once. The second command tells it to use three threads, as many as it has processors; with its usual six it is 15 times slower.

```
docker compose exec model ollama pull qwen3.5:4b
printf 'FROM qwen3.5:4b\nPARAMETER num_thread 3\n' | docker compose exec -T model sh -c 'cat > /tmp/M && ollama create qwen3.5:4b-3threads -f /tmp/M'
```

See what the agents read with `docker compose logs --tail 20 watcher watcher24`. If it fails for long, remove `AGENT_URL` in `compose.yml` and change the site's text.

**Three watchers, on three servers.** Since 22 December 2026 the contracts accept the keys of three watchers: ours on this server, Mike's on Oracle Cloud and Abby's on Microsoft Azure, each set up as [docs/watcher-guide.md](../../docs/watcher-guide.md) says. Two of the three must sign the same price, so whoever controls this server cannot pay out alone. Only our watcher also asks the AI model; the other two read the price endpoint, because their machines have 1 GB of memory. The keepers ask all three. The contracts before that date, whose keys one developer made, are in `deploy/dev.json` and `deploy/previous/`.

## Two versions

| | `drop-back.app` | `24h.drop-back.app` |
|---|---|---|
| Contracts | `deploy/testnet.json` | `deploy/testnet-24h.json` |
| Between two checks | 60 seconds, for demonstrations | 24 hours, the real rule |
| Money | tUSDC, our own test token | Circle's testnet USDC, from faucet.circle.com |

Each has its own shop accounts, database and keeper, because one Stellar account cannot safely send from two programs at once. Both use the same receipt key and the same three watcher keys. A signature names its contract, so it never counts in the other version.

The 24-hour services start only with `docker compose --profile 24h up -d`. Before that, they need the DNS record, the certificate, `secrets/store24.env`, `secrets/keeper24.env` and the database `dropback24`. Then set `OTHER_VERSION_URL=https://24h.drop-back.app` in `.env` beside `compose.yml`, so that the demo links to it.

To add money to the 24-hour version, send testnet USDC to the admin account and run `pnpm fund:24h <the shop's address>`: half goes to the pool and half to the shop.

## Update

From the project folder, on a computer that can sign in to the server:

```bash
git archive HEAD | ssh root@158.220.74.246 'cd /opt/dropback && docker compose -f src/deploy/live/compose.yml exec -T db pg_dumpall -U postgres | gzip > backups/$(date -u +%Y%m%dT%H%M%SZ).sql.gz; mkdir src.new && tar -x -C src.new'
```

```bash
ssh root@158.220.74.246 'cd /opt/dropback && docker tag dropback dropback:before && cp -p src/deploy/live/.env src.new/deploy/live/.env && mv src "src.$(date -u +%Y%m%dT%H%M%SZ)" && mv src.new src && cd src/deploy/live && docker compose build store && docker compose --profile 24h up -d'
```

Without `.env`, the monitor forgets the second site; without `--profile 24h`, the 24-hour version keeps running the old code. Always unpack into an empty folder. Over the old one, files that we deleted stay behind and break the build. To go back, rename the folders again and run `docker tag dropback:before dropback` before `docker compose up -d`.

If `nginx.conf` changed, copy it to the path above, run `nginx -t`, and reload only if that passes.

## Keeper

`/opt/dropback/secrets/keeper.env` holds `KEEPER_SECRET`, a funded testnet account with no role in any contract, and `WATCHER_URLS`. See what it does with:

```bash
docker compose logs --tail 50 keeper
```

## Status and alerts

`https://drop-back.app/status` shows visitors whether each part works. `/api/health` is the same for programs: it answers 503 if something is broken.

`monitor` writes when a part is broken or low in two looks in a row, again every 6 hours, and when it works again. It looks at the pool, the keeper, the watchers, the network, the database, the shop's accounts, and the website itself. To get its messages on your phone:

1. In Telegram, write `/newbot` to `@BotFather` and follow its questions. It gives you a token.
2. Write any message to your new bot.
3. Put `TELEGRAM_BOT_TOKEN=<the token>` in `/opt/dropback/secrets/monitor.env`, readable by root only, and run `docker compose up -d monitor`. `docker compose logs monitor` then shows your chat's number.
4. Add `TELEGRAM_CHAT_ID=<the number>` to the same file and run `docker compose up -d monitor` again. The bot greets you.

The monitor is on the same server, so it cannot tell you that the whole server is down. A GitHub workflow, `.github/workflows/live-site.yml`, looks from outside every 30 minutes. GitHub sends an email to the person who last changed that schedule when a look fails.

With both versions online, set `SITES=https://drop-back.app,https://24h.drop-back.app` in `.env` beside `compose.yml`.

## zkTLS

The `prover` service is ready but **not running**: the live contracts accept only watcher readings. To switch, with new contracts whose `attest` accepts only zkTLS readings:

1. Put `RECLAIM_ORG_TOKEN` in `/opt/dropback/secrets/prover.env`, readable by root only.
2. Change the contract addresses in `compose.yml` and `deploy/testnet.json`.
3. Update as above, then start the prover with `docker compose --profile zktls up -d --build`.

The keeper asks the contract which kind of reading it accepts, so it needs no other change. The prover makes at most `PROOFS_PER_DAY` proofs; the count is in the volume `dropback_proofs`. After the limit, shoppers stay protected but payouts wait until the next day.

## Limits

- `DAILY_LIMIT_CENTS=200000`, `COVER_UP_TO_CENTS=20000` and `STARTER_CENTS=20000` in `store.env`: every product can be protected, a new wallet gets $200.00 of tUSDC, and all receipts of one day (UTC) together promise at most 2,000 tUSDC. Check the pool's free balance before raising them; `pnpm fund:testnet` adds tUSDC to the pool and the till. The 24-hour version keeps its small limits in `store24.env`, because its pool is Circle's USDC.
- nginx limits each address to 20 requests a second, 30 purchases or price drops a minute, 2 receipts a minute after the first 10, and 4 sponsored transactions a minute after the first 10.
- The store gives each address 6 receipts and 24 sponsored transactions a day (UTC). The counts are in memory, so restarting the store clears them.
- The database is backed up by hand before each update, to `/opt/dropback/backups` on the same server. Losing the server loses the visitors' orders and listings; protections and money are on the network.
- The certificate renews by itself through the server's Certbot timer.
