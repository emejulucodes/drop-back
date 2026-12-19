# The live site

`https://drop-back.app` runs on one server, next to unrelated sites. Everything of DropBack's is in `/opt/dropback` and in containers whose names start with `dropback-`.

| Part | Where | Reachable from |
|---|---|---|
| nginx site | `/etc/nginx/sites-available/drop-back.app`, a copy of `nginx.conf` | The internet |
| `store` | Container, `127.0.0.1:3300` | nginx only |
| `db` | Container, Postgres 18, volume `dropback_db` | Containers only |
| `watcher` | Container. One of the three watchers | Containers only |
| `keeper` | Not started: it needs two watchers | – |
| Secrets | `/opt/dropback/secrets/*.env`, readable by root only | Each container gets its own file |

`store.env` also holds `RELAYER_SECRET`, the testnet account that pays shoppers' network fees. It has no role in any contract. When its balance runs low, fund it from Friendbot or replace it with a new funded account.

Only the store's signing key, the fee payer's key and one watcher key are on the server. The admin and token issuer keys are not.

## Update

From the project folder, on a computer that can sign in to the server:

```bash
git archive HEAD | ssh root@158.220.74.246 'tar -x -C /opt/dropback/src && cd /opt/dropback/src/deploy/live && docker compose build store && docker compose up -d'
```

If `nginx.conf` changed, copy it to the path above, run `nginx -t`, and reload only if that passes.

## Start the keeper

Create `/opt/dropback/secrets/keeper.env` with `KEEPER_SECRET` (a new, funded testnet account with no role in any contract) and `WATCHER_URLS` (`http://watcher:8080` and the address of at least one other watcher), then:

```bash
docker compose --profile keeper up -d
```

## Limits

- nginx limits each address to 20 requests a second, 30 purchases or price drops a minute, 2 receipts a minute after the first 10, and 4 sponsored transactions a minute after the first 10.
- There is no backup of the database. Losing it loses the visitors' orders and listings; protections and money are on the network.
- The certificate renews by itself through the server's Certbot timer.
