import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, MuxedAccount, scValToNative } from "@stellar/stellar-sdk";
import { payTo, transferApproval } from "../src/transfer.ts";

const SHOP = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1));
const PAYER = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(2));
const TOKEN = "CAA76TVVXJETBGI43UUGGNEEBJNUJAEAZOI33SNMGDWBB6S44NCUUWG6";

test("a payment's address is the shop's account and the payment's number", () => {
  const shop = SHOP.publicKey();
  const address = payTo(shop, `${"ff".repeat(8)}${"00".repeat(24)}`);
  const muxed = MuxedAccount.fromAddress(address, "0");
  assert.equal(muxed.baseAccount().accountId(), shop);
  assert.equal(muxed.id(), "18446744073709551615");
  assert.notEqual(payTo(shop, "01".repeat(32)), payTo(shop, "02".repeat(32)));
});

test("the approval is for one transfer, and for nothing else", () => {
  const to = payTo(SHOP.publicKey(), "ab".repeat(32));
  const transfer = { token: TOKEN, to, stroops: 80_000_000n };
  const entry = transferApproval(transfer, PAYER.publicKey());
  const { function: called, subInvocations } = entry.rootInvocation;
  assert(called.type === "sorobanAuthorizedFunctionTypeContractFn");
  assert.equal(called.contractFn.functionName.toString(), "transfer");
  assert.deepEqual(called.contractFn.args.map(scValToNative), [
    PAYER.publicKey(),
    to,
    80_000_000n,
  ]);
  assert.equal(subInvocations.length, 0);
});
