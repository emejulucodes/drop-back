// Sends one forged and one genuine reading to testnet, and records both.
//
// SIMULATED: the watcher service does not exist yet, so this script signs a
// made-up $95.00 price with the development watcher keys. It tests what the
// contract accepts, not whether a price is real.
import assert from "node:assert/strict";
import { Client as Attest } from "@dropback/bindings/attest";
import { signReading } from "@dropback/shared/signing";
import {
  type Keypair,
  Operation,
  rpc,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { readDeployment, writeDeployment } from "./lib/deployment.ts";
import {
  clientOptions,
  explorer,
  keyFromEnv,
  PASSPHRASE,
  send,
  server,
} from "./lib/network.ts";

const GENUINE_CENTS = 9_500n;
const FORGED_CENTS = 100n;

const deployment = readDeployment();
const contractId = deployment.contracts.attest?.id;
assert(contractId, "run pnpm deploy:testnet first");
const payer = keyFromEnv("ADMIN_SECRET");
const attest = new Attest({ ...clientOptions(payer), contractId });

const message = {
  listingId: "kb-7f3a",
  priceCents: GENUINE_CENTS,
  observedAt: BigInt(Math.floor(Date.now() / 1000)),
};
const domain = { networkPassphrase: PASSPHRASE, contractId };
const signedBy = (watcher: Keypair) => ({
  public_key: watcher.rawPublicKey(),
  signature: signReading(watcher, domain, message),
});
const submission = (price_cents: bigint, watchers: Keypair[]) => ({
  listing_id: message.listingId,
  price_cents,
  observed_at: message.observedAt,
  signatures: watchers.map(signedBy),
});
const [first, second, third] = [1, 2, 3].map((n) =>
  keyFromEnv(`WATCHER_${n}_SECRET`),
) as [Keypair, Keypair, Keypair];

/**
 * Puts a forged reading on the ledger as a failed transaction. Wallets refuse
 * to send a call whose simulation fails, so this borrows the resource limits
 * of the genuine call and skips simulation.
 */
async function sendForged(): Promise<string> {
  const genuine = await attest.submit_watcher_reading(
    submission(GENUINE_CENTS, [first, second]),
  );
  const simulation = genuine.simulation;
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
        contract: contractId as string,
        function: "submit_watcher_reading",
        args: attest.spec.funcArgsToScVals(
          "submit_watcher_reading",
          submission(FORGED_CENTS, [first, second]),
        ),
      }),
    )
    .setSorobanData(simulation.transactionData.build())
    .setTimeout(60)
    .build();
  transaction.sign(payer);
  const { hash, status } = await server.sendTransaction(transaction);
  assert.equal(status, "PENDING");
  const result = await server.pollTransaction(hash, { attempts: 30 });
  assert.equal(result.status, rpc.Api.GetTransactionStatus.FAILED);
  return hash;
}

const before = (await attest.readings_for({ listing_id: message.listingId }))
  .result.length;

await assert.rejects(
  async () =>
    (
      await attest.submit_watcher_reading(
        submission(FORGED_CENTS, [first, second]),
      )
    ).result,
  /Error\(Crypto, InvalidInput\)/,
);
const forgedHash = await sendForged();
console.log(`forged $1.00 reading: FAILED ${explorer("tx", forgedHash)}`);

const call = await attest.submit_watcher_reading(
  submission(GENUINE_CENTS, [first, second]),
);
const id = call.result.unwrap();
const genuineHash = await send(call);
console.log(
  `genuine $95.00 reading ${id}: accepted ${explorer("tx", genuineHash)}`,
);

// The same observation signed by a different pair must not count again. The
// client returns typed contract errors instead of throwing them.
const reuse = await attest.submit_watcher_reading(
  submission(GENUINE_CENTS, [first, third]),
);
assert(reuse.result.isErr(), "a reused observation must be refused");
assert(reuse.simulation && rpc.Api.isSimulationError(reuse.simulation));
assert.match(reuse.simulation.error, /Error\(Contract, #306\)/);
console.log("same observation, different watchers: rejected as already used");

const readings = (await attest.readings_for({ listing_id: message.listingId }))
  .result;
assert.equal(readings.length, before + 1);
assert.equal(readings[0]?.id, id);
assert.equal(readings[0]?.price_cents, GENUINE_CENTS);

deployment.transactions.sample_forged_reading_failed = forgedHash;
deployment.transactions.sample_genuine_reading = genuineHash;
writeDeployment(deployment);
