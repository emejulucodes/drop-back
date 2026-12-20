# Deployments

| File | What |
|---|---|
| `testnet.json` | The 60-second demo, with tUSDC: addresses, settings and transactions. `drop-back.app` uses it |
| `testnet-24h.json` | The 24-hour version, with Circle's testnet USDC. `24h.drop-back.app` uses it |
| `zktls.json`, `zktls-trial.json` | The texts that a zkTLS proof must match, and the trial contract |
| `wasm/` | The built contracts, so that `pnpm demo` needs no Rust |
| `live/` | How the live server runs |

## Is the code on the network the code in this repository?

This prints the fingerprint of the code that a contract really runs. It must equal `wasm_hash` in the files above:

```bash
stellar contract fetch --network testnet --id CDIVD67XYSKWDRHO3SIYBW67ATBLD4J6CSA3ISSTFJ4HI3UZL3PF5WKK | shasum -a 256
```

On 20 December 2026, all eight contracts matched. To get the same fingerprints from the source, check out the commit that was deployed and run `stellar contract build --locked --out-dir target/contracts`:

| Contracts | Commit |
|---|---|
| All four of the demo; `pool`, `policy` and `claim` of the 24-hour version | `56a6c5a` |
| `attest` of the 24-hour version, the zkTLS trial and `wasm/` | `bdb1216` |

We did this on a Mac with the pinned versions, and every fingerprint was the same. A build of the newest commit gives other fingerprints for `pool`, `policy` and `claim`, although their own code has not changed since: the types that they share with `attest` gained the zkTLS entries.
