import {
  type Payment,
  SoldOut,
  type Starter,
  type StoreRepository,
} from "./repository.ts";
import { CallRefused, type OnSigned, type Outcome } from "./sender.ts";

/** The price of an open checkout holds this long. */
const CHECKOUT_LIFETIME_SECS = 900;
const DAY_SECS = 86_400;

/** What the shop's two accounts do on the network. Tests replace it. */
export interface PaymentNetwork {
  /** Sends the shopper's approved payment, and waits for the network. */
  pay(payment: Payment, approval: string, onSigned: OnSigned): Promise<unknown>;
  /** Sends test money from the shop to a new wallet, and waits. */
  give(wallet: string, cents: number, onSigned: OnSigned): Promise<unknown>;
  outcome(tx: string, validUntil: number): Promise<Outcome>;
}

export type PayAnswer =
  | "paid"
  /** On its way. Ask again; the shopper must not pay a second time. */
  | "pending"
  /** Not sent, or failed on the network. The shopper still has the money. */
  | "refused"
  /** The same, and it is too late to pay for this checkout. */
  | "expired"
  | "not_found";

export type TopUpAnswer =
  | "given"
  /** This wallet had some today. */
  | "too_soon"
  /** All of today's has been given away. */
  | "none_left"
  /** On its way, or the network did not answer. */
  | "pending"
  /** The wallet cannot receive it, or the shop has none. */
  | "refused";

export interface PaymentsOptions {
  repository: StoreRepository;
  network: PaymentNetwork;
  /** The test money that a new wallet gets, and anyone who asks for more. */
  starterCents: number;
  startersPerDay: number;
  /** Unix time in seconds. Tests replace it. */
  now?: () => number;
}

/** Another request has already sent a transaction for this. */
class AlreadySent extends Error {}

/**
 * Takes payments. A transaction's hash is kept before it is sent, and nothing
 * else is sent while that one may still succeed. So a double click, a crash or
 * a lost answer can neither charge twice nor lose a payment.
 */
export class Payments {
  readonly starterCents: number;
  readonly #repository: StoreRepository;
  readonly #network: PaymentNetwork;
  readonly #startersPerDay: number;
  readonly #now: () => number;

  constructor(options: PaymentsOptions) {
    this.starterCents = options.starterCents;
    this.#repository = options.repository;
    this.#network = options.network;
    this.#startersPerDay = options.startersPerDay;
    this.#now = options.now ?? (() => Math.floor(Date.now() / 1_000));
  }

  async pay(
    paymentId: string,
    sessionId: string,
    approval: string,
  ): Promise<PayAnswer> {
    const repository = this.#repository;
    const before = await this.status(paymentId, sessionId);
    if (before !== "refused") return before;
    const payment = await repository.payment(sessionId, paymentId);
    if (!payment) return "not_found";
    try {
      await this.#network.pay(payment, approval, async (tx, validUntil) => {
        if (!(await repository.startPayment(paymentId, tx, validUntil))) {
          throw new AlreadySent();
        }
      });
    } catch (error) {
      if (error instanceof CallRefused || error instanceof SoldOut) {
        return "refused";
      }
      // Any other failure says nothing about the payment itself.
      if (!(error instanceof AlreadySent)) console.error("payment:", error);
    }
    return this.status(paymentId, sessionId);
  }

  /** `refused` also means that nothing was sent yet. */
  async status(paymentId: string, sessionId: string): Promise<PayAnswer> {
    const payment = await this.#repository.payment(sessionId, paymentId);
    if (!payment) return "not_found";
    if (payment.paidAt !== undefined) return "paid";
    const answer = await this.#settle(payment);
    const isOver = payment.createdAt + CHECKOUT_LIFETIME_SECS < this.#now();
    return answer === "refused" && isOver ? "expired" : answer;
  }

  /** Finishes what a crash interrupted, for one visitor or for all. */
  async finishOpen(sessionId?: string): Promise<void> {
    for (const payment of await this.#repository.sentPayments(sessionId)) {
      await this.#settle(payment);
    }
  }

  async #settle({ id, sent }: Payment): Promise<PayAnswer> {
    if (!sent) return "refused";
    const outcome = await this.#network.outcome(sent.tx, sent.validUntil);
    if (outcome === "pending") return "pending";
    if (outcome === "failed") {
      await this.#repository.clearPayment(id, sent.tx);
      return "refused";
    }
    await this.#repository.finishPayment(id, sent.tx, this.#now());
    return "paid";
  }

  /** Gives a new wallet its test money. An older one gets nothing here. */
  async welcome(wallet: string): Promise<void> {
    const before = await this.#repository.starter(wallet);
    if (before && !(await this.#hasFailed(before))) return;
    await this.#give(wallet);
  }

  /** More test money, for a shopper who asks. At most once a day. */
  async topUp(wallet: string): Promise<TopUpAnswer> {
    const before = await this.#repository.starter(wallet);
    if (
      before &&
      before.day >= this.#today() &&
      !(await this.#hasFailed(before))
    ) {
      return "too_soon";
    }
    return this.#give(wallet);
  }

  async #give(wallet: string): Promise<TopUpAnswer> {
    const repository = this.#repository;
    let sent = "";
    const keep: OnSigned = async (tx, validUntil) => {
      const day = this.#today();
      const starter = { wallet, day, tx, validUntil, confirmed: false };
      if (!(await repository.addStarter(starter, this.#startersPerDay))) {
        throw new AlreadySent(); // or the day's number is used up
      }
      sent = tx;
    };
    try {
      await this.#network.give(wallet, this.starterCents, keep);
      await repository.confirmStarter(sent);
      return "given";
    } catch (error) {
      if (error instanceof AlreadySent) return "none_left";
      console.error("starter:", error);
      return error instanceof CallRefused ? "refused" : "pending";
    }
  }

  async #hasFailed({ confirmed, tx, validUntil }: Starter) {
    if (confirmed) return false;
    const outcome = await this.#network.outcome(tx, validUntil);
    if (outcome === "done") await this.#repository.confirmStarter(tx);
    if (outcome === "failed") await this.#repository.removeStarter(tx);
    return outcome === "failed";
  }

  readonly #today = () => Math.floor(this.#now() / DAY_SECS);
}
