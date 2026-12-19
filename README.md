# DropBack

DropBack pays shoppers the difference in USDC when a price falls after they buy. The price drop must be proven to a smart contract on Stellar testnet.

**Status: in development. `attest`, `pool` and `policy` are on testnet. `claim`, the store, the watchers and the keeper are not built yet, so no payout is possible.** See [BUILD_LOG.md](BUILD_LOG.md) for evidence.

## Develop

Needs Node.js 22.19+, pnpm, rustup and Stellar CLI 30.1.0. `rust-toolchain.toml` selects the Rust version.

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Run the site | `pnpm dev`, then open `/api/price/kb-7f3a` |
| Check TypeScript | `pnpm lint && pnpm typecheck && pnpm test && pnpm build` |
| Check contracts | `cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace` |
| Build contracts | `stellar contract build --locked --out-dir target/contracts` |

## On testnet

| Contract | Address |
|---|---|
| `attest` | [CBNNYL7KTZRAFNIVIDTYU5GX6PRRPW6OWZRWN2TG54UCDBYSA4TJ4JF7](https://stellar.expert/explorer/testnet/contract/CBNNYL7KTZRAFNIVIDTYU5GX6PRRPW6OWZRWN2TG54UCDBYSA4TJ4JF7) |
| `pool` | [CDVYJ3ROJH7V22YJF3O5JISGPO6CSPGJPARPP6GAFKT57NP3P74BZWXR](https://stellar.expert/explorer/testnet/contract/CDVYJ3ROJH7V22YJF3O5JISGPO6CSPGJPARPP6GAFKT57NP3P74BZWXR) |
| `policy` | [CC6PHXGSVZ6GBKMHGLPKDJKSAQ63723VJMCZYAP22DM7TXVRFD7MDIBK](https://stellar.expert/explorer/testnet/contract/CC6PHXGSVZ6GBKMHGLPKDJKSAQ63723VJMCZYAP22DM7TXVRFD7MDIBK) |

| Sample | Result |
|---|---|
| [A $120.00 purchase is protected](https://stellar.expert/explorer/testnet/tx/3d04f379def5710ad7ba185c9a7c10d6762df96b1735316e988aaf208e688456) | Succeeded |
| [Two watchers prove a price of $95.00](https://stellar.expert/explorer/testnet/tx/7343f4805ae4776bed59e8823290c0815a26b99cdf6bb2cf0944fa297cd2c09b) | Succeeded |
| [The same signatures with the price changed to $1.00](https://stellar.expert/explorer/testnet/tx/7beb658e97f7dfb95abcb4b24458b01a7de7ea60ed6f15e1f1e7d4fc6cc28814) | Failed, as it must |

All hashes are in [deploy/testnet.json](deploy/testnet.json). These addresses will change when `claim` is finished.

To make your own deployment: `pnpm keys`, `pnpm deploy:testnet`, `pnpm policy:testnet`, `pnpm reading:testnet`. After changing a contract, copy its WASM to `deploy/wasm/` and run `pnpm bindings`.

## Documents

- [AGENTS.md](AGENTS.md): specification
- [BUILD_PLAN_AND_PROMPTS.md](BUILD_PLAN_AND_PROMPTS.md): daily plan
- [docs/interfaces.md](docs/interfaces.md): contract functions, errors, events and signed messages

## What is simulated

The sample prices are made up and signed by a script, because the watcher service does not exist yet, and one developer holds all three watcher keys. The token is `tUSDC`, our own test asset, not Circle's USDC. The product catalogue is a fixed list in the code. Checkout, the store and commissions will also be simulated.
