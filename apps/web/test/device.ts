import { createHash, generateKeyPairSync, sign } from "node:crypto";
import type { Assertion } from "../lib/wallet/passkey.ts";

export const HOST = "shop.example";
export const base64 = (bytes: Buffer | string) =>
  Buffer.from(bytes).toString("base64url");

export const WALLET = {
  contractId: `C${"A".repeat(55)}`,
  birthWasmHash: "a".repeat(64),
  creationTransactionHash: "b".repeat(64),
  creationLedger: 5,
  birthConstructorArgsHash: "c".repeat(64),
};

/** Signs as a device would, with one part changed where a test says so. */
export function device() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const { x = "", y = "" } = publicKey.export({ format: "jwk" });
  const point = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(x, "base64url"),
    Buffer.from(y, "base64url"),
  ]);
  const approve = ({
    type = "webauthn.get",
    challenge = "abc",
    origin = `https://${HOST}`,
    site = HOST,
    flags = 0b101,
    form = "der" as "der" | "ieee-p1363",
  } = {}): Assertion => {
    const client = JSON.stringify({ type, challenge, origin });
    const data = Buffer.concat([
      createHash("sha256").update(site).digest(),
      Buffer.from([flags, 0, 0, 0, 0]),
    ]);
    const signed = Buffer.concat([
      data,
      createHash("sha256").update(client).digest(),
    ]);
    return {
      credentialId: "id",
      authenticatorData: base64(data),
      clientData: base64(client),
      signature: base64(
        sign("sha256", signed, { key: privateKey, dsaEncoding: form }),
      ),
    };
  };
  return { approve, publicKey: base64(point) };
}
