import demo from "../../../deploy/testnet.json" with { type: "json" };
import real from "../../../deploy/testnet-24h.json" with { type: "json" };

/** The wait between two checks that DropBack would use in a real shop. */
export const PRODUCT_GAP_SECS = real.config.min_gap_secs;

export interface Version {
  gapSecs: number;
  /** "60-second demo" or "24-hour version". */
  name: string;
  /** The same shop with the other wait. `undefined` if it is not running. */
  other?: { name: string; url: string };
}

const NAMES = { demo: "60-second demo", real: "24-hour version" };

/**
 * Which of our two deployments this store serves. Contracts that `pnpm demo`
 * has just made are not in either file; they use the demo's settings.
 */
export function readVersion(env: Record<string, string | undefined>): Version {
  const isReal = env.POLICY_CONTRACT_ID === real.contracts.policy.id;
  const url = env.OTHER_VERSION_URL;
  return {
    gapSecs: (isReal ? real : demo).config.min_gap_secs,
    name: isReal ? NAMES.real : NAMES.demo,
    ...(url && { other: { name: isReal ? NAMES.demo : NAMES.real, url } }),
  };
}

/** How long this version waits between checks, next to the normal rule. */
export const gapNote = (gapSecs: number) =>
  gapSecs >= PRODUCT_GAP_SECS
    ? "24 hours between the two checks, the normal rule."
    : `Demo gap: ${gapSecs} seconds between the two checks; product rule: 24 hours.`;
