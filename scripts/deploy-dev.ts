// Deploys development contracts to testnet and records them in deploy/dev.json.
// DEVELOPMENT: the three watcher keys come from WATCHER_1_SECRET to
// WATCHER_3_SECRET in .env, so one person holds all three. `pnpm dev`, the local
// watchers and `pnpm e2e:testnet` use these contracts; the live sites do not.
import { deploy } from "./lib/deploy.ts";
import { writeDeployment } from "./lib/deployment.ts";
import { keyFromEnv } from "./lib/network.ts";

writeDeployment(
  await deploy(
    {
      admin: keyFromEnv("ADMIN_SECRET"),
      issuer: keyFromEnv("TOKEN_ISSUER_SECRET"),
      store: keyFromEnv("STORE_SIGNING_SECRET"),
      watchers: [1, 2, 3].map((n) =>
        keyFromEnv(`WATCHER_${n}_SECRET`).publicKey(),
      ),
    },
    "Development deployment. All three watcher keys are held by one developer. The token is tUSDC, a test asset, not Circle USDC.",
  ),
  "dev",
);
console.log("wrote deploy/dev.json");
