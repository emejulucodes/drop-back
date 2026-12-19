// Reads the text that the contract pins.
import { readFileSync } from "node:fs";

const PINNED = new URL("../../deploy/zktls.json", import.meta.url);

export function zktlsSettings() {
  const { verifier, parameters, provider, context } = JSON.parse(
    readFileSync(PINNED, "utf8"),
  ) as {
    verifier: string;
    parameters: string[];
    provider: string[];
    context: string[];
  };
  return { verifier, parameters, provider, context };
}
