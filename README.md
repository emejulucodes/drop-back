# DropBack

DropBack pays shoppers the difference in USDC when a price falls after they buy. The price drop must be proven to a smart contract on Stellar testnet.

**Status: in development. All four contracts are on testnet and the full flow has paid out there from a script. The watchers work on one computer. The store's pages, the keeper and the wallet are not built yet.** See [BUILD_LOG.md](BUILD_LOG.md) for evidence.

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

One complete run, $120.00 to $95.00:

| Step | Result |
|---|---|
| [Purchase protected](https://stellar.expert/explorer/testnet/tx/131747fd4274e40957ff07f760e220193dba5df8c53d7e989a57f683cada0ba6) | $30.00 reserved |
| [First price reading](https://stellar.expert/explorer/testnet/tx/e8b3defb592b1e73a8c9cfbcec50064ee965bd49b93901ad0355dfb30e8034af) | $95.00 |
| [Second price reading](https://stellar.expert/explorer/testnet/tx/c08044f2698a52bb9f9094bdc5eea7f18cf051f4456f5c212f5a90d49d2590aa), over 60 seconds later | $95.00 |
| [Claim](https://stellar.expert/explorer/testnet/tx/c8d51323e3935b2558c125c5f6af07084b537e1617a969ca662163c95c1d62b8) | **25 tUSDC paid to the shopper** |

Three watchers read the store's price and signed it:

| Step | Result |
|---|---|
| [The $120.00 they read](https://stellar.expert/explorer/testnet/tx/a10d3bab3615396ece13b8199fa87173c86f25251984318360cdd51e441db4c4) | Accepted |
| [The same signatures with the price changed to $1.00](https://stellar.expert/explorer/testnet/tx/8de568c428263bf41a31c286adc351fbadf11b039e71df755d0ea18d68b8ee4d) | Failed, as it must |

The demo gap between readings is 60 seconds; the product rule is 24 hours. All hashes are in [deploy/testnet.json](deploy/testnet.json).

To make your own deployment: `pnpm keys`, `pnpm deploy:testnet`, `pnpm e2e:testnet` (the full flow), `pnpm reading:testnet` (three watchers and a forged reading). After changing a contract, copy its WASM to `deploy/wasm/` and run `pnpm bindings`.

## Documents

- [AGENTS.md](AGENTS.md): specification
- [BUILD_PLAN_AND_PROMPTS.md](BUILD_PLAN_AND_PROMPTS.md): daily plan
- [docs/interfaces.md](docs/interfaces.md): contract functions, errors, events and signed messages

## What is simulated

In the $120.00 to $95.00 run, a script made up and signed the $95.00 price. The $120.00 reading was read from the local store by real watcher processes, but one developer holds all three watcher keys. The token is `tUSDC`, our own test asset, not Circle's USDC. The product catalogue is a fixed list in the code. Checkout, the store and commissions will also be simulated.
