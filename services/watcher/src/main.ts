import { loadConfig } from "./config.ts";
import { createWatcher } from "./server.ts";

const { host, port, ...options } = loadConfig(process.env);
const server = createWatcher(options);
server.listen(port, host, () => {
  console.log(
    `watcher ${options.key.publicKey()} on ${host}:${port}, reading ${options.storeUrl}`,
  );
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close());
}
