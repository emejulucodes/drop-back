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

/** 82 becomes "1 min 22 s". */
export function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes > 0 ? `${minutes} min ` : ""}${seconds % 60} s`;
}

export const explorer = (kind: "tx" | "contract", id: string) =>
  `https://stellar.expert/explorer/testnet/${kind}/${id}`;

/** "19 December, 21:04 UTC", or with the year for days further away. */
export function formatMoment(unixSeconds: number, year = false): string {
  const text = new Date(unixSeconds * 1_000).toLocaleString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    ...(year
      ? { year: "numeric" }
      : { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
  });
  return year ? text : `${text.replace(" at ", ", ")} UTC`;
}

/** "4 minutes ago", for something that happened `seconds` ago. */
export function formatAgo(seconds: number): string {
  const steps = [
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
  ] as const;
  for (const [size, unit] of steps) {
    const count = Math.floor(seconds / size);
    if (count >= 1) return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
  }
  return "just now";
}
