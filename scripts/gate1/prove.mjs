// Gate 1: proves our live price with Reclaim and checks the proof on testnet.
//
//   node --env-file=../../.env prove.mjs <number> [tee | stwo | snarkjs]
//
// Makes ONE proof, saves it as fixtures/reclaim/price-<number>.json and adds the
// result to results.json. Every attempt uses Reclaim quota, and zkFetch repeats
// failed attempts by itself, so this allows one authorisation and no more.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Keypair, Networks, rpc } from "@stellar/stellar-sdk";
import { basicNodeSigner, Client } from "@stellar/stellar-sdk/contract";
import { utils } from "ethers";
import { digestOf } from "./digest.mjs";

const { ReclaimClient } = createRequire(import.meta.url)(
  "@reclaimprotocol/zk-fetch",
);
const VERIFIER = "CA3EMXR6JOOTNP44T3OAJFMMMGKRRETDJKBLZP2RU3SIY4SDFAH54DU5";
const RPC_URL = "https://soroban-testnet.stellar.org";
const LISTING = "kb-7f3a";
const URL_TO_PROVE = `https://drop-back.app/api/price/${LISTING}`;
const MATCH = `\\{"listing_id":"${LISTING}","currency":"USD","price_cents":(?<price_cents>[0-9]+)\\}`;

const [number, mode = "tee"] = process.argv.slice(2);
assert.match(number ?? "", /^[1-9]$/);
const file = new URL(
  `../../fixtures/reclaim/price-${number}.json`,
  import.meta.url,
);
assert(!existsSync(file), `price-${number}.json exists; proofs cost quota`);
const token = process.env.RECLAIM_ORG_TOKEN;
assert(token, "RECLAIM_ORG_TOKEN is not set");

let authorizations = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (String(input?.url ?? input).includes("/fetch/authorizations")) {
    authorizations += 1;
    if (authorizations > 1) throw new Error("stopped a second paid attempt");
  }
  return realFetch(input, init);
};

const started = Date.now();
const proof = await new ReclaimClient({ orgToken: token }).zkFetch(
  URL_TO_PROVE,
  { method: "GET", ...(mode !== "tee" && { useTee: false, zkEngine: mode }) },
  {
    responseMatches: [{ type: "regex", value: MATCH }],
    responseRedactions: [{ regex: MATCH }],
  },
);
const seconds = (Date.now() - started) / 1_000;
const text = JSON.stringify(proof, null, 2);
assert(!text.includes(token), "the proof contains the token");
writeFileSync(file, `${text}\n`);
console.log(`proof ${number} (${mode}): ${seconds.toFixed(1)} seconds`);
console.log(text);

const digest = digestOf(proof.claimData);
const [signature] = proof.signatures;
const signer = utils.recoverAddress(digest, signature);
const claimed = proof.witnesses[0].id;
console.log({ rebuiltDigest: digest, recoveredSigner: signer, claimed });

// A new account with no role anywhere sends the proof to Reclaim's contract.
const payer = Keypair.random();
await new rpc.Server(RPC_URL).fundAddress(payer.publicKey());
const verifier = await Client.from({
  contractId: VERIFIER,
  rpcUrl: RPC_URL,
  networkPassphrase: Networks.TESTNET,
  publicKey: payer.publicKey(),
  ...basicNodeSigner(payer, Networks.TESTNET),
});
const bytes = utils.arrayify(signature);
const args = (messageDigest) => ({
  message_digest: Buffer.from(messageDigest),
  signature: Buffer.from(bytes.slice(0, 64)),
  recovery_id: bytes[64] - 27,
});
/** Why the contract refuses a call, or `undefined` if it does not. */
const refusalOf = ({ simulation }) =>
  rpc.Api.isSimulationError(simulation)
    ? simulation.error.split("\n")[0].slice(0, 200)
    : undefined;
const result = { number: Number(number), mode, seconds, signer };
const call = await verifier.verify_proof(args(utils.arrayify(digest)));
const refusal = refusalOf(call);
result.accepted = false;
if (refusal) {
  result.reason = refusal;
} else {
  const sent = await call.signAndSend({ force: true });
  result.tx = sent.sendTransactionResponse?.hash;
  result.accepted = sent.getTransactionResponse?.status === "SUCCESS";
}

const changed = utils.arrayify(digest);
changed[0] ^= 1;
result.changedDigest =
  refusalOf(await verifier.verify_proof(args(changed))) ?? "NOT REJECTED";
console.log(result);
const results = new URL("results.json", import.meta.url);
const all = existsSync(results) ? JSON.parse(readFileSync(results)) : [];
writeFileSync(results, `${JSON.stringify([...all, result], null, 2)}\n`);
process.exit(0);
