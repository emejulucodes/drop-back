// Deploys DropBack to testnet with the keys in .env and records the result.
import { deploy } from "./lib/deploy.ts";
import { writeDeployment } from "./lib/deployment.ts";
import { keyFromEnv } from "./lib/network.ts";

writeDeployment(
  await deploy(
    {
      admin: keyFromEnv("ADMIN_SECRET"),
      issuer: keyFromEnv("TOKEN_ISSUER_SECRET"),
      store: keyFromEnv("STORE_SIGNING_SECRET"),
      watchers: [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`)),
    },
    "Development deployment. All three watcher keys are held by one developer. The token is tUSDC, a test asset, not Circle USDC.",
  ),
);
console.log("wrote deploy/testnet.json");
