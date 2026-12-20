const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/**
 * Checks a service address from the settings and returns its origin. Plain HTTP
 * could be altered on the way, so it is allowed on this computer only.
 */
export function parseOrigin(name: string, value = ""): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const local = url?.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname);
  const originOnly = url?.href === `${url?.origin}/`;
  if (!url || !originOnly || !(url.protocol === "https:" || local)) {
    throw new Error(`${name} must be an https address without a path`);
  }
  return url.origin;
}

export function parsePort(name: string, value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be between 1 and 65535`);
  }
  return port;
}
