// Deploys the 60-second demo to testnet and records it. The watchers' public
// keys come from WATCHER_PUBLIC_KEYS: three G... addresses, separated by commas,
// each held by a different person who never shows us the secret half.
import { deploy, watcherKeysFromEnv } from "./lib/deploy.ts";
import { writeDeployment } from "./lib/deployment.ts";
import { keyFromEnv } from "./lib/network.ts";

writeDeployment(
  await deploy(
    {
      admin: keyFromEnv("ADMIN_SECRET"),
      issuer: keyFromEnv("TOKEN_ISSUER_SECRET"),
      store: keyFromEnv("STORE_SIGNING_SECRET"),
      watchers: watcherKeysFromEnv(),
    },
    "The 60-second demo. Three watchers, each key held by a different person on a different host; two of the three must sign the same price. The token is tUSDC, a test asset, not Circle USDC.",
  ),
);
console.log("wrote deploy/testnet.json");
