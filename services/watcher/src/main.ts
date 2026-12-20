import { PriceAgent } from "./agent.ts";
import { loadConfig } from "./config.ts";
import { createWatcher } from "./server.ts";

const { agent: settings, host, port, ...options } = loadConfig(process.env);
const agent =
  settings && new PriceAgent({ ...settings, storeUrl: options.storeUrl });
const server = createWatcher({ ...options, ...(agent && { agent }) });
server.listen(port, host, () => {
  console.log(
    `watcher ${options.key.publicKey()} on ${host}:${port}, reading ${options.storeUrl} ${agent ? `with ${agent.model}` : "without an AI agent"}`,
  );
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close());
}
