import { setTimeout as sleep } from "node:timers/promises";
import { parsePriceBody } from "@dropback/shared";
import { createJsonServer } from "@dropback/shared/json-server";
import { StellarChain } from "./chain.ts";
import { loadConfig } from "./config.ts";
import { Keeper, type ProofSource } from "./keeper.ts";
import { WatcherSource } from "./watchers.ts";
import { ZkTlsSource } from "./zktls.ts";

const ROUND_MS = 15_000;
/** Longer than any round, even on a slow network. */
const STUCK_SECS = 600;

const config = loadConfig(process.env);
const chain = await StellarChain.connect(config);

async function storePrice(listingId: string): Promise<number> {
  const response = await fetch(`${config.storeUrl}/api/price/${listingId}`, {
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`the store answered ${response.status}`);
  const price = parsePriceBody(await response.text(), listingId);
  if (price === undefined) throw new Error("the store's answer is malformed");
  return price;
}

/** The contract decides which proofs count; the settings say where to ask. */
function proofSource(): ProofSource {
  const { proverUrl, watcherUrls } = config;
  if (chain.methods.zktls && proverUrl) {
    return new ZkTlsSource({
      proverUrl,
      submit: (reading) => chain.submitProof(reading),
    });
  }
  if (chain.methods.watchers && watcherUrls.length > 0) {
    return new WatcherSource({
      urls: watcherUrls,
      domain: {
        networkPassphrase: config.networkPassphrase,
        contractId: chain.attestContractId,
      },
      allowedKeys: chain.watcherKeys,
      submit: (signed) => chain.submitReading(signed),
    });
  }
  throw new Error(
    chain.methods.zktls
      ? "this attest contract needs PROVER_URL"
      : "this attest contract needs WATCHER_URLS",
  );
}

const proofs = proofSource();
const keeper = new Keeper({ chain, price: storePrice, proofs });
const roundAge = () => Math.floor(Date.now() / 1_000) - keeper.state.roundAt;

if (config.health) {
  const { host, port } = config.health;
  const health = createJsonServer({
    "GET /health": async () => ({
      account: config.key.publicKey(),
      claim_contract: config.claimContractId,
      round_age_secs: roundAge(),
      sees_network: keeper.state.seesNetwork,
      failed_claims: keeper.state.failedClaims,
      proofs: await proofs.answering(),
    }),
  });
  health.listen(port, host).unref();
}

// Finishes the round it is in, so a normal stop never cuts off a transaction.
const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => stopping.abort());
}

console.log(
  `keeper ${config.key.publicKey()} for claim contract ${config.claimContractId}`,
);
// Everything is on the ledger, so a fresh start loses nothing. Docker starts it
// again.
setInterval(() => {
  if (roundAge() < STUCK_SECS) return;
  console.error(`no round finished for ${roundAge()} seconds; ending`);
  process.exit(1);
}, 30_000).unref();

while (!stopping.signal.aborted) {
  const started = Date.now();
  await keeper.tick();
  const rest = Math.max(0, ROUND_MS - (Date.now() - started));
  await sleep(rest, undefined, { signal: stopping.signal }).catch(() => {});
}
