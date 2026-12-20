import { getChallenges, getStore } from "../../../../lib/server.ts";
import { sessionCookie, sessionFrom } from "../../../../lib/session.ts";
import { hostOf } from "../../../../lib/shop/visitor-limit.ts";
import {
  isSignedBy,
  signInMessage,
} from "../../../../lib/wallet/wallet-message.ts";

const MAX_BODY_LENGTH = 2_048;

/**
 * Signs a visitor in with their own Stellar wallet, if it has paid for or
 * protected something here before. It never opens the main shop.
 */
export async function POST(request: Request): Promise<Response> {
  const { address, challenge, signature } = parse(await request.text());
  if (!address || !challenge || !signature) {
    return failure("invalid_request", 400);
  }
  if (!getChallenges().take(challenge, Date.now() / 1_000)) {
    return failure("challenge_expired", 400);
  }
  const message = signInMessage(hostOf(request), challenge);
  if (!isSignedBy(address, message, signature)) {
    return failure("not_approved", 403);
  }
  const store = await getStore();
  // An own wallet is kept like a passkey with the account's address as ID and key.
  // Browsers choose the IDs of passkeys, so an ID alone proves nothing.
  const known = (await store.passkeys(address)).find(
    ({ publicKey }) => publicKey === address,
  );
  if (!known) return failure("unknown_wallet", 404);
  const here = sessionFrom(request.headers.get("cookie")) ?? "";
  const sessionId = await store.linkPasskey(known, here);
  return Response.json(
    { address },
    { headers: { "Set-Cookie": sessionCookie(sessionId) } },
  );
}

function parse(body: string): Record<string, string | undefined> {
  if (body.length > MAX_BODY_LENGTH) return {};
  try {
    const entries = Object.entries(Object(JSON.parse(body)));
    return Object.fromEntries(
      entries.filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

const failure = (error: string, status: number) =>
  Response.json({ error }, { status });
