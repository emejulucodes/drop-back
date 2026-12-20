import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Assertion,
  Challenges,
  challengeOf,
  isValidAssertion,
  parseWallet,
} from "../lib/wallet/passkey.ts";
import { base64, device, HOST, WALLET } from "./device.ts";

test("a passkey's own approval on our site is accepted", () => {
  const { approve, publicKey } = device();
  const assertion = approve({ challenge: "xyz" });
  assert.equal(isValidAssertion(assertion, publicKey, HOST), true);
  assert.equal(challengeOf(assertion), "xyz");
  const local = approve({
    origin: "http://localhost:3200",
    site: "localhost",
  });
  assert.equal(isValidAssertion(local, publicKey, "localhost:3200"), true);
});

test("an approval for anything else is refused", () => {
  const { approve, publicKey } = device();
  const refused = (assertion: Assertion, key = publicKey) =>
    assert.equal(isValidAssertion(assertion, key, HOST), false);
  refused(approve(), device().publicKey);
  refused(approve({ origin: "https://copy.example" }));
  refused(approve({ origin: `http://${HOST}` }));
  refused(approve({ site: "copy.example" }));
  refused(approve({ type: "webauthn.create" }));
  refused(approve({ flags: 0b001 })); // nobody proved who they are
  refused({ ...approve(), clientData: approve({ challenge: "b" }).clientData });
  refused({ ...approve(), signature: "" });
  refused({ ...approve(), authenticatorData: "" });
  refused({ ...approve(), clientData: base64("not JSON") });
  refused(approve(), "");
});

test("a challenge works once, and for 5 minutes", () => {
  const challenges = new Challenges();
  const first = challenges.issue(1_000);
  assert.equal(challenges.take(first, 1_299), true);
  assert.equal(challenges.take(first, 1_299), false);
  const second = challenges.issue(1_000);
  assert.equal(challenges.take(second, 1_300), false);
  assert.equal(challenges.take("invented", 1_000), false);
  assert.notEqual(first, second);
});

test("a wallet is kept only if every part has its right form", () => {
  const wallet = WALLET;
  assert.deepEqual(parseWallet({ ...wallet, extra: "x" }), wallet);
  for (const wrong of [
    undefined,
    "text",
    { ...wallet, contractId: "G" },
    { ...wallet, birthWasmHash: 7 },
    { ...wallet, creationLedger: "5" },
    { ...wallet, birthConstructorArgsHash: undefined },
  ]) {
    assert.equal(parseWallet(wrong), undefined);
  }
});
