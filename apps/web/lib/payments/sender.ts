import { setTimeout as sleep } from "node:timers/promises";
import {
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  type Transaction,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { rpcServer } from "../network/rpc.ts";

/** 1 XLM. Protecting a purchase with a passkey cost 0.52 XLM when measured. */
const MAX_FEE_STROOPS = 10_000_000n;
const TIMEOUT_SECS = 60;
/** Our clock and the network's may differ. */
const SPARE_SECS = 10;
const POLL_MS = 500;
const REQUEST_MS = 15_000;

/** The network would not accept this call, so it was never sent. */
export class CallRefused extends Error {}

/** `pending`: it may still succeed, so nothing else may take its place. */
export type Outcome = "done" | "failed" | "pending";

/**
 * Keeps a transaction's hash before it is sent, so that a crash cannot lose it.
 * If this throws, it is not sent. `validUntil` is in Unix seconds.
 */
export type OnSigned = (hash: string, validUntil: number) => Promise<void>;

/** One account of ours that sends contract calls and pays their fees. */
export class Sender {
  readonly address: string;
  readonly #keypair: Keypair;
  readonly #server: rpc.Server;
  readonly #networkPassphrase: string;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(secret: string, rpcUrl: string, networkPassphrase: string) {
    this.#keypair = Keypair.fromSecret(secret);
    this.address = this.#keypair.publicKey();
    this.#server = rpcServer(rpcUrl, REQUEST_MS);
    this.#networkPassphrase = networkPassphrase;
  }

  /**
   * Returns the hash of a transaction that succeeded. One account can only send
   * one transaction at a time, so each call waits for those before it. Without
   * `auth`, this account itself approves the call.
   */
  send(
    func: xdr.HostFunction,
    auth: xdr.SorobanAuthorizationEntry[] = [],
    onSigned?: OnSigned,
  ): Promise<string> {
    const result = this.#queue.then(() => this.#send(func, auth, onSigned));
    this.#queue = result.catch(() => {});
    return result;
  }

  async #send(
    func: xdr.HostFunction,
    auth: xdr.SorobanAuthorizationEntry[],
    onSigned?: OnSigned,
  ): Promise<string> {
    const account = await this.#server.getAccount(this.address);
    const draft = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.#networkPassphrase,
    })
      .addOperation(Operation.invokeHostFunction({ func, auth }))
      .setTimeout(TIMEOUT_SECS)
      .build();
    // Checks the signatures too: a call that would fail costs us nothing.
    const simulation = await this.#server.simulateTransaction(draft);
    if (!rpc.Api.isSimulationSuccess(simulation)) {
      throw new CallRefused("the network refused this call");
    }
    if (BigInt(simulation.minResourceFee) > MAX_FEE_STROOPS) {
      throw new CallRefused("this call costs too much");
    }
    const transaction = rpc.assembleTransaction(draft, simulation).build();
    transaction.sign(this.#keypair);
    const hash = Buffer.from(transaction.hash()).toString("hex");
    await onSigned?.(hash, Number(transaction.timeBounds?.maxTime ?? 0));
    await this.#deliver(transaction, hash);
    return hash;
  }

  /**
   * Sends it until the network has decided. Sending the same transaction twice is
   * harmless, so a lost answer or a busy network is no reason to give up. Nothing
   * else leaves this account until then: it would take the same number.
   */
  async #deliver(transaction: Transaction, hash: string): Promise<void> {
    const deadline = Date.now() + (TIMEOUT_SECS + SPARE_SECS) * 1_000;
    let isAccepted = false;
    let isFirst = true;
    while (Date.now() < deadline) {
      if (!isAccepted) {
        const status = await this.#server.sendTransaction(transaction).then(
          (answer) => answer.status,
          (error) => noAnswer(hash, error),
        );
        // Later on, an error can also mean that the first one has succeeded.
        if (status === "ERROR" && isFirst) {
          throw new Error(`transaction ${hash} was not accepted`);
        }
        isAccepted = status !== undefined && status !== "TRY_AGAIN_LATER";
      }
      const found = await this.#server.getTransaction(hash).then(
        (answer) => answer.status,
        (error) => noAnswer(hash, error),
      );
      if (found === "SUCCESS") return;
      if (found === "FAILED") throw new Error(`transaction ${hash} failed`);
      isFirst = false;
      await sleep(POLL_MS);
    }
    throw new Error(`the network did not decide about transaction ${hash}`);
  }

  /** What became of a transaction that was signed earlier. */
  async outcome(hash: string, validUntil: number): Promise<Outcome> {
    const found = await this.#server.getTransaction(hash);
    if (found.status === "SUCCESS") return "done";
    if (found.status === "FAILED") return "failed";
    // The network answers "not found" also for what it has forgotten.
    if (validUntil < found.oldestLedgerCloseTime) {
      console.error(`the network no longer knows transaction ${hash}`);
      return "pending";
    }
    return found.latestLedgerCloseTime > validUntil ? "failed" : "pending";
  }
}

function noAnswer(hash: string, error: unknown): undefined {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`transaction ${hash}, will ask again: ${reason}`);
}
