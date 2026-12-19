import { setTimeout as sleep } from "node:timers/promises";
import { parsePriceBody } from "@dropback/shared";
import { StellarChain } from "./chain.ts";
import { loadConfig } from "./config.ts";
import { Keeper } from "./keeper.ts";
import { WatcherSource } from "./watchers.ts";

const ROUND_MS = 15_000;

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

const keeper = new Keeper({
  chain,
  price: storePrice,
  proofs: new WatcherSource({
    urls: config.watcherUrls,
    domain: {
      networkPassphrase: config.networkPassphrase,
      contractId: chain.attestContractId,
    },
    allowedKeys: chain.watcherKeys,
    submit: (signed) => chain.submitReading(signed),
  }),
});

// Finishes the round it is in, so a normal stop never cuts off a transaction.
const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => stopping.abort());
}

console.log(
  `keeper ${config.key.publicKey()} for claim contract ${config.claimContractId}`,
);
while (!stopping.signal.aborted) {
  const started = Date.now();
  await keeper.tick();
  const rest = Math.max(0, ROUND_MS - (Date.now() - started));
  await sleep(rest, undefined, { signal: stopping.signal }).catch(() => {});
}
