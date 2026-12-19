// Makes ONE Reclaim proof and ends. The prover service starts it, sends
// {url, options, secretOptions} and receives {proof} or {error}.
//
// Every attempt uses quota and zkFetch repeats failed attempts by itself, so
// this allows one authorisation and no more.
import { createRequire } from "node:module";

const { ReclaimClient } = createRequire(import.meta.url)(
  "@reclaimprotocol/zk-fetch",
);
const orgToken = process.env.RECLAIM_ORG_TOKEN;

let authorizations = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (String(input?.url ?? input).includes("/fetch/authorizations")) {
    authorizations += 1;
    if (authorizations > 1) throw new Error("stopped a second paid attempt");
  }
  return realFetch(input, init);
};

process.once("message", async ({ url, options, secretOptions }) => {
  let answer;
  try {
    const client = new ReclaimClient({ orgToken });
    answer = { proof: await client.zkFetch(url, options, secretOptions) };
  } catch (error) {
    answer = { error: String(error?.message ?? error) };
  }
  process.send(answer, () => process.exit());
});
