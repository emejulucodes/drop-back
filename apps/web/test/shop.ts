// The shop's routes with a network that only exists in this process.
import assert from "node:assert/strict";
import { transferApproval } from "@dropback/shared/transfer";
import { Keypair } from "@stellar/stellar-sdk";
import { POST as payRoute } from "../app/api/checkout/[id]/route.ts";
import { POST as checkoutRoute } from "../app/api/checkout/route.ts";
import { type CommissionNetwork, Commissions } from "../lib/commissions.ts";
import { type PaymentNetwork, Payments } from "../lib/payments.ts";
import type { Payment, StoreRepository } from "../lib/repository.ts";
import type { Outcome } from "../lib/sender.ts";
import { getRepository, getStore } from "../lib/server.ts";
import { sessionFrom } from "../lib/session.ts";

export const TOKEN = "CAA76TVVXJETBGI43UUGGNEEBJNUJAEAZOI33SNMGDWBB6S44NCUUWG6";

process.env.STORE_SIGNING_SECRET ??= Keypair.random().secret();
process.env.POLICY_CONTRACT_ID ??=
  "CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG";
process.env.RELAYER_SECRET = Keypair.random().secret();
process.env.TILL_SECRET = Keypair.random().secret();

/** Nobody signed it, so it opens nobody's orders. */
const UNSIGNED = transferApproval(
  { token: TOKEN, to: Keypair.random().publicKey(), stroops: 1n },
  Keypair.random().publicKey(),
).toXdr("base64");

/** Every transaction succeeds, unless a test says otherwise. */
export class FakeNetwork implements PaymentNetwork, CommissionNetwork {
  /** What the pool received. */
  readonly contributed: bigint[] = [];
  readonly sent = new Map<string, Outcome>();
  /** What the pool can still promise. */
  room = 1_000_000_000n;
  next: Outcome = "done";
  #count = 0;
  readonly #name = Keypair.random().publicKey();

  async #send(onSigned: (hash: string, until: number) => Promise<void>) {
    this.#count += 1;
    const hash = `${this.#name}-${this.#count}`;
    await onSigned(hash, 2_000_000_000);
    this.sent.set(hash, this.next);
    if (this.next !== "done") throw new Error(`it ended as ${this.next}`);
  }

  pay(
    _: Payment,
    __: string,
    onSigned: (hash: string, until: number) => Promise<void>,
  ) {
    return this.#send(onSigned);
  }

  give(
    _: string,
    __: number,
    onSigned: (hash: string, until: number) => Promise<void>,
  ) {
    return this.#send(onSigned);
  }

  async contribute(
    stroops: bigint,
    onSigned: (hash: string, until: number) => Promise<void>,
  ) {
    await this.#send(onSigned);
    this.contributed.push(stroops);
  }

  async outcome(hash: string): Promise<Outcome> {
    return this.sent.get(hash) ?? "pending";
  }
}

/** Replaces the network of this process's store. */
export function startFakeNetwork(): FakeNetwork {
  const network = new FakeNetwork();
  Object.assign(globalThis, {
    dropbackChain: Promise.resolve({
      tokenContractId: TOKEN,
      balance: async () => 100_000_000n,
      hasRoom: async (stroops: bigint) => stroops <= network.room,
    }),
    dropbackCommissions: getRepository().then(
      (repository) => new Commissions(repository, network),
    ),
    dropbackPayments: getRepository().then(
      (repository) =>
        new Payments({
          repository,
          network,
          starterCents: 1_000,
          startersPerDay: 50,
        }),
    ),
  });
  return network;
}

export const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .find((text) => text.startsWith("dropback_session="))
    ?.split(";")[0];

const post = (body: unknown, cookie: string) =>
  new Request("http://localhost/", {
    method: "POST",
    headers: { cookie },
    body: JSON.stringify(body),
  });

export const checkout = (products: string[], cookie = "") =>
  checkoutRoute(post({ products }, cookie));

export const pay = (id: string, cookie: string) =>
  payRoute(post({ approval: UNSIGNED }, cookie), {
    params: Promise.resolve({ id }),
  });

/** Buys through the routes, as a browser does. */
export async function buy(products: string[], cookie = "") {
  const opened = await checkout(products, cookie);
  assert.equal(opened.status, 200);
  const newCookie = cookieOf(opened) ?? cookie;
  const { id } = await opened.json();
  const response = await pay(id, newCookie);
  assert.equal(response.status, 200);
  const session = sessionFrom(newCookie) ?? "";
  const [order] = await (await getStore()).orders(session);
  assert(order);
  return { cookie: newCookie, id, opened, order, response };
}

/** Marks a checkout as paid, for tests of what happens after that. */
export async function complete(
  repository: StoreRepository,
  payment: Payment | "sold_out" | undefined,
) {
  assert(payment && payment !== "sold_out");
  const { id, sessionId, items } = payment;
  await repository.startPayment(id, `tx-${id}`, 2_000_000_000);
  await repository.finishPayment(id, `tx-${id}`, 1_900_000_000);
  const order = await repository.order(sessionId, items[0]?.orderId ?? "");
  assert(order);
  return order;
}
