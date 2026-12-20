# DropBack

**You bought it, and then it got cheaper. DropBack sends you the difference in USDC, by itself.** The price drop must be proven to a smart contract on Stellar; no single person or server can simply report it.

- **Try it:** [drop-back.app](https://drop-back.app), on Stellar testnet. You need a fingerprint, a face or a screen lock; no extension, no seed phrase. The shop gives you the test money.
- **One real payout** from that site: [$1.60 for mugs that fell from $8.00 to $6.40](https://stellar.expert/explorer/testnet/tx/a9538d49b25f8f89e8dda73ca3cefb4f46615746eeadd35e049c11d033286beb).
- **Run it yourself:** one command, in [How to run](#how-to-run).

Everything is on testnet. No money here has any value.

## Who it is for

- **Shoppers** who buy online and do not want to watch a price for a month, keep proof and argue with a shop. They confirm with a passkey, read dollars, and do nothing after that.
- **Online shops** that want people to buy today instead of waiting for a sale. A shop signs a receipt, publishes a price and pays a small share of each sale into the pool.

## How to run

**The demo: one command.** It needs only Node.js 22.19+ and pnpm. No environment variables, Rust, keys, wallet or account.

```bash
git clone https://github.com/emejulucodes/drob-back.git && cd drob-back
```

```bash
pnpm install && pnpm demo
```

In two to four minutes, depending on the test network, it deploys its own copy of the four contracts, buys a $120.00 keyboard, protects it, drops the price to $95.00, has three watchers prove that twice, and pays exactly 25 tUSDC. Then it tries a forged $1.00 price and a second claim, and shows both fail on the ledger. Every step prints a link to its transaction. It ends like this, and the exit code is 0 only if every check passed:

```
PASS  second claim rejected (this transaction failed, as it must)
PASS  the pool holds 981 tUSDC, and nothing is reserved

DEMO PASSED in 146 seconds.
```

**The live site: nothing to install.** Open [drop-back.app](https://drop-back.app), buy something for up to $10.00, protect it, and lower its price yourself on the order page. The money arrives about three minutes later.

**The shop on your own computer.** It needs its own contracts, because only the holder of our keys can sign receipts for ours. These commands create testnet keys in `.env`, deploy, fund the shop's accounts and start it:

```bash
pnpm keys && pnpm deploy:testnet && pnpm till:testnet && pnpm dev -p 3200
```

Then open `http://localhost:3200`. You can buy and protect there, but `pnpm dev` starts no watchers and no keeper, so nothing pays out by itself. With the shop still running, `pnpm wallet:testnet` in a second terminal starts them, and goes from the payment to the payout in Chrome with a simulated passkey. `pnpm deploy:testnet` writes your contract addresses into `deploy/testnet.json`.

`pnpm keys` makes every secret that this needs. All other settings are optional and explained in [`.env.example`](.env.example).

## How it works

```mermaid
flowchart LR
  S[Shopper's wallet] -- 1. pays --> T[Store]
  T -- 2. signed receipt --> S
  S -- 3. protects --> P[policy]
  P -- sets the largest payout aside --> O[pool]
  W[Watchers] -- 4. two signatures on the price, twice --> A[attest]
  K[Keeper, or anybody] -- 5. claim --> C[claim]
  C -- checks --> P
  C -- checks --> A
  C -- tells it to pay --> O
  O -- 6. USDC --> S
```

| Contract | Job | 60-second demo | 24-hour version |
|---|---|---|---|
| `pool` | Holds the money and sets payouts aside | [`CCASNR…YVNA`](https://stellar.expert/explorer/testnet/contract/CCASNRY3QO446IRPEPARSJ6GJ6ICLMD2FWYR7Z62P4XTOBY4QI4NYVNA) | [`CA5XLV…FB75`](https://stellar.expert/explorer/testnet/contract/CA5XLVP6X4WYHRM7JONAO3HDTN3XQQ4AKPLDJ7HQ7LF6ZXKLXAKMFB75) |
| `policy` | Records each protected purchase, from a receipt that the store signed | [`CCCMTC…T7NG`](https://stellar.expert/explorer/testnet/contract/CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG) | [`CCENGG…BJ75`](https://stellar.expert/explorer/testnet/contract/CCENGGXRHRR6GLQDBVVQ4UWQTHRDYTD7Y46QSTN5CH7XCBZTNODIBJ75) |
| `attest` | Accepts a price only with proof | [`CCI5N4…NNPT`](https://stellar.expert/explorer/testnet/contract/CCI5N46SOMVXINE3KNI2XZHKB7VFRFKQSGXC7IUKYNN63G4QTC4RNNPT) | [`CC2ZK2…YWN7`](https://stellar.expert/explorer/testnet/contract/CC2ZK2SBUFZEVO53XRZ7FUJ7MJ3KNRJPPZP4PPZ3IUJ3CPUSSQ6QYWN7) |
| `claim` | Compares two proven prices with the price paid, and pays | [`CDIVD6…5WKK`](https://stellar.expert/explorer/testnet/contract/CDIVD67XYSKWDRHO3SIYBW67ATBLD4J6CSA3ISSTFJ4HI3UZL3PF5WKK) | [`CA3S3U…YHXX`](https://stellar.expert/explorer/testnet/contract/CA3S3UNZAX3VNIMZMHHRX6ABB2YVWMNPHUTES4R557PCN4FBVTWFYHXX) |

A payout needs all of this, checked by `claim`: the purchase is active and unpaid; two proven prices for that same listing, both after the purchase was protected and within 30 days; the second at least the minimum gap after the first; and both below the price paid. It pays the price paid minus the **higher** of the two, and at most 25% of the price paid.

**Two versions run side by side.** [drop-back.app](https://drop-back.app) waits 60 seconds between the two checks, so that you can watch it, and pays in tUSDC, our own test token. [24h.drop-back.app](https://24h.drop-back.app) waits the 24 hours that the product would use, and pays in Circle's testnet USDC. Every page says which one it is.

## What is proven, and what is still trusted

| Question | Answer |
|---|---|
| Could a shopper claim to have paid more? | No. The contract accepts only a receipt that the store signed |
| Could our server invent a price drop? | Not with one key. Two of three allowed watchers must sign the same price, and each reads it itself. But see the next row |
| What do the AI agents do? | On the live sites, each watcher sends an AI agent to the item's public page, as a shopper would go. It must find the same price there as the shop's price data gives. If not, the watcher signs nothing. The agent never sets the price and never sees the key, so a wrong or tricked answer can delay a payout, but not cause one: [`agent.ts`](services/watcher/src/agent.ts). The model is open (Qwen3.5 4B) and runs on our own server. It is a download of several gigabytes, so `pnpm demo` leaves it out, and its watchers read only the price data |
| Are those three keys independent today? | **No.** On the live site, two watchers run on the shop's own server, and one developer made all three keys. Whoever controls that server could sign a false price. The product needs three operators on separate servers |
| Could anybody stop a payout? | Anybody may call `claim`, not only our keeper, and the money can only go to the shopper. But if nobody takes the two readings while the price is low, there is nothing to claim |
| Could the pool promise more than it has? | No. Each payout is set aside beforehand, and new protections stop at 80% of the pool |

**zkTLS is built and tested, but the live sites do not use it.** `attest` can also accept a proof from Reclaim. zkTLS proves what the store's server returned; we trust Reclaim's attestor signature for that. Reclaim's own contract checks only that signature, and not which website it is about. So ours rebuilds the signed message itself, from text fixed at deployment. On a [trial contract](https://stellar.expert/explorer/testnet/contract/CCPJJWANZ5D6JUDESAOMHSNK4KGNKO27OF24EUUMSK5WIG2OFOBMUN4F), [our real proof was accepted](https://stellar.expert/explorer/testnet/tx/6ade2a82a3a2b3d7a4985c9aa4cc9872dc67cc57788550cb59b1ab4039b5ee5c), while [a genuine proof about another website](https://stellar.expert/explorer/testnet/tx/46013ffbc2885be5688aaeb2bd5054b5e23773b72044e0502df21062aca812d1), [a changed price](https://stellar.expert/explorer/testnet/tx/9ce72e9fbeb4f156396555e69c491d601d0e7b16851bcbd3245e30b3435001a5) and [the same proof again](https://stellar.expert/explorer/testnet/tx/b502ce67b251a2f34e1ce42230e0785ef4fb9b5f94011bc699073851f0e360db) failed. That contract accepts proofs up to 30 days old, because these were saved earlier; the real limit is 15 minutes. `pnpm zktls:testnet` repeats it. **Not shown yet:** a whole purchase paid out with fresh zkTLS proofs. Our two attempts failed before that, for reasons in the [build log](BUILD_LOG.md).

## What is simulated

- **The shop.** Halfwatt, its products and their brands are invented, and nothing is delivered. You also run your own copy of it, so that you can lower a price and see what happens.
- **The money.** Payments, commissions and payouts are real transactions, but on testnet. The shop gives new wallets a little test money.
- **The commission.** The shop really sends 5% of every payment to the pool. That a shop would agree to 5% is our assumption. We put in the rest of the pool ourselves.
- **The wait**, on the demo site only: 60 seconds instead of 24 hours.

## Who would pay for it

The shop, because a shopper who is covered has less reason to wait for a sale. This is an illustration, not a forecast: a 5% commission on a $120.00 purchase is $6.00. If the average payout were $25.00, the pool would break even when about 24% of purchases are paid out. We have no shop as a partner and no figures from real customers.

## Evidence

| Criterion | Where to look |
|---|---|
| Working product | The [live site](https://drop-back.app) and its [status page](https://drop-back.app/status); `pnpm demo`; the transactions below |
| Innovation | A price drop proven to a contract, and paid without a claim form. `attest` binds a zkTLS proof to one website, listing, price and time: [`zktls.rs`](contracts/attest/src/zktls.rs) |
| Market fit | Any shop could add it: its server signs a receipt and publishes a price. Shoppers confirm with a passkey and read dollars; addresses and transactions are behind "See the proof" |
| Code quality | 84 contract tests and 227 TypeScript tests, also run in [CI](https://github.com/emejulucodes/drob-back/actions); [our security review](docs/security-review.md), with the attacks tried; [every step and mistake](BUILD_LOG.md) |

One purchase on the live site, paid with the project owner's own passkey. The shop's keeper did everything after the price drop:

| Step | 20 December 2026, UTC |
|---|---|
| [Paid $8.00](https://stellar.expert/explorer/testnet/tx/3201850297939f0df85068d949a44b7fb2e3fd1deb43a1740de9aef071fdaa33) | 02:36:41 |
| [Protected](https://stellar.expert/explorer/testnet/tx/dde8065b5762b55c8345b54f1c3cc907c47f939e3fc47545c4dab4a2aa139673) | 02:37:01 |
| [First check, $6.40](https://stellar.expert/explorer/testnet/tx/7f4abaf46ea666fe0e4921afd94c5d2238a8069bc096d15dd124e3eadf56ca05) | 02:37:46 |
| [Second check, $6.40](https://stellar.expert/explorer/testnet/tx/edb3268367d24683367c429afcb6bcd12e08b2ef9211e4bb12617568812a8955) | 02:38:56 |
| [**1.60 tUSDC to the shopper**](https://stellar.expert/explorer/testnet/tx/a9538d49b25f8f89e8dda73ca3cefb4f46615746eeadd35e049c11d033286beb) | 02:39:01 |

The same journey later that day, with the AI agents reading the page before the watchers signed. Here the passkey was simulated: [paid $8.00](https://stellar.expert/explorer/testnet/tx/81741be9d8d905f1df7fd08d738c906789389f719c57b2d05b5cbe67a9bc334c), [protected](https://stellar.expert/explorer/testnet/tx/59f11499cf972484096d030950ae8b2d15f6a233f117a84653abb7f12833f4b8), [first check](https://stellar.expert/explorer/testnet/tx/0a6dfe0fbfba6b231d060b288988f7bbe858abc4d18c040e87009e6f03ed3b76), [second check](https://stellar.expert/explorer/testnet/tx/67aa29434db6b16f506f58b8ec8961cf262d93091c28d9bde98ddfd611cad946), [1.60 tUSDC paid](https://stellar.expert/explorer/testnet/tx/557d6ca9b0b5482f13c4114f0c8a3fc455b2c71afc32465bee063288da383c7c).

The $120.00 to $95.00 run by a script, with two keepers, of which one was killed and restarted halfway: [protected](https://stellar.expert/explorer/testnet/tx/f14fdd2fd99638cd2e83b5ceeccb87079c492bee8256f660d27e3f947614d21f), [first check](https://stellar.expert/explorer/testnet/tx/07a2b3d2b39e0891323f9e002797e0eb767dad5cd812292b93206885fa7010a3), [second check](https://stellar.expert/explorer/testnet/tx/292882735a75ea5574f3b31051c76a1f0b95123c8b6d799719111dc674d1869b), [25 tUSDC paid](https://stellar.expert/explorer/testnet/tx/464d6c5b73fcfe5aba23185d56032469b4e421d69d167e44311ad94346f3a279). And [a forged price](https://stellar.expert/explorer/testnet/tx/c30f5c75784a2c9570b9cc7d74b03c34759c962d120a5995f1ba8954ca865d92), with genuine signatures that were made for another price: refused.

All addresses, settings and transactions: [demo](deploy/testnet.json), [24-hour version](deploy/testnet-24h.json). How to check that the code on the network is the code in this repository: [deploy/README.md](deploy/README.md).

## Known limits

- The AI model runs on one server without a graphics card, so a check takes longer than a plain program would. If it stops, payouts wait, and the status page says so. All watchers share it, and the keeper looks at one item at a time, so many shoppers at once would wait for each other.
- The page and the price data come from the same shop. The agents catch a shop that shows one price and reports another, not a shop that lies in both.
- A dishonest store controls its own prices and receipts. Proof shows what the store published, not that it was fair.
- A returned item is not noticed: its protection still pays.
- Each purchase is paid once, for the first drop that is proven twice. A larger drop later pays nothing more.
- If the price goes up again before the second check, there is no payout.
- Own Stellar wallets (Varial) were tested with a simulated extension, not yet with the real one.
- The database is backed up by hand, on the same server.

The [security review](docs/security-review.md) lists the remaining risks. It is our own, not an independent audit.

**Next:** three independent watcher operators, zkTLS on the live site, and a first real shop.

## Develop

Needs Node.js 22.19+, pnpm, rustup and Stellar CLI 30.1.0. `rust-toolchain.toml` selects the Rust version.

| Task | Command |
|---|---|
| Run the site | See [How to run](#how-to-run) |
| Check TypeScript | `pnpm lint && pnpm typecheck && pnpm test && pnpm build` |
| Check contracts | `cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace` |
| Build contracts | `stellar contract build --locked --out-dir target/contracts` |
| Your own deployment | `pnpm deploy:testnet`, `pnpm till:testnet`, then `pnpm e2e:testnet` for the full flow and `pnpm reading:testnet` for a forged price |
| Try a wallet in Chrome | `pnpm wallet:testnet` (simulated passkey), `pnpm own-wallet:testnet` (simulated extension) |

After changing a contract, copy its WASM to `deploy/wasm/` and run `pnpm bindings`.

## Documents

[Specification](AGENTS.md) · [contract interfaces](docs/interfaces.md) · [security review](docs/security-review.md) · [design](DESIGN.md) · [run a watcher](docs/watcher-guide.md) · [the live server](deploy/live/README.md) · [build log](BUILD_LOG.md) · [plan](BUILD_PLAN_AND_PROMPTS.md) · [photographs and fonts](CREDITS.md)

The code is under the [MIT licence](LICENSE). The photographs are not: see [CREDITS.md](CREDITS.md).
