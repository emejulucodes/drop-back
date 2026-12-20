// Deploys a second DropBack with the real 24-hour rule and Circle's testnet
// USDC, and records it. Pool, policy and claim are the same code as the demo's;
// attest is the newer build, with zkTLS readings switched off.
//
//   pnpm deploy:24h
import { deploy } from "./lib/deploy.ts";
import { PRODUCT_CONFIG, writeDeployment } from "./lib/deployment.ts";
import { keyFromEnv } from "./lib/network.ts";

const admin = keyFromEnv("ADMIN_SECRET");
writeDeployment(
  await deploy(
    {
      admin,
      issuer: keyFromEnv("TOKEN_ISSUER_SECRET"),
      store: keyFromEnv("STORE_SIGNING_SECRET"),
      watchers: [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`)),
    },
    "The real rule: 24 hours between the two checks, in Circle's testnet USDC. All three watcher keys are held by one developer.",
    { circle: true, config: PRODUCT_CONFIG },
  ),
  "testnet-24h",
);
console.log("wrote deploy/testnet-24h.json");
console.log(`next: send test USDC to ${admin.publicKey()}, then pnpm fund:24h`);
