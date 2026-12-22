# Store

The demo store and the dashboard. Products and delivery are simulated. Payments are real transfers of test money on Stellar testnet.

| Address | Purpose |
|---|---|
| `/`, `/shop`, `/products/<id>` | The shop "Halfwatt": 15 products in four groups |
| `/bag`, `/checkout`, `/checkout/<id>` | Choose one or more products and pay with the passkey wallet |
| `/orders`, `/orders/<id>` | The visitor's own orders; "Protect this purchase" |
| `/admin` | The visitor also plays the store and can lower a price |
| `/dropback` | What DropBack does, with a movable example price and the latest real payouts |
| `/protections`, `/protections/<order>` | The visitor's protections, and the progress of each with transaction links |
| `/protections/<order>/receipt` | The payout: amount, calculation, time taken and proof |
| `/pool` | Pool balance, reserved, free and exposure; proof method; what is simulated |
| `/rules`, `/privacy`, `/help` | Limits, the data we keep, and answers |
| `GET /api/price/<listing_id>` | The public price that watchers read |
| `POST /api/checkout` | Opens a checkout for `{"products":["<id>"]}`: fixes the prices and says what to pay, and where |
| `POST /api/checkout/<id>` | Pays it with the transfer that the shopper approved; each product becomes its own order. `GET` says how far it is |
| `POST /api/wallet` | What a wallet holds. A new one gets its test money first; needs an open checkout |
| `POST /api/bag` | Adds or removes a product (form field `add` or `remove`) |
| `POST /api/products/<id>/drop` | Lowers the visitor's own copy of a product |
| `POST /api/orders/<id>/receipt` | Signs a receipt; the body is `{"owner":"<address>"}` |

## The code

| Folder | What is in it |
|---|---|
| `app/` | Pages and APIs. `(shop)` is the Halfwatt shop, `(dropback)` the protection service, `ui` what both use |
| `lib/shop/` | Products, prices, the bag, the owner's area and the signed receipts |
| `lib/payments/` | Payments, test money, commissions, and the accounts that send them |
| `lib/wallet/` | Passkey wallets, the shopper's own wallet, and signing in |
| `lib/network/` | Reading the contracts and their events |
| `lib/data/` | The database, with a version in memory for tests |
| `lib/server.ts` | Puts all of it together from the settings |

## Rules it keeps

- An order exists only once its payment has succeeded on the network. `lib/payments/payments.ts` keeps a transaction's hash before sending it, and sends nothing else while it may still succeed.
- The till (`TILL_SECRET`) takes payments and gives each new wallet its test money once. `pnpm till:testnet` fills it. Without `TILL_SECRET` and `RELAYER_SECRET`, the store can show products but not sell them.
- `/admin` is the owner's area: prices, names, stock and orders of the visitor's own copy of the shop. `OWNER_PASSKEYS` names the passkeys that may also change the main shop (`lib/shop/owner.ts`).
- `lib/payments/bookkeeping.ts` runs every 15 seconds from the moment the store starts. It finishes payments that a crash interrupted, and sends 5% of each payment to the pool, once.
- A first checkout starts a session with private copies of every product, each with a unique listing ID. One visitor's price drop never affects another.
- A receipt is signed only for the visitor's own order, with the price the store recorded. The caller chooses only who gets paid.
- No receipt once the price is below the price paid, and at most 3 protected orders per session.
- One day's receipts (UTC) together promise at most `DAILY_LIMIT_CENTS`, over all visitors. A receipt counts with its largest possible payout, even if it is never used.

## Where the dashboard's figures come from

Only from the contracts. `lib/network/event-index.ts` keeps the contracts' events in memory, shared by all visitors, and asks the network only for what is new. The store's database supplies just the visitor's order IDs. Testnet keeps 7 days of events, so `lib/network/event-history.ts` also keeps them in the store's database. Without `DATABASE_URL`, an older protection disappears from the pages after a restart; the contracts still hold it and can still pay it.

## The database

`lib/data/migrations.ts` holds numbered changes. The store applies the missing ones when it starts, each completely or not at all, and records them in `schema_migrations`. Add new ones at the end; never change one that has run.

## Signing in

There are no accounts. The passkey that approves a first payment or protection becomes the key to that visitor's orders. `lib/wallet/approval.ts` links them only if the passkey signed exactly that approval and the order belongs to the visitor's session. To sign in, the passkey signs a random value that works once, for 5 minutes (`lib/wallet/passkey.ts`). Orders made before signing in move to the visitor's others. Orders from before payments were real, and never protected, open only in their own browser.

## Run it

From the top folder. The shop needs its own contracts, and accounts that can pay:

```bash
pnpm keys && pnpm deploy:testnet && pnpm till:testnet && pnpm dev -p 3200
```

| Setting | Meaning |
|---|---|
| `STORE_SIGNING_SECRET` | Signs receipts. The `policy` contract must know its public key |
| `DATABASE_URL` | Postgres. Tables are created on first use. Without it, data is kept in memory and lost on restart; in production the store then refuses to run |
| `DAILY_LIMIT_CENTS` | Default 2000, which is 20 USDC. `pnpm dev` uses 100000 |
| `COVER_UP_TO_CENTS` | The dearest purchase that can be protected. Default in production: 1000, which is $10.00. The $120.00 keyboard needs 12000 |
| `POLICY_CONTRACT_ID` | Default: the one in `deploy/dev.json` for `pnpm dev`, otherwise the one in `deploy/testnet.json` |
| `ALLOW_MEMORY_STORE` | `1` allows a production build without a database, for local demos only |

Set `TEST_DATABASE_URL` to run the storage tests against a Postgres server as well, as CI does.
