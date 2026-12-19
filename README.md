# DropBack

DropBack pays shoppers the difference in USDC when a price falls after they buy. The price drop must be proven to a smart contract on Stellar testnet.

**Status: in development. All four contracts are on testnet and the keeper has paid out there by itself after a price drop. The watchers and keeper run on one computer so far. The store's pages and the wallet are not built yet.** See [BUILD_LOG.md](BUILD_LOG.md) for evidence.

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

| Contract | Job | Address |
|---|---|---|
| `pool` | Holds the money and reserves payouts | [CCASNRY3QO446IRPEPARSJ6GJ6ICLMD2FWYR7Z62P4XTOBY4QI4NYVNA](https://stellar.expert/explorer/testnet/contract/CCASNRY3QO446IRPEPARSJ6GJ6ICLMD2FWYR7Z62P4XTOBY4QI4NYVNA) |
| `policy` | Records protected purchases | [CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG](https://stellar.expert/explorer/testnet/contract/CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG) |
| `attest` | Accepts proven prices | [CCI5N46SOMVXINE3KNI2XZHKB7VFRFKQSGXC7IUKYNN63G4QTC4RNNPT](https://stellar.expert/explorer/testnet/contract/CCI5N46SOMVXINE3KNI2XZHKB7VFRFKQSGXC7IUKYNN63G4QTC4RNNPT) |
| `claim` | Checks two prices and pays | [CDIVD67XYSKWDRHO3SIYBW67ATBLD4J6CSA3ISSTFJ4HI3UZL3PF5WKK](https://stellar.expert/explorer/testnet/contract/CDIVD67XYSKWDRHO3SIYBW67ATBLD4J6CSA3ISSTFJ4HI3UZL3PF5WKK) |

One complete run, $120.00 to $95.00. Two keepers did everything after the price drop, and one was killed and restarted halfway:

| Step | Result |
|---|---|
| [Purchase protected](https://stellar.expert/explorer/testnet/tx/0c755026b5ed4c3b989bdb4fa6f043be4aeea9d2b3d069ca7cecc19a45458413) | $30.00 reserved |
| [First price reading](https://stellar.expert/explorer/testnet/tx/6d0c32fe3b11d96f7a0ffa4c5c57a862a3e95d9a24d89c7507fdc2ad890a96ba) | $95.00 |
| [Second price reading](https://stellar.expert/explorer/testnet/tx/f0e466f7d5f6ccc0570fc36a16d6dd1724808e11b2440081f28d470d82157f69), at least 60 seconds later | $95.00 |
| [Claim](https://stellar.expert/explorer/testnet/tx/4ee916bd809ebbe3e3fb5befaeec41c7289c29c7e914d027da10d0522d283baf) | **25 tUSDC paid to the shopper** |

Three watchers read the store's price and signed it:

| Step | Result |
|---|---|
| [The $120.00 they read](https://stellar.expert/explorer/testnet/tx/8c9d03c161f7c05f53bc149d931564d3fa457b196b4751cdeb0baf75c80cdf88) | Accepted |
| [The same signatures with the price changed to $1.00](https://stellar.expert/explorer/testnet/tx/f86bc43f64992a1b77d3add5c8702c4c97313f2ea9792e645fb788d8ac1e5b49) | Failed, as it must |

The demo gap between readings is 60 seconds; the product rule is 24 hours. All hashes are in [deploy/testnet.json](deploy/testnet.json).

To make your own deployment: `pnpm keys`, `pnpm deploy:testnet`, `pnpm e2e:testnet` (the full flow), `pnpm reading:testnet` (three watchers and a forged reading). After changing a contract, copy its WASM to `deploy/wasm/` and run `pnpm bindings`.

## Documents

- [AGENTS.md](AGENTS.md): specification
- [BUILD_PLAN_AND_PROMPTS.md](BUILD_PLAN_AND_PROMPTS.md): daily plan
- [docs/interfaces.md](docs/interfaces.md): contract functions, errors, events and signed messages

## What is simulated

In the $120.00 to $95.00 run, real watcher processes read the price and real keepers claimed, but the store was a small stand-in whose price a script lowered, because our store cannot change a price yet. Every program ran on one computer, and one developer holds all three watcher keys. The token is `tUSDC`, our own test asset, not Circle's USDC. The product catalogue is a fixed list in the code. Checkout, the store and commissions will also be simulated.
