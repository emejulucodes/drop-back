import {
  Address,
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { WALLET_WASM_HASH } from "./wallet-config.ts";

/** 1 XLM. Protecting a purchase with a passkey cost 0.52 XLM when measured. */
const MAX_FEE_STROOPS = 10_000_000n;
const TIMEOUT_SECS = 60;
const POLL_MS = 500;

export interface RelayRequest {
  func: xdr.HostFunction;
  auth: xdr.SorobanAuthorizationEntry[];
}

/** The caller asked for something that this store does not pay for. */
export class RelayRefused extends Error {}

/**
 * Reads a wallet's request, and refuses everything except creating a passkey
 * wallet and protecting a purchase.
 */
export function parseRelayRequest(
  body: string,
  policyContractId: string,
): RelayRequest {
  const { func, auth } = decode(body);
  if (!isWalletCreation(func) && !isProtection(func, policyContractId)) {
    throw new RelayRefused("this store does not pay for that call");
  }
  // Such an entry would be approved by our own account, because it is the one
  // that sends the transaction.
  const ours = "sorobanCredentialsSourceAccount";
  const [entry, ...others] = auth;
  if (!entry || others.length > 0 || entry.credentials.type === ours) {
    throw new RelayRefused("one signature from the caller's wallet is needed");
  }
  return { func, auth };
}

function decode(body: string): RelayRequest {
  try {
    const { func, auth } = JSON.parse(body);
    return {
      func: xdr.HostFunction.fromXdr(func, "base64"),
      auth: auth.map((entry: string) =>
        xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64"),
      ),
    };
  } catch {
    throw new RelayRefused("expected { func, auth } in base64 XDR");
  }
}

function isWalletCreation(func: xdr.HostFunction): boolean {
  if (func.type !== "hostFunctionTypeCreateContractV2") return false;
  const { executable } = func.createContractV2;
  return (
    executable.type === "contractExecutableWasm" &&
    Buffer.from(executable.wasmHash.value).toString("hex") === WALLET_WASM_HASH
  );
}

function isProtection(func: xdr.HostFunction, policyContractId: string) {
  if (func.type !== "hostFunctionTypeInvokeContract") return false;
  const { contractAddress, functionName } = func.invokeContract;
  return (
    Address.fromScAddress(contractAddress).toString() === policyContractId &&
    functionName.toString() === "create_policy"
  );
}

/**
 * Sends shoppers' transactions and pays the network fee, so that they need no
 * XLM. Its account has no role in any contract.
 */
export class FeePayer {
  readonly #keypair: Keypair;
  readonly #server: rpc.Server;
  readonly #networkPassphrase: string;
  readonly #policyContractId: string;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    secret: string,
    policyContractId: string,
    rpcUrl: string,
    networkPassphrase: string,
  ) {
    this.#keypair = Keypair.fromSecret(secret);
    this.#policyContractId = policyContractId;
    this.#server = new rpc.Server(rpcUrl);
    this.#networkPassphrase = networkPassphrase;
  }

  /**
   * Returns the hash of a transaction that succeeded. One account can only send
   * one transaction at a time, so each request waits for those before it.
   *
   * It takes the text, not parsed XDR: a production build gives pages and routes
   * their own copies of the Stellar library, which refuse each other's objects.
   */
  async send(body: string): Promise<string> {
    const request = parseRelayRequest(body, this.#policyContractId);
    const result = this.#queue.then(() => this.#send(request));
    this.#queue = result.catch(() => {});
    return result;
  }

  async #send({ func, auth }: RelayRequest): Promise<string> {
    const account = await this.#server.getAccount(this.#keypair.publicKey());
    const draft = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.#networkPassphrase,
    })
      .addOperation(Operation.invokeHostFunction({ func, auth }))
      .setTimeout(TIMEOUT_SECS)
      .build();
    // Checks the signature too: a call that would fail costs us nothing.
    const simulation = await this.#server.simulateTransaction(draft);
    if (!rpc.Api.isSimulationSuccess(simulation)) {
      throw new RelayRefused("the network refused this call");
    }
    if (BigInt(simulation.minResourceFee) > MAX_FEE_STROOPS) {
      throw new RelayRefused("this call costs too much");
    }
    const transaction = rpc.assembleTransaction(draft, simulation).build();
    transaction.sign(this.#keypair);
    const sent = await this.#server.sendTransaction(transaction);
    if (sent.status !== "PENDING") {
      throw new Error(`transaction ${sent.hash} was not sent: ${sent.status}`);
    }
    const done = await this.#server.pollTransaction(sent.hash, {
      attempts: (TIMEOUT_SECS * 1_000) / POLL_MS,
      sleepStrategy: () => POLL_MS,
    });
    if (done.status !== "SUCCESS") {
      throw new Error(`transaction ${sent.hash} ended as ${done.status}`);
    }
    return sent.hash;
  }
}
