# Deployments

| File | What |
|---|---|
| `testnet.json` | The 60-second demo, with tUSDC: addresses, settings and transactions. `drop-back.app` uses it |
| `testnet-24h.json` | The 24-hour version, with Circle's testnet USDC. `24h.drop-back.app` uses it |
| `dev.json` | Development contracts, whose three watcher keys are in one `.env`. `pnpm deploy:dev` writes it; `pnpm dev` and the local test scripts use it. Until 22 December 2026 these were also the live 60-second contracts |
| `previous/` | The 24-hour contracts used until 22 December 2026 |
| `zktls.json`, `zktls-trial.json` | The texts that a zkTLS proof must match, and the trial contract |
| `wasm/` | The built contracts, so that `pnpm demo` needs no Rust |
| `live/` | How the live server runs |

## Is the code on the network the code in this repository?

This prints the fingerprint of the code that a contract really runs. It must equal `wasm_hash` in the files above, and the SHA-256 of the file in `wasm/`:

```bash
stellar contract fetch --network testnet --id CDZKTVDKR3FSBXAY5GYC3BNYQRHNXV7BNYK6NNH2QD3F3CBI6CAA6YR5 | shasum -a 256
shasum -a 256 wasm/dropback_claim.wasm
```

On 22 December 2026, after the new contracts with three independent watchers were deployed, all eight live contracts matched, and both versions run the same four files from `wasm/`:

| Contract | Fingerprint |
|---|---|
| `pool` | `464973d79700e32030b53d1aab6d4999f81a226cdf2fd50d7bfd1009044b1691` |
| `policy` | `f3a1c244a7ca0797d02f4de3ecf07f8221d3ae37e84726bdfeb56ef57c462822` |
| `attest` | `9b68c5925c7882a5c4c99b56d38d68c52452903ccc7b1832e4e93776d8f4517c` |
| `claim` | `abb08483970b8f779f5beb9421b2f247fecc1ebc59d8f30f35ca07bfa6b6c38a` |

To get the same files from the source, check out the commit that added them and run `stellar contract build --locked --out-dir target/contracts` with the pinned versions:

| Files | Commit |
|---|---|
| `pool`, `policy`, `claim` | `c9f7ca8`, "Deploy all four contracts and run the full payout on testnet" |
| `attest` | `bea258c`, "Accept Reclaim zkTLS proofs in attest by rebuilding the signed message" |

On 20 December this rebuild reproduced every fingerprint exactly. The commit hashes changed since then, because planning files were removed from the history; the contract code in those commits did not change. Nobody has rebuilt them from source since then. A build of the newest commit gives other fingerprints for `pool`, `policy` and `claim`, although their own code has not changed: the types that they share with `attest` gained the zkTLS entries.
