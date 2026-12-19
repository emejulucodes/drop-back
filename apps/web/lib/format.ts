const STROOPS_PER_USDC = 10_000_000n;

export const formatUsd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Exact, with at least two decimals. */
export function formatUsdc(stroops: bigint): string {
  const whole = (stroops / STROOPS_PER_USDC).toLocaleString("en-US");
  const fraction = String(stroops % STROOPS_PER_USDC)
    .padStart(7, "0")
    .replace(/0{1,5}$/, "");
  return `${whole}.${fraction}`;
}

export const formatDuration = (seconds: number) =>
  seconds >= 3_600 ? `${seconds / 3_600} hours` : `${seconds} seconds`;

/** In UTC, so that everybody sees the same time. */
export const formatTime = (unixSeconds: number) =>
  `${new Date(unixSeconds * 1_000).toISOString().slice(0, 19).replace("T", " ")} UTC`;

export const explorer = (kind: "tx" | "contract", id: string) =>
  `https://stellar.expert/explorer/testnet/${kind}/${id}`;
