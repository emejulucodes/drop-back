# DropBack

[![CI](https://github.com/emejulucodes/drop-back/actions/workflows/ci.yml/badge.svg)](https://github.com/emejulucodes/drop-back/actions/workflows/ci.yml)

Price protection that pays by itself. When the price of something you bought falls within 30 days, DropBack sends you the difference in USDC. A smart contract on Stellar pays only after the lower price has been proven.

![The page after a payout: the price of the mugs fell from $8.00 to $6.40, and $1.60 was sent to the shopper](docs/design/6-payout-desktop.jpg)

## The problem

Prices change all the time, often days after a purchase. Some shops offer to refund the difference, but the shopper has to notice the drop in time, find the form, keep the proof and make the case to the shop that already holds the money. Most never do.

DropBack takes the shopper out of that loop. One tap after paying protects the purchase. From then on, the price is watched, the drop is proven, and the payout arrives without anyone approving it.

**Live:** [drop-back.app](https://drop-back.app/dropback) · **Film:** [2 minutes 40](https://drive.google.com/file/d/1SQIhnIatfyURnYRhF5-PJBpNDgq8UHFB/view) · Everything runs on Stellar testnet, where money has no value.

## Who it is for

- **Online shoppers** who would rather not time their purchases or chase refunds. A shopper buying a $120 keyboard, a phone or a school laptop can buy now, and still get the difference if the price falls within 30 days.
- **Online shops** that lose sales while customers wait for the next discount. A shop offers DropBack at checkout and funds the pool with a small share of each sale, without handling refund requests itself.

## How it works

1. **Buy.** The shopper pays from a wallet unlocked by fingerprint or face. No extension, no seed phrase.
2. **Protect.** The shop signs a receipt for the price paid. The `policy` contract checks it and sets the largest possible payout aside in the pool for 30 days.
3. **Watch.** When the price falls, watchers read it and sign what they saw. Two of three must sign the same price.
4. **Check again.** A second reading follows after a fixed gap (24 hours in the product), so a price shown by mistake for a moment pays nothing.
5. **Get paid.** If both readings are below the price paid, the `claim` contract sends the difference straight to the shopper.

The payout is the price paid minus the higher of the two readings, up to 25% of the price paid. Each purchase pays once.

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

## Proving the price

The price is the one thing that has to be trusted, so the `attest` contract accepts it in one of two ways, chosen when it is deployed. Each deployment turns on exactly one, because a deployment is only as strong as the weakest way it accepts.

- **Watchers.** Two of three keys must sign the same listing, price and time. The live sites use three watchers on three servers with three different hosts, each key held by a different member of the team ([how to run one](docs/watcher-guide.md)). A watcher fetches the price itself and never signs a price that someone else gives it. One of them is also an AI agent: an open model (Qwen3.5 4B) opens the item's public page and says what it costs, without being told what to expect, and the watcher signs only if that matches the shop's price feed. The agent can hold a signature back but can never set a price. On testnet, `attest` [accepted a reading signed by the two remote watchers alone](https://stellar.expert/explorer/testnet/tx/b3a1a662b7181c55746c2770801b4585e30091466504879e1046428ea18ed1da), so no single server can produce a payout.
- **zkTLS, with Reclaim.** Reclaim's attestor takes part in the HTTPS connection to the shop's price feed and signs what the server returned. The contract rebuilds the signed message itself from values it controls (the shop's address, the item and the price) and checks the signature, so a proof about another page, item, price or moment fails. zkTLS proves what the shop's server returned; Reclaim's attestor signature is trusted for that. On testnet the contract [accepted a fresh proof of a live price](https://stellar.expert/explorer/testnet/tx/2bcf3a2f5be76ebbce512a3af8e17aa098981a56fb5d0ca14ee5616bd7925657) and refused [a changed price](https://stellar.expert/explorer/testnet/tx/9ce72e9fbeb4f156396555e69c491d601d0e7b16851bcbd3245e30b3435001a5), [a reused proof](https://stellar.expert/explorer/testnet/tx/b502ce67b251a2f34e1ce42230e0785ef4fb9b5f94011bc699073851f0e360db) and [a genuine proof about another website](https://stellar.expert/explorer/testnet/tx/46013ffbc2885be5688aaeb2bd5054b5e23773b72044e0502df21062aca812d1). A whole purchase has also been paid this way: [protected](https://stellar.expert/explorer/testnet/tx/2e9d91be90581682cc621c39fceb35a1bf93bba8262fdf5a7dc3d7b5f2d5be32), [first proof](https://stellar.expert/explorer/testnet/tx/8636632ab62658e437994192226ae82115936901db37c36fd6f107952b325f79), [second proof](https://stellar.expert/explorer/testnet/tx/d8e803c4b1b20c3294fad40d082353a87ec752369a80cc121ef2218970dc24a0), [$1.20 back](https://stellar.expert/explorer/testnet/tx/c109f44dfc82f5c46ecf64e6ab8e8df99320ca6d3da120baa69af2aaa3442a0a).

The live sites use watchers, because every Reclaim proof draws on a limited free allowance.

## The business model

The shop funds the pool with a share of each sale; the live site sends 5% of every payment to the pool automatically. In return, its customers have less reason to hold off buying until the next discount. At 5%, a $120.00 sale adds $6.00 to the pool, so with an average payout of $25.00 the pool breaks even when about 24% of purchases are paid out. The pool can never promise more than it holds: each protection reserves its maximum payout up front, and new protections stop at 80% of the balance.

## Why Stellar

Contracts on Stellar hold and send USDC directly, a passkey can own a wallet, and a payout costs less than a cent in fees. That makes it worthwhile to pay back $1.60.

## How to run

All that is needed is [Node.js](https://nodejs.org) 22.19 or later and [pnpm](https://pnpm.io/installation). No Rust, wallet, keys or environment variables.

```bash
git clone https://github.com/emejulucodes/drop-back.git && cd drop-back
```

```bash
pnpm install && pnpm demo
```

In two to four minutes this deploys a fresh copy of the contracts to testnet and runs the whole story: buy a keyboard for $120.00, protect it, lower the price to $95.00, prove the lower price twice and pay out exactly 25 tUSDC. It then tries a forged price and a second payout, and shows the network refusing both. Every step prints a link to its transaction, and the command ends with a pass or fail summary.

### The shop on your own computer

This creates testnet keys in `.env`, deploys development contracts to `deploy/dev.json`, fills the shop's accounts and starts the shop at `http://localhost:3200`:

```bash
pnpm keys && pnpm deploy:dev && pnpm till:testnet && pnpm dev -p 3200
```

No watchers are running yet, so nothing pays out. With the shop still running, this starts three local watchers and a keeper in a second terminal, and goes through several purchases up to their payouts in Chrome, with a simulated passkey:

```bash
pnpm wallet:testnet
```

Every other setting is optional and explained in [`.env.example`](.env.example).

## On testnet

There are two live versions. [drop-back.app](https://drop-back.app) waits 60 seconds between the two readings, so a payout can be seen in about three minutes, and pays in tUSDC, a test token issued for the demo. [24h.drop-back.app](https://24h.drop-back.app) uses the product rule of 24 hours and Circle's testnet USDC.

| Contract | Its job | 60-second version | 24-hour version |
|---|---|---|---|
| `pool` | Holds the money | [`CBIKYW…ZPMS`](https://stellar.expert/explorer/testnet/contract/CBIKYW5FECXGK7DL2F6JFUHLICWI44FQVGVMGC5CPI4HHSLPMRPPZPMS) | [`CDG2A3…6ZHX`](https://stellar.expert/explorer/testnet/contract/CDG2A3OPXUIVFWM42NXI7DOSTFH355BWNXRLG7WO54B2L73YZWTO6ZHX) |
| `policy` | Records each protected purchase | [`CAV422…DKYS`](https://stellar.expert/explorer/testnet/contract/CAV422GK3NIAYDZGFPIBVCJR76OOE5W3G6SIXWW5U7S7MBNTHBTSDKYS) | [`CBVL6N…TM7V`](https://stellar.expert/explorer/testnet/contract/CBVL6N2USBOSBPPFZ7RTTC2RWM5X26PRXJCOD3PS6SAUWJPMGWWLTM7V) |
| `attest` | Accepts a price only with proof | [`CBNN5T…53Q7`](https://stellar.expert/explorer/testnet/contract/CBNN5TGEDJWIRTMNJDJGEFIFH7OMGCYUUBSA5I7ZBOKSVRRLWH7I53Q7) | [`CBDP33…IDCV`](https://stellar.expert/explorer/testnet/contract/CBDP33RIIP67R7XXS6Z645CEAKB5KS4F25OCDCWP2TQ6AHKULMIFIDCV) |
| `claim` | Compares the prices and pays | [`CDZKTV…6YR5`](https://stellar.expert/explorer/testnet/contract/CDZKTVDKR3FSBXAY5GYC3BNYQRHNXV7BNYK6NNH2QD3F3CBI6CAA6YR5) | [`CB26IY…PZGR`](https://stellar.expert/explorer/testnet/contract/CB26IYIS57W5BV4JPLHDVKZBO5QMIKJPZDFQADEBOGHPE5INGJGPPZGR) |

All addresses, settings and deployment transactions are in [`deploy/`](deploy/README.md), together with the steps to confirm that the network runs this code.

A recent payout on the 60-second version, from start to end: [protected](https://stellar.expert/explorer/testnet/tx/22763dde4ace3160059bdadccf0639371f35b1f14127fbaf07df4a988b451c3b), [first reading](https://stellar.expert/explorer/testnet/tx/af206859a6b82f268f8880a97fcce66fa6114af159fa569c9ca6e7465c715e7f), [second reading](https://stellar.expert/explorer/testnet/tx/eacf0efb8dd2836feeb3f203c8fbaa20024e35f514789217dd0a19e91c5c11a5), [paid](https://stellar.expert/explorer/testnet/tx/0de8e1f189b9c6562de78c19779756fcc650b583fb90a042f665abcd1d307016). The payout in the picture above ran on an earlier deployment: [paid $8.00](https://stellar.expert/explorer/testnet/tx/81741be9d8d905f1df7fd08d738c906789389f719c57b2d05b5cbe67a9bc334c), [protected](https://stellar.expert/explorer/testnet/tx/59f11499cf972484096d030950ae8b2d15f6a233f117a84653abb7f12833f4b8), [first reading](https://stellar.expert/explorer/testnet/tx/0a6dfe0fbfba6b231d060b288988f7bbe858abc4d18c040e87009e6f03ed3b76), [second reading](https://stellar.expert/explorer/testnet/tx/67aa29434db6b16f506f58b8ec8961cf262d93091c28d9bde98ddfd611cad946), [$1.60 back](https://stellar.expert/explorer/testnet/tx/557d6ca9b0b5482f13c4114f0c8a3fc455b2c71afc32465bee063288da383c7c). Its passkey was simulated; [this payout](https://stellar.expert/explorer/testnet/tx/a9538d49b25f8f89e8dda73ca3cefb4f46615746eeadd35e049c11d033286beb) went to a wallet with a real one. And [a forged price](https://stellar.expert/explorer/testnet/tx/c30f5c75784a2c9570b9cc7d74b03c34759c962d120a5995f1ba8954ca865d92), refused by the network.

Both sites report on their own health at [`/status`](https://drop-back.app/status). A small `monitor` program reads it every minute and sends a Telegram alert when a part stops working or the pool runs low. It holds no key to any account.

## Scope of this version

Contracts, payments, wallets, price readings and payouts all run on testnet. The rest of the setting is simulated or still ahead:

- **Simulated shop.** Halfwatt, its products and its brands are invented, and nothing is delivered. Each visitor gets a private copy of the shop, so that they can lower a price themselves.
- **No partner shop yet.** The 5% commission is real testnet money moved on every sale, but the rate is a modelling assumption, not an agreement with a shop. The rest of the pool was funded by the team.
- **Watchers.** The three watcher keys are held by three team members on separate servers. A public launch would hand them to operators outside the team. Only one of the three runs the AI agent; the other two read the price feed alone.
- **zkTLS** works on testnet but is not switched on for the live sites.
- **Own Stellar wallets** (Varial) are supported, and were tested with a simulated extension.
- **One AI model** reads one page at a time, on a server without a graphics card. `pnpm demo` leaves it out, because the model is a download of several gigabytes.
- Returns are not tracked, a price that rises again before the second reading pays nothing, and database backups are manual.

Next steps: watchers run by outside operators, zkTLS on a live site, and a first real shop.

## Security

- A shopper cannot claim a higher price paid: the contract accepts only a receipt signed by the shop.
- One watcher cannot invent a price drop: two of three must sign the same price.
- The AI cannot cause a wrong payout. It never sets a price and never sees a key; when the page and the price feed disagree, the watcher signs nothing.
- Anybody may request a payout, but the money can only go to the shopper.
- The pool cannot promise more than it holds: every payout is reserved first.
- A dishonest shop still controls its own prices and receipts. The proof shows what it published, not that the price was fair.

The [security review](docs/security-review.md) lists the attacks that were tried and the risks that remain. It is an internal review, not an independent audit.

## Development

| Folder | Contents |
|---|---|
| `contracts/` | The four Soroban contracts in Rust, with their tests |
| `apps/web/` | The shop, the DropBack pages and their APIs, in Next.js |
| `services/` | `watcher` reads and signs prices, `keeper` requests payouts, `prover` makes zkTLS proofs, `monitor` sends alerts |
| `packages/` | Shared code and the generated contract clients |
| `scripts/` | The demo, deployment and end-to-end tests |
| `deploy/` | Addresses, built contracts and how the live server runs |

Work on the contracts also needs rustup and Stellar CLI 30.1.0.

| Task | Command |
|---|---|
| Check TypeScript | `pnpm lint && pnpm typecheck && pnpm test && pnpm build` |
| Check contracts | `cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace` |
| Build contracts | `stellar contract build --locked --out-dir target/contracts`, then copy the WASM to `deploy/wasm/` and run `pnpm bindings` |
| Test the whole flow on testnet | `pnpm e2e:testnet`, after `pnpm keys`, `pnpm deploy:dev` and `pnpm till:testnet` |
| Deploy the live contracts | `WATCHER_PUBLIC_KEYS=<three G... keys> pnpm deploy:testnet`, or `pnpm deploy:24h` |

Further reading: [specification](AGENTS.md), [contract interfaces](docs/interfaces.md), [design](DESIGN.md), [running a watcher](docs/watcher-guide.md), [the live server](deploy/live/README.md), [build log](BUILD_LOG.md).

## Credits

The code is under the [MIT licence](LICENSE). The photographs are not: see [CREDITS.md](CREDITS.md).
