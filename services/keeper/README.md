# Keeper

Finds price drops and gets shoppers paid. Every 15 seconds it looks at each active policy. When the store's price is below the price paid, it asks the watchers for a proven reading, takes a second one after the minimum gap, and calls `claim`.

It has no special permission in any contract: anyone can run one, with any funded testnet account.

## Restarts and copies

Everything it needs to carry on is on the ledger, so it can stop at any point and start again. Several keepers can run together. The contracts accept each observation once and pay each policy once, so the slower keeper's transaction fails and costs only its network fee.

If no round finishes for 10 minutes, it ends itself, so that Docker starts it afresh.

## Proofs

The source of proofs is one interface, `ProofSource` in `src/keeper.ts`. `src/watchers.ts` asks every watcher, checks each signature, and submits two that agree. One broken or dishonest watcher cannot stop it. `src/zktls.ts` asks our prover for a Reclaim proof instead. The `attest` contract's enabled method decides which one is used.

## Run one

| Setting | Meaning |
|---|---|
| `KEEPER_SECRET` | Account that pays the network fees |
| `CLAIM_CONTRACT_ID` | `contracts.claim.id` in `deploy/testnet.json`. The other contracts are found through it |
| `STORE_URL` | `https://drop-back.app` |
| `WATCHER_URLS` | Addresses of at least two watchers, separated by commas |
| `PROVER_URL` | Instead of `WATCHER_URLS`, if `attest` accepts zkTLS readings |
| `STELLAR_RPC_URL` | Default `https://soroban-testnet.stellar.org` |
| `HEALTH_PORT`, `HEALTH_HOST` | Optional. `GET /health` there shows the age of its last round, whether it sees the network, payouts that failed, and how many watchers answer. Default host `127.0.0.1` |

```bash
pnpm --filter @dropback/keeper start
```

Its clock must be within 5 seconds of the watchers' clocks, or they refuse to sign.

`pnpm e2e:testnet` runs two keepers and three watchers on one computer and waits for a payout.
