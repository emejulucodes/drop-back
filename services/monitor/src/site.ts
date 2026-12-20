import type { Problems } from "./monitor.ts";

const TIMEOUT_MS = 25_000;

/**
 * Asks a site through its public address, as a visitor would, so the web server
 * and the certificate are checked as well.
 */
export async function lookAt(site: string): Promise<Problems> {
  try {
    const response = await fetch(`${site}/api/health`, {
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer: unknown = await response.json().catch(() => undefined);
    const { checks } = Object(answer);
    if (!Array.isArray(checks)) {
      throw new Error(`it answered ${response.status} without its checks`);
    }
    return new Map(
      checks
        .filter(({ state }) => state === "broken" || state === "low")
        .map(({ name, text }) => [String(name), String(text)]),
    );
  } catch (error) {
    const { cause, message } = error as Error;
    const reason = cause instanceof Error ? cause.message : message;
    return new Map([["The website", `It does not answer: ${reason}`]]);
  }
}
