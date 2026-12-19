import { loadConfig } from "./config.ts";
import { pinnedStore, proofRequest } from "./pinned.ts";
import { Quota } from "./quota.ts";
import { createProver } from "./server.ts";
import { zkFetch } from "./zkfetch.ts";

// Anyone who can reach this service can spend quota, so it listens on this
// computer only and there is no setting to change that.
const HOST = "127.0.0.1";

const { token, port, proofsPerDay, usageFile } = loadConfig(process.env);
const storeUrl = pinnedStore();
const server = createProver({
  storeUrl,
  quota: new Quota(usageFile, proofsPerDay),
  makeProof: (listingId) => zkFetch(token, proofRequest(listingId)),
});
server.listen(port, HOST, () => {
  console.log(
    `prover on ${HOST}:${port} for ${storeUrl}, at most ${proofsPerDay} proofs a day`,
  );
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close());
}
