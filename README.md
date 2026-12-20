# DropBack

DropBack pays shoppers the difference in USDC when a price falls after they buy. The price drop must be proven to a smart contract on Stellar testnet.

**Status: in development. All four contracts are on testnet and the keeper has paid out there by itself after a price drop. The store and dashboard are live at [drop-back.app](https://drop-back.app), and purchases can be protected there with a passkey wallet. The live site pays out by itself after a price drop. For now, its two watchers run on the same server as the store, so they are not independent.** See [BUILD_LOG.md](BUILD_LOG.md) for evidence.

## See it work

Needs only Node.js 22.19+ and pnpm. No Rust, keys, wallet or account.

```bash
pnpm install && pnpm demo
```

In two to three minutes, on Stellar testnet, it:

1. creates temporary accounts and deploys its own copy of the four contracts;
2. buys a $120.00 item in a local demo store, pays with an on-chain transfer, of which the shop sends 5% to the pool, and protects the purchase;
3. drops the price to $95.00, and has three watchers read and sign it twice;
4. claims, and checks that the shopper received exactly 25 tUSDC;
5. tries a forged $1.00 reading and a second claim, and shows both fail on the ledger.

Every step prints a link to its transaction. The exit code is 0 only if every check passed. Nothing is delivered, the token is our own test asset, and all three watchers run on your computer.

## Develop

Needs Node.js 22.19+, pnpm, rustup and Stellar CLI 30.1.0. `rust-toolchain.toml` selects the Rust version.

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Run the site | `pnpm keys` and `pnpm till:testnet` once, then `pnpm dev` |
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
| [Purchase protected](https://stellar.expert/explorer/testnet/tx/f14fdd2fd99638cd2e83b5ceeccb87079c492bee8256f660d27e3f947614d21f) | $30.00 reserved |
| [First price reading](https://stellar.expert/explorer/testnet/tx/07a2b3d2b39e0891323f9e002797e0eb767dad5cd812292b93206885fa7010a3) | $95.00 |
| [Second price reading](https://stellar.expert/explorer/testnet/tx/292882735a75ea5574f3b31051c76a1f0b95123c8b6d799719111dc674d1869b), at least 60 seconds later | $95.00 |
| [Claim](https://stellar.expert/explorer/testnet/tx/464d6c5b73fcfe5aba23185d56032469b4e421d69d167e44311ad94346f3a279) | **25 tUSDC paid to the shopper** |

Three watchers read the store's price and signed it:

| Step | Result |
|---|---|
| [The $120.00 they read](https://stellar.expert/explorer/testnet/tx/2a9048975b49d5f5b365b79e16cbf7ef51d86cbf49e114d1e09c6961cf61a760) | Accepted |
| [The same signatures with the price changed to $1.00](https://stellar.expert/explorer/testnet/tx/c30f5c75784a2c9570b9cc7d74b03c34759c962d120a5995f1ba8954ca865d92) | Failed, as it must |

### zkTLS readings: built and tested, not used by the live site yet

`attest` can also accept a proof from Reclaim about what the store's server returned. zkTLS proves what the store's server returned; we trust Reclaim's attestor signature for that. Reclaim's own contract checks only that signature, not the website, so ours rebuilds the signed message itself.

| Sent to a [trial contract](https://stellar.expert/explorer/testnet/contract/CCPJJWANZ5D6JUDESAOMHSNK4KGNKO27OF24EUUMSK5WIG2OFOBMUN4F) | Result |
|---|---|
| [Our real proof of the store's $120.00 price](https://stellar.expert/explorer/testnet/tx/6ade2a82a3a2b3d7a4985c9aa4cc9872dc67cc57788550cb59b1ab4039b5ee5c) | Accepted |
| [A genuine Reclaim proof about another website (Steam)](https://stellar.expert/explorer/testnet/tx/46013ffbc2885be5688aaeb2bd5054b5e23773b72044e0502df21062aca812d1) | Failed, as it must |
| [Our proof with the price changed to $95.00](https://stellar.expert/explorer/testnet/tx/9ce72e9fbeb4f156396555e69c491d601d0e7b16851bcbd3245e30b3435001a5) | Failed, as it must |
| [The first proof again](https://stellar.expert/explorer/testnet/tx/b502ce67b251a2f34e1ce42230e0785ef4fb9b5f94011bc699073851f0e360db) | Failed, as it must |

The trial contract accepts proofs up to 30 days old, because these were saved earlier; the real limit is 15 minutes. Run `pnpm zktls:testnet` to repeat it without a Reclaim account.

The demo gap between readings is 60 seconds; the product rule is 24 hours. All hashes are in [deploy/testnet.json](deploy/testnet.json). A second deployment has the real 24-hour gap and uses Circle's testnet USDC: [deploy/testnet-24h.json](deploy/testnet-24h.json). Its website is not online yet.

To make your own deployment: `pnpm keys`, `pnpm deploy:testnet`, `pnpm till:testnet`, `pnpm e2e:testnet` (the full flow), `pnpm reading:testnet` (three watchers and a forged reading). After changing a contract, copy its WASM to `deploy/wasm/` and run `pnpm bindings`.

## Documents

- [AGENTS.md](AGENTS.md): specification
- [BUILD_PLAN_AND_PROMPTS.md](BUILD_PLAN_AND_PROMPTS.md): daily plan
- [deploy/live/README.md](deploy/live/README.md): how the live site is hosted
- [docs/security-review.md](docs/security-review.md): attacks tried, remaining risks and the required tests
- [docs/interfaces.md](docs/interfaces.md): contract functions, errors, events and signed messages

## What is simulated

Shoppers can also use their own Stellar wallet (Varial). We tested that in Chrome with a simulated extension, not yet with the real one: `pnpm own-wallet:testnet`.

In the $120.00 to $95.00 run, a script acted as the shopper: it bought from the local demo store, protected the purchase with an ordinary account and pressed the store's "Drop price" button. Every program ran on one computer, and one developer holds all three watcher keys. The token is `tUSDC`, our own test asset, not Circle's USDC. The store's products do not exist and nothing is delivered. Payments are real transfers on testnet, with test money that the store gives to new wallets. The shop's 5% commission to the pool is a real testnet transfer too, but the rate is our own assumption.
