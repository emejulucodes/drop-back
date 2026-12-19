import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import {
  Keypair,
  Networks,
  Operation,
  rpc,
  SorobanDataBuilder,
  scValToNative,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import {
  type AssembledTransaction,
  basicNodeSigner,
} from "@stellar/stellar-sdk/contract";

export const RPC_URL =
  process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
export const PASSPHRASE = Networks.TESTNET;
export const server = new rpc.Server(RPC_URL);

export const explorer = (kind: "tx" | "contract", id: string) =>
  `https://stellar.expert/explorer/testnet/${kind}/${id}`;

export function keyFromEnv(name: string): Keypair {
  const secret = process.env[name];
  if (!secret) throw new Error(`${name} is not set. Run: pnpm keys`);
  return Keypair.fromSecret(secret);
}

/** Options that let a generated contract client sign and send as `key`. */
export function clientOptions(key: Keypair) {
  return {
    rpcUrl: RPC_URL,
    networkPassphrase: PASSPHRASE,
    publicKey: key.publicKey(),
    ...basicNodeSigner(key, PASSPHRASE),
  };
}

/** Funds an account from Friendbot unless it already exists. */
export async function ensureFunded(address: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await server.getAccount(address);
      return;
    } catch {
      // It does not exist yet.
    }
    try {
      await server.fundAddress(address);
      return;
    } catch (error) {
      // Friendbot is sometimes busy. It funds an address only once.
      if (attempt === 3) throw error;
      await sleep(2_000);
    }
  }
}

/** Whether the network already stores this contract code. */
export async function isUploaded(wasmHash: string): Promise<boolean> {
  try {
    await server.getContractWasmByHash(wasmHash, "hex");
    return true;
  } catch (error) {
    const missing = (error as { code?: unknown }).code === 404;
    if (missing) return false;
    throw error;
  }
}

/** Waits for a transaction and throws unless the network reports success. */
export async function confirm(
  hash: string,
): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  const result = await server.pollTransaction(hash, { attempts: 30 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`transaction ${hash} finished as ${result.status}`);
  }
  return result;
}

/** Sends operations in one transaction. The first signer pays the fee. */
export async function sendOperations(
  operations: xdr.Operation[],
  signers: [Keypair, ...Keypair[]],
  { soroban = false } = {},
) {
  const account = await server.getAccount(signers[0].publicKey());
  const builder = new TransactionBuilder(account, {
    fee: "10000",
    networkPassphrase: PASSPHRASE,
  });
  for (const operation of operations) builder.addOperation(operation);
  let transaction = builder.setTimeout(60).build();
  if (soroban) transaction = await server.prepareTransaction(transaction);
  transaction.sign(...signers);
  const sent = await server.sendTransaction(transaction);
  if (sent.status !== "PENDING") {
    throw new Error(`transaction ${sent.hash} was refused: ${sent.status}`);
  }
  return { hash: sent.hash, result: await confirm(sent.hash) };
}

interface Sendable {
  signAndSend(): Promise<{ sendTransactionResponse?: { hash: string } }>;
}

/** Signs, sends and confirms a contract call, and returns its hash. */
export async function send(call: Sendable): Promise<string> {
  const hash = (await call.signAndSend()).sendTransactionResponse?.hash;
  if (!hash) throw new Error("the network returned no transaction hash");
  await confirm(hash);
  return hash;
}

/** `contract 306` for our own errors, else the host's, such as
 * `sceCrypto scecInvalidInput`. */
function failureOf({
  diagnosticEventsXdr = [],
}: {
  diagnosticEventsXdr?: xdr.DiagnosticEvent[];
}): string | undefined {
  for (const { event } of diagnosticEventsXdr) {
    const [name, error] = event.body.value.topics.map(scValToNative);
    if (name !== "host_fn_failed") continue;
    return error.type === "contract"
      ? `contract ${error.code}`
      : `${error.errorType} ${error.value}`;
  }
  return undefined;
}

/**
 * Puts a call that the contract must refuse on the ledger as a failed
 * transaction, so that anyone can look it up. Clients do not send a call whose
 * simulation fails, so this takes `genuine`, a call that was simulated with
 * success, and replaces its arguments. `extraKeys` are storage entries that only
 * the refused call touches. Returns the failed transaction's hash, after checking
 * that it failed for `reason` and not, for example, for lack of resources.
 */
export async function sendExpectingFailure(
  payer: Keypair,
  genuine: AssembledTransaction<unknown>,
  args: xdr.ScVal[],
  reason: string,
  extraKeys: xdr.LedgerKey[] = [],
): Promise<string> {
  const { simulation, options } = genuine;
  assert(simulation && rpc.Api.isSimulationSuccess(simulation));
  const transaction = new TransactionBuilder(
    await server.getAccount(payer.publicKey()),
    {
      fee: String(BigInt(simulation.minResourceFee) + 10_000n),
      networkPassphrase: PASSPHRASE,
    },
  )
    .addOperation(
      Operation.invokeContractFunction({
        contract: options.contractId,
        function: options.method,
        args,
      }),
    )
    .setSorobanData(
      new SorobanDataBuilder(simulation.transactionData.build())
        .appendFootprint([], extraKeys)
        .build(),
    )
    .setTimeout(60)
    .build();
  transaction.sign(payer);
  const { hash, status } = await server.sendTransaction(transaction);
  assert.equal(status, "PENDING");
  const result = await server.pollTransaction(hash, { attempts: 30 });
  assert.equal(result.status, rpc.Api.GetTransactionStatus.FAILED);
  assert.equal(failureOf(result), reason, `why ${hash} failed`);
  return hash;
}
