# DropBack

DropBack pays shoppers the difference in USDC when a price falls after they buy. The price drop must be proven to a smart contract on Stellar testnet.

**Status: in development. `pool` and `policy` are on testnet. `attest`, `claim`, the store, the watchers and the keeper are not built yet, so no payout is possible.** See [BUILD_LOG.md](BUILD_LOG.md) for evidence.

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
| `pool` | [CB42SOVFG7VAY2T23ZL3YB5KPRTMJ32DCLOMNAWZZWBTMG5AQTVUX42W](https://stellar.expert/explorer/testnet/contract/CB42SOVFG7VAY2T23ZL3YB5KPRTMJ32DCLOMNAWZZWBTMG5AQTVUX42W) |
| `policy` | [CD43FEONIXDRHUM2A3AKPBTXJKR7BMEHS7YPIXLL5PNATVSZF36M2UDV](https://stellar.expert/explorer/testnet/contract/CD43FEONIXDRHUM2A3AKPBTXJKR7BMEHS7YPIXLL5PNATVSZF36M2UDV) |

Sample: [a $120.00 purchase being protected](https://stellar.expert/explorer/testnet/tx/8e77bb1cc86a7275dfa5ed8c49d0df7f897ef41561b0b26b3b33d1e407f2ce40). All hashes are in [deploy/testnet.json](deploy/testnet.json). These addresses will change when `claim` is finished.

To make your own deployment: `pnpm keys`, `pnpm deploy:testnet`, `pnpm policy:testnet`. After changing a contract, copy its WASM to `deploy/wasm/` and run `pnpm bindings`.

## Documents

- [AGENTS.md](AGENTS.md): specification
- [BUILD_PLAN_AND_PROMPTS.md](BUILD_PLAN_AND_PROMPTS.md): daily plan
- [docs/interfaces.md](docs/interfaces.md): contract functions, errors, events and signed messages

## What is simulated

The token is `tUSDC`, our own test asset, not Circle's USDC. The product catalogue is a fixed list in the code. Checkout, the store and commissions will also be simulated.
