# DropBack

[![CI](https://github.com/emejulucodes/drop-back/actions/workflows/ci.yml/badge.svg)](https://github.com/emejulucodes/drop-back/actions/workflows/ci.yml)

You bought it, and then it got cheaper. DropBack sends you the difference in USDC, by itself.

![The page after a payout: the price of the mugs fell from $8.00 to $6.40, and $1.60 was sent to the shopper](docs/design/6-payout-desktop.jpg)

Ada saves $120 for a keyboard. Four days after she buys it, the same shop sells it for $95. Getting $25 back usually means noticing in time, finding a form, keeping the proof and arguing with the shop that already has the money.

With DropBack she presses one button after paying. If the price falls within 30 days, a smart contract on Stellar pays her the difference. Nobody has to approve it, and nobody can just claim that a price fell: it has to be proven.

**Try it at [drop-back.app](https://drop-back.app/dropback)**, or [watch the film](https://drive.google.com/file/d/1SQIhnIatfyURnYRhF5-PJBpNDgq8UHFB/view) (2 minutes 40). It runs on Stellar testnet, so no money there has any value.

## How it works

1. **Buy.** You pay the shop from a wallet that opens with your fingerprint or face. No extension, no seed phrase.
2. **Protect.** The shop signs a receipt for the price you paid, and the contract sets your largest possible payout aside for 30 days.
3. **Watch.** When the price falls, three watchers on three servers read it, and ours also has an AI agent read the shop's page. Two of three must sign the same price.
4. **Check again.** A day later they look a second time, in case the price was a mistake.
5. **Get paid.** If both prices are lower, the contract sends you the difference.

You get the price you paid minus the higher of the two new prices, up to 25% of what you paid. Each purchase is paid once.

```mermaid
flowchart LR
  S[Shopper] -- 1. pays --> T[Shop]
  T -- signed receipt --> S
  S -- 2. protects --> P[policy]
  P -- sets money aside --> O[pool]
  W[Watchers] -- 3 and 4. two signed prices --> A[attest]
  K[Anybody] -- 5. asks for the payout --> C[claim]
  C -- checks --> P
  C -- checks --> A
  C -- releases the money --> O
  O -- USDC --> S
```

The price is the part that has to be trusted, so `attest` accepts it in one of two ways, chosen when the contract is deployed:

- **Watchers.** Two of three independent keys must sign the same price. On the live sites the three keys are held by three members of our team, on three servers with three different hosts: ours, Oracle Cloud and Microsoft Azure ([how to run one](docs/watcher-guide.md)). Our watcher is also an AI agent that opens the item's public page and says what it costs, without being told what to expect. It signs only if that equals the shop's price feed, so the agent can hold a signature back but never set a price. The other two read the price feed only; their servers have 1 GB of memory. On testnet the contract [accepted a reading signed by the two teammates alone](https://stellar.expert/explorer/testnet/tx/b3a1a662b7181c55746c2770801b4585e30091466504879e1046428ea18ed1da).
- **zkTLS, with Reclaim.** Reclaim's server takes part in the HTTPS connection to the shop's price feed and signs what the server returned. The contract rebuilds that signed message itself, from the shop's address, the item and the price, and checks Reclaim's signature, so a proof about another page, item, price or moment fails. It proves what the shop's server returned; we trust Reclaim's signature for that. On testnet the contract [accepted a fresh proof of a live price](https://stellar.expert/explorer/testnet/tx/2bcf3a2f5be76ebbce512a3af8e17aa098981a56fb5d0ca14ee5616bd7925657) and refused [a changed price](https://stellar.expert/explorer/testnet/tx/9ce72e9fbeb4f156396555e69c491d601d0e7b16851bcbd3245e30b3435001a5), [a reused proof](https://stellar.expert/explorer/testnet/tx/b502ce67b251a2f34e1ce42230e0785ef4fb9b5f94011bc699073851f0e360db) and [a genuine proof about another website](https://stellar.expert/explorer/testnet/tx/46013ffbc2885be5688aaeb2bd5054b5e23773b72044e0502df21062aca812d1).

A deployment is only as strong as the weakest way it accepts, so each one turns on a single way. The live sites use the watchers, because every Reclaim proof uses up a free allowance.

The shop funds the pool with a small share of each sale. In return, its customers have less reason to wait for a discount. With a 5% share, a $120.00 sale brings in $6.00, so if the average payout were $25.00, the pool would break even with about 24% of purchases paid out.

It is built on Stellar because contracts there can hold and send USDC directly, a passkey can own a wallet, and a payout costs less than a cent. That makes it worth paying back $1.60.

## How to run

You need [Node.js](https://nodejs.org) 22.19 or later and [pnpm](https://pnpm.io/installation). No Rust, wallet, keys or environment variables.

```bash
git clone https://github.com/emejulucodes/drop-back.git && cd drop-back
```

```bash
pnpm install && pnpm demo
```

In two to four minutes, this puts a fresh copy of the contracts on testnet and goes through the whole story: buy the keyboard for $120.00, protect it, lower the price to $95.00, prove that twice, and pay out exactly 25 tUSDC. On the way it tries a forged price and a second payout, and the network refuses both. Every step prints a link to its transaction.

### The shop on your computer

This creates testnet keys in `.env`, deploys your own contracts, fills the shop's accounts and starts it at `http://localhost:3200`:

```bash
pnpm keys && pnpm deploy:testnet && pnpm till:testnet && pnpm dev -p 3200
```

It starts no watchers, so nothing pays out yet. With the shop still running, this starts them in a second terminal, and goes through several purchases up to the payouts, in Chrome with a simulated passkey:

```bash
pnpm wallet:testnet
```

All other settings are optional and explained in [`.env.example`](.env.example).

## On testnet

| Contract | Its job | 60-second demo | 24-hour version |
|---|---|---|---|
| `pool` | Holds the money | [`CCASNR…YVNA`](https://stellar.expert/explorer/testnet/contract/CCASNRY3QO446IRPEPARSJ6GJ6ICLMD2FWYR7Z62P4XTOBY4QI4NYVNA) | [`CA5XLV…FB75`](https://stellar.expert/explorer/testnet/contract/CA5XLVP6X4WYHRM7JONAO3HDTN3XQQ4AKPLDJ7HQ7LF6ZXKLXAKMFB75) |
| `policy` | Records each protected purchase | [`CCCMTC…T7NG`](https://stellar.expert/explorer/testnet/contract/CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG) | [`CCENGG…BJ75`](https://stellar.expert/explorer/testnet/contract/CCENGGXRHRR6GLQDBVVQ4UWQTHRDYTD7Y46QSTN5CH7XCBZTNODIBJ75) |
| `attest` | Accepts a price only with proof | [`CCI5N4…NNPT`](https://stellar.expert/explorer/testnet/contract/CCI5N46SOMVXINE3KNI2XZHKB7VFRFKQSGXC7IUKYNN63G4QTC4RNNPT) | [`CC2ZK2…YWN7`](https://stellar.expert/explorer/testnet/contract/CC2ZK2SBUFZEVO53XRZ7FUJ7MJ3KNRJPPZP4PPZ3IUJ3CPUSSQ6QYWN7) |
| `claim` | Compares the prices and pays | [`CDIVD6…5WKK`](https://stellar.expert/explorer/testnet/contract/CDIVD67XYSKWDRHO3SIYBW67ATBLD4J6CSA3ISSTFJ4HI3UZL3PF5WKK) | [`CA3S3U…YHXX`](https://stellar.expert/explorer/testnet/contract/CA3S3UNZAX3VNIMZMHHRX6ABB2YVWMNPHUTES4R557PCN4FBVTWFYHXX) |

[drop-back.app](https://drop-back.app) uses the 60-second version, so that you can see a payout in about three minutes, and pays in tUSDC, our own test token. [24h.drop-back.app](https://24h.drop-back.app) waits the real 24 hours and uses Circle's testnet USDC. All addresses and settings are in [`deploy/`](deploy/README.md), with the steps to check that the network runs this code.

Both sites report on themselves at [`/status`](https://drop-back.app/status). A small program, `monitor`, reads that page every minute and writes to the owner on Telegram when a part stops working or the pool runs low, and again when it works. It holds no key to any account.

The payout in the picture, from start to end: [paid $8.00](https://stellar.expert/explorer/testnet/tx/81741be9d8d905f1df7fd08d738c906789389f719c57b2d05b5cbe67a9bc334c), [protected](https://stellar.expert/explorer/testnet/tx/59f11499cf972484096d030950ae8b2d15f6a233f117a84653abb7f12833f4b8), [first check](https://stellar.expert/explorer/testnet/tx/0a6dfe0fbfba6b231d060b288988f7bbe858abc4d18c040e87009e6f03ed3b76), [second check](https://stellar.expert/explorer/testnet/tx/67aa29434db6b16f506f58b8ec8961cf262d93091c28d9bde98ddfd611cad946), [$1.60 back](https://stellar.expert/explorer/testnet/tx/557d6ca9b0b5482f13c4114f0c8a3fc455b2c71afc32465bee063288da383c7c). Its passkey was simulated; [this payout](https://stellar.expert/explorer/testnet/tx/a9538d49b25f8f89e8dda73ca3cefb4f46615746eeadd35e049c11d033286beb) went to a real one, before the AI agents were added. And here is [a forged price](https://stellar.expert/explorer/testnet/tx/c30f5c75784a2c9570b9cc7d74b03c34759c962d120a5995f1ba8954ca865d92) that the network refused.

## Status

The contracts, payments, wallets, price checks and payouts work on testnet. These parts are not real yet, or not finished:

- **The shop is invented.** Halfwatt, its products and its brands do not exist, and nothing is delivered. You run your own copy, so that you can lower a price yourself.
- **The watchers are run by our own team.** Since 22 December 2026 each of the three keys is held by a different team member on a different server, so nobody can sign a false price alone. But all three are us. A real launch needs operators outside the team, and only our watcher has the AI agent.
- **No shop has joined.** The site really sends 5% of every sale to the pool, but that a shop would agree to it is our assumption. We filled the rest of the pool ourselves.
- **zkTLS is not used on the live sites.** It works on testnet: a whole purchase was paid through two Reclaim proofs, [protected](https://stellar.expert/explorer/testnet/tx/2e9d91be90581682cc621c39fceb35a1bf93bba8262fdf5a7dc3d7b5f2d5be32), [first proof](https://stellar.expert/explorer/testnet/tx/8636632ab62658e437994192226ae82115936901db37c36fd6f107952b325f79), [second proof](https://stellar.expert/explorer/testnet/tx/d8e803c4b1b20c3294fad40d082353a87ec752369a80cc121ef2218970dc24a0), [$1.20 back](https://stellar.expert/explorer/testnet/tx/c109f44dfc82f5c46ecf64e6ab8e8df99320ca6d3da120baa69af2aaa3442a0a). Each proof uses up part of a free allowance, so the live sites keep the watchers.
- **Own Stellar wallets** (Varial) were tested with a simulated extension only.
- **The AI checks one item at a time**, on one server without a graphics card, so many shoppers at once would wait for each other. `pnpm demo` leaves the AI out, because the model is a download of several gigabytes.
- Returned items are not noticed, a price that rises again before the second check pays nothing, and the database is backed up by hand.

Next: watchers run outside our team, zkTLS on a live site, and a first real shop.

## Security

- A shopper cannot claim to have paid more: the contract accepts only a receipt that the shop signed.
- One watcher cannot invent a price drop: two of three must sign the same price.
- The AI cannot cause a wrong payout. It never sets a price and never sees a key. If it does not find the same price on the page as in the shop's price data, the watcher signs nothing.
- Anybody may ask for a payout, but the money can only go to the shopper.
- The pool cannot promise more than it has: each payout is set aside first.
- A dishonest shop still controls its own prices and receipts. The proof shows what it published, not that it was fair.

The [security review](docs/security-review.md) covers the attacks that we tried and the remaining risks. It is our own, not an independent audit.

## Development

| Folder | What is in it |
|---|---|
| `contracts/` | The four Soroban contracts in Rust, with their tests |
| `apps/web/` | The shop, the DropBack pages and their APIs, in Next.js |
| `services/` | `watcher` reads and signs prices, `keeper` asks for payouts, `prover` makes zkTLS proofs, `monitor` sends alerts |
| `packages/` | Shared code and the generated contract clients |
| `scripts/` | The demo, deployment and end-to-end tests |
| `deploy/` | Addresses, built contracts and how the live server runs |

Work on the contracts also needs rustup and Stellar CLI 30.1.0.

| Task | Command |
|---|---|
| Check TypeScript | `pnpm lint && pnpm typecheck && pnpm test && pnpm build` |
| Check contracts | `cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace` |
| Build contracts | `stellar contract build --locked --out-dir target/contracts`, then copy the WASM to `deploy/wasm/` and run `pnpm bindings` |
| Test the whole flow on testnet | `pnpm e2e:testnet`, after `pnpm keys`, `pnpm deploy:testnet` and `pnpm till:testnet` |

Read more: [specification](AGENTS.md), [contract interfaces](docs/interfaces.md), [design](DESIGN.md), [running a watcher](docs/watcher-guide.md), [the live server](deploy/live/README.md), [build log](BUILD_LOG.md).

## Credits

The code is under the [MIT licence](LICENSE). The photographs are not: see [CREDITS.md](CREDITS.md).
