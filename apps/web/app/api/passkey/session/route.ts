import {
  getChallenges,
  getOwnerAccess,
  getStore,
} from "../../../../lib/server.ts";
import { sessionCookie, sessionFrom } from "../../../../lib/session.ts";
import { hostOf } from "../../../../lib/shop/visitor-limit.ts";
import {
  type Assertion,
  challengeOf,
  isValidAssertion,
} from "../../../../lib/wallet/passkey.ts";

const MAX_BODY_LENGTH = 8_192;

/**
 * Signs a visitor in with a passkey that has protected something before. What
 * this browser bought until now moves to the same place.
 */
export async function POST(request: Request): Promise<Response> {
  const assertion = parse(await request.text());
  if (!assertion) return failure("invalid_request", 400);
  if (!getChallenges().take(challengeOf(assertion), Date.now() / 1_000)) {
    return failure("challenge_expired", 400);
  }
  const store = await getStore();
  const passkeys = await store.passkeys(assertion.credentialId);
  if (passkeys.length === 0) return failure("unknown_passkey", 404);
  const passkey = passkeys.find(({ publicKey }) =>
    isValidAssertion(assertion, publicKey, hostOf(request)),
  );
  if (!passkey) return failure("not_approved", 403);
  const here = sessionFrom(request.headers.get("cookie")) ?? "";
  const sessionId = await store.linkPasskey(passkey, here);
  const headers = new Headers({ "Set-Cookie": sessionCookie(sessionId) });
  const owner = getOwnerAccess().open(passkey.publicKey, Date.now() / 1_000);
  if (owner) headers.append("Set-Cookie", owner);
  return Response.json(passkey, { headers });
}

function parse(body: string): Assertion | undefined {
  if (body.length > MAX_BODY_LENGTH) return undefined;
  try {
    const { authenticatorData, clientData, credentialId, signature } =
      JSON.parse(body);
    const assertion = {
      authenticatorData,
      clientData,
      credentialId,
      signature,
    };
    const areTexts = Object.values(assertion).every(
      (value) => typeof value === "string",
    );
    return areTexts ? assertion : undefined;
  } catch {
    return undefined;
  }
}

const failure = (error: string, status: number) =>
  Response.json({ error }, { status });
