# Prover

Asks Reclaim to prove a listing's price on the live store. The keeper uses it when the `attest` contract accepts zkTLS readings. zkTLS proves what the store's server returned; we trust Reclaim's attestor signature for that.

- `POST /prove` with `{"listing_id":"kb-7f3a"}` returns the proof for `submit_zktls_reading`, and how far Reclaim's clock was behind ours.
- `GET /health` shows how many proofs are left today.

**Every proof uses Reclaim quota**, so it checks the price for free first, makes one proof at a time, gives a proof again for 45 seconds, stops for 5 minutes after a failure, and keeps a daily limit that survives restarts. It listens on this computer only.

| Setting | Meaning |
|---|---|
| `RECLAIM_ORG_TOKEN` | Reclaim Builder organisation token |
| `PROOFS_PER_DAY` | Limit for any 24 hours. Each payout needs two |
| `PROOF_USAGE_FILE` | Where it counts attempts |
| `PORT` | Default 8090 |

`zkfetch/` runs Reclaim's library in a process of its own. It is AGPL-3.0 and outside the workspace: run `pnpm install` in that folder once. `pnpm zktls:e2e` tests everything on testnet and uses two proofs.
