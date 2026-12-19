export interface Config {
  token: string;
  port: number;
  proofsPerDay: number;
  usageFile: string;
}

/** Reads and checks the settings. Errors never repeat a secret. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const token = env.RECLAIM_ORG_TOKEN;
  if (!token) throw new Error("RECLAIM_ORG_TOKEN is not set");
  const usageFile = env.PROOF_USAGE_FILE;
  if (!usageFile) throw new Error("PROOF_USAGE_FILE is not set");
  return {
    token,
    usageFile,
    port: whole("PORT", env.PORT || "8090", 65_535),
    proofsPerDay: whole("PROOFS_PER_DAY", env.PROOFS_PER_DAY ?? "", 10_000),
  };
}

function whole(name: string, value: string, max: number): number {
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < 1 || number > max) {
    throw new Error(`${name} must be a whole number from 1 to ${max}`);
  }
  return number;
}
