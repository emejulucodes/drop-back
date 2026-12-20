import {
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";

/** 1 XLM. Protecting a purchase with a passkey cost 0.52 XLM when measured. */
const MAX_FEE_STROOPS = 10_000_000n;
const TIMEOUT_SECS = 60;
const POLL_MS = 500;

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
    this.#server = new rpc.Server(rpcUrl);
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
    const sent = await this.#server.sendTransaction(transaction);
    if (sent.status !== "PENDING") {
      throw new Error(`transaction ${hash} was not sent: ${sent.status}`);
    }
    const done = await this.#server.pollTransaction(hash, {
      attempts: (TIMEOUT_SECS * 1_000) / POLL_MS,
      sleepStrategy: () => POLL_MS,
    });
    if (done.status !== "SUCCESS") {
      throw new Error(`transaction ${hash} ended as ${done.status}`);
    }
    return hash;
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
