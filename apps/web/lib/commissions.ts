import type { Payment, StoreRepository } from "./repository.ts";
import { commissionStroops } from "./rules.ts";
import type { OnSigned, Outcome } from "./sender.ts";

/** What the shop's account does on the network. Tests replace it. */
export interface CommissionNetwork {
  /** Moves money from the shop into DropBack's pool, and waits. */
  contribute(stroops: bigint, onSigned: OnSigned): Promise<unknown>;
  outcome(tx: string, validUntil: number): Promise<Outcome>;
}

/** Another request has already sent this commission. */
class AlreadySent extends Error {}

/**
 * Pays the pool its share of every sale. Like a payment, each transaction's hash
 * is kept before it is sent, so a crash can neither skip a commission nor pay it
 * twice.
 */
export class Commissions {
  readonly #repository: StoreRepository;
  readonly #network: CommissionNetwork;

  constructor(repository: StoreRepository, network: CommissionNetwork) {
    this.#repository = repository;
    this.#network = network;
  }

  /** Pays every commission that is still due. One failure stops no other. */
  async payDue(): Promise<void> {
    for (const payment of await this.#repository.dueCommissions()) {
      try {
        await this.#pay(payment);
      } catch (error) {
        console.error("a commission failed, will retry:", error);
      }
    }
  }

  async #pay({ commission, id, totalCents }: Payment) {
    if (commission && !(await this.#hasFailed(id, commission))) return;
    const stroops = commissionStroops(totalCents);
    let tx = "";
    try {
      await this.#network.contribute(stroops, async (hash, validUntil) => {
        tx = hash;
        const sent = { tx, validUntil, stroops };
        if (!(await this.#repository.startCommission(id, sent))) {
          throw new AlreadySent();
        }
      });
    } catch (error) {
      if (error instanceof AlreadySent) return;
      throw error;
    }
    await this.#repository.finishCommission(id, tx);
  }

  async #hasFailed(id: string, { tx, validUntil }: Commission) {
    const outcome = await this.#network.outcome(tx, validUntil);
    if (outcome === "done") await this.#repository.finishCommission(id, tx);
    if (outcome === "failed") await this.#repository.clearCommission(id, tx);
    return outcome === "failed";
  }
}

type Commission = NonNullable<Payment["commission"]>;
