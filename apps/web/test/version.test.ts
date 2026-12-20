import assert from "node:assert/strict";
import { test } from "node:test";
import demo from "../../../deploy/testnet.json" with { type: "json" };
import real from "../../../deploy/testnet-24h.json" with { type: "json" };
import { gapNote, readVersion } from "../lib/version.ts";

const REAL = { POLICY_CONTRACT_ID: real.contracts.policy.id };

test("a store names the wait that its contracts enforce", () => {
  assert.equal(readVersion({}).gapSecs, demo.config.min_gap_secs);
  assert.equal(readVersion({}).name, "60-second demo");
  assert.equal(readVersion(REAL).gapSecs, 86_400);
  assert.equal(readVersion(REAL).name, "24-hour version");
});

test("contracts of a local demo use the demo's settings", () => {
  const local = { POLICY_CONTRACT_ID: demo.contracts.claim.id };
  assert.equal(readVersion(local).gapSecs, 60);
});

test("the other version is linked only where its address is set", () => {
  assert.equal(readVersion({}).other, undefined);
  const url = "https://example.test";
  assert.deepEqual(readVersion({ OTHER_VERSION_URL: url }).other, {
    name: "24-hour version",
    url,
  });
  assert.deepEqual(readVersion({ ...REAL, OTHER_VERSION_URL: url }).other, {
    name: "60-second demo",
    url,
  });
});

test("the demo always says what the normal rule is", () => {
  assert.equal(
    gapNote(60),
    "Demo gap: 60 seconds between the two checks; product rule: 24 hours.",
  );
  assert.match(gapNote(86_400), /normal rule/);
});
