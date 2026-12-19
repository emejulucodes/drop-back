import type { Metadata } from "next";
import { policyContractId } from "../../lib/server.ts";
import { PasskeyTest } from "./passkey-test.tsx";

export const metadata: Metadata = {
  title: "Passkey test – DropBack",
  robots: { index: false },
};
// Reads the settings of the running server, not those of the build.
export const dynamic = "force-dynamic";

/** Gate 2 of BUILD_PLAN. Removed once the order page uses the same wallet. */
export default function PasskeyTestPage() {
  return (
    <>
      <h1>Passkey test</h1>
      <p>
        For the DropBack team. It creates a real wallet on the Stellar test
        network, unlocked by your fingerprint, face or screen lock. Then it
        places one simulated order and protects it. Your device asks you to
        confirm each step.
      </p>
      <PasskeyTest policyContractId={policyContractId()} />
    </>
  );
}
