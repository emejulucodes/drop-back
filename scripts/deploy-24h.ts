// Deploys a second DropBack with the real 24-hour rule and Circle's testnet
// USDC, and records it. Pool, policy and claim are the same code as the demo's;
// attest is the newer build, with zkTLS readings switched off.
//
//   pnpm deploy:24h
import { deploy, watcherKeysFromEnv } from "./lib/deploy.ts";
import { PRODUCT_CONFIG, writeDeployment } from "./lib/deployment.ts";
import { keyFromEnv } from "./lib/network.ts";

const admin = keyFromEnv("ADMIN_SECRET");
writeDeployment(
  await deploy(
    {
      admin,
      issuer: keyFromEnv("TOKEN_ISSUER_SECRET"),
      store: keyFromEnv("STORE_SIGNING_SECRET"),
      watchers: watcherKeysFromEnv(),
    },
    "The real rule: 24 hours between the two checks, in Circle's testnet USDC. Three watchers, each key held by a different person on a different host; two of the three must sign the same price.",
    { circle: true, config: PRODUCT_CONFIG },
  ),
  "testnet-24h",
);
console.log("wrote deploy/testnet-24h.json");
console.log(`next: send test USDC to ${admin.publicKey()}, then pnpm fund:24h`);
