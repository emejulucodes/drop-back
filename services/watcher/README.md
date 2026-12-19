# Watcher

Reads a price from the store and signs what it saw. The `attest` contract accepts a price only when two of the three watchers signed the same listing, price and time.

## Addresses

`POST /observe` with `{"listing_id":"kb-7f3a","observed_at":1800000000}` returns:

```json
{"listing_id":"kb-7f3a","price_cents":9500,"observed_at":1800000000,"public_key":"<hex>","signature":"<hex>"}
```

| Error | Status | Meaning |
|---|---|---|
| `invalid_request` | 400 | Not the two fields above, or any extra field, such as a price |
| `invalid_listing_id` | 400 | Listing IDs match `[a-z0-9-]{1,40}` |
| `listing_not_found` | 404 | The store does not know the listing |
| `clock_mismatch` | 409 | `observed_at` is more than 30 seconds from the watcher's clock |
| `request_too_large` | 413 | Over 1,024 bytes |
| `store_unavailable`, `invalid_store_response` | 502 | Nothing was signed |
| `store_timeout` | 504 | The store took over 5 seconds |

`GET /health` shows the watcher's public key, contract and clock.

## Safeguards

- It fetches the price itself, over HTTPS unless the store is on the same computer, and never follows a redirect.
- The store's reply must match the specified JSON exactly, character for character.

## Run one

| Setting | Meaning |
|---|---|
| `WATCHER_SECRET` | This watcher's secret key. Create it on the host and never share it |
| `ATTEST_CONTRACT_ID` | `contracts.attest.id` in `deploy/testnet.json`. It changes with each deployment |
| `STORE_URL` | `https://drop-back.app` |
| `HOST`, `PORT` | Default `127.0.0.1` and `8080` |

```bash
pnpm --filter @dropback/watcher start
```

`pnpm reading:testnet` starts the store and three watchers on one computer and submits their reading.
