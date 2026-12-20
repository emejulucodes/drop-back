const NAME = "dropback_session";
const MAX_AGE_SECS = 60 * 86_400; // longer than the 30-day protection period

/** The visitor's session ID, from a request's `Cookie` header. */
export function sessionFrom(cookieHeader: string | null): string | undefined {
  const value = cookieHeader
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === NAME)?.[1];
  return value && /^[0-9a-f]{64}$/.test(value) ? value : undefined;
}

/**
 * Pages of other sites cannot send this cookie with a form, because of
 * SameSite, and scripts cannot read it.
 */
export function sessionCookie(sessionId: string): string {
  return cookie(sessionId, MAX_AGE_SECS);
}

/** Makes the browser forget its session. */
export const endedSessionCookie = () => cookie("", 0);

function cookie(value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${NAME}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}
