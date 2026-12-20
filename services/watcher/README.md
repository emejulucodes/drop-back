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
| `clock_mismatch` | 409 | `observed_at` is more than 5 seconds from the watcher's clock |
| `request_too_large` | 413 | Over 1,024 bytes |
| `store_unavailable`, `invalid_store_response` | 502 | Nothing was signed |
| `agent_disagrees`, `agent_sees_no_price` | 409 | The agent read another price on the page, or none. Nothing was signed |
| `agent_unavailable` | 502 | The agent gave no usable answer. Nothing was signed |
| `agent_waits`, `agent_daily_limit` | 503 | It failed a moment ago, or has looked 200 times today |
| `store_timeout` | 504 | The store took over 5 seconds |

`GET /health` shows the watcher's public key, contract and clock, and its agent's model and whether it works (`null` without an agent).

## Safeguards

- It fetches the price itself, over HTTPS unless the store is on the same computer, and never follows a redirect.
- The store's reply must match the specified JSON exactly, character for character.

## The AI agent

With `AGENT_URL`, the watcher also asks an AI model what the product costs. The agent has two tools: `open_page`, which opens pages of this shop only, and `report_price`. It opens `/listings/<listing_id>`, reads it, and reports the price as the page shows it. It is not told which price to expect.

The watcher signs only if that price stands on a page that the agent opened, and equals the price endpoint's. So the agent can hold a signature back, but it can never set the price, and it never sees the key.

The model is Qwen3.5 4B (Apache 2.0), run by [Ollama](https://ollama.com) on our own server: no account, key or bill. After a failure the wait doubles, up to 15 minutes, and one watcher looks at most 200 times a day, so a fault cannot keep the server busy.

## Run one

| Setting | Meaning |
|---|---|
| `WATCHER_SECRET` | This watcher's secret key. Create it on the host and never share it |
| `ATTEST_CONTRACT_ID` | `contracts.attest.id` in `deploy/testnet.json`. It changes with each deployment |
| `STORE_URL` | `https://drop-back.app` |
| `AGENT_URL` | Where the AI model runs, such as `http://127.0.0.1:11434`. Without it, the price endpoint alone is enough |
| `AGENT_MODEL` | Default `qwen3.5:4b` |
| `HOST`, `PORT` | Default `127.0.0.1` and `8080` |

```bash
pnpm --filter @dropback/watcher start
```

`pnpm reading:testnet` starts the store and three watchers on one computer and submits their reading.
