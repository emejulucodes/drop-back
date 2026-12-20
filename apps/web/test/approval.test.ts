import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, Networks, StrKey, xdr } from "@stellar/stellar-sdk";
import { computeEntryAuthDigest } from "smart-account-kit";
import { protectedOrder, readApproval } from "../lib/wallet/approval.ts";
import { WEBAUTHN_VERIFIER } from "../lib/wallet/wallet-config.ts";
import { device, HOST, WALLET as PARTS } from "./device.ts";

const POLICY = "CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG";
const ORDER = "0f".repeat(32);
const SITE = {
  networkPassphrase: Networks.TESTNET as string,
  host: HOST,
};
const address = (byte: number) => StrKey.encodeContract(Buffer.alloc(32, byte));
const WALLET = { ...PARTS, contractId: address(1) };

const { scvAddress, scvBytes, scvMap, scvSymbol, scvU32, scvVec } = xdr.ScVal;
const struct = (fields: Record<string, xdr.ScVal>) =>
  scvMap(
    Object.entries(fields).map(
      ([key, val]) => new xdr.ScMapEntry({ key: scvSymbol(key), val }),
    ),
  );
const bytes = (text: string) => scvBytes(Buffer.from(text, "base64url"));
const contract = (id: string) => Address.fromString(id).toScAddress();

/** The order that a request protects, as the relay route finds it. */
function read(body: string, site = SITE) {
  const { auth, wallet } = JSON.parse(body);
  const approval = readApproval(auth[0], wallet, site);
  const orderId = approval && protectedOrder(approval, POLICY);
  return orderId && { orderId, passkey: approval.passkey };
}

/** What a browser sends to protect an order, with one part changed. */
function request({
  approver = device(),
  signer,
  verifier = WEBAUTHN_VERIFIER,
  policy = POLICY,
  name = "create_policy",
  signedOrderId = ORDER,
  wallet = WALLET,
}: {
  approver?: ReturnType<typeof device>;
  signer?: ReturnType<typeof device>;
  verifier?: string;
  policy?: string;
  name?: string;
  signedOrderId?: string;
  wallet?: object | null;
} = {}) {
  const entry = (order: string, signature: xdr.ScVal) =>
    new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
        new xdr.SorobanAddressCredentials({
          address: contract(WALLET.contractId),
          nonce: 7n,
          signatureExpirationLedger: 100,
          signature,
        }),
      ),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function:
          xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
            new xdr.InvokeContractArgs({
              contractAddress: contract(policy),
              functionName: name,
              args: [struct({ order_id: scvBytes(Buffer.from(order, "hex")) })],
            }),
          ),
        subInvocations: [],
      }),
    });
  const { authDigest } = computeEntryAuthDigest(
    Networks.TESTNET,
    entry(signedOrderId, xdr.ScVal.scvVoid()).toXdr("base64"),
    100,
    [0],
    "preimage-v1",
  );
  const { authenticatorData, clientData, signature } = (
    signer ?? approver
  ).approve({
    challenge: Buffer.from(authDigest).toString("base64url"),
    form: "ieee-p1363",
  });
  const key = scvVec([
    scvSymbol("External"),
    scvAddress(contract(verifier)),
    scvBytes(
      Buffer.concat([
        Buffer.from(approver.publicKey, "base64url"),
        Buffer.from("credential"),
      ]),
    ),
  ]);
  const proof = struct({
    authenticator_data: bytes(authenticatorData),
    client_data: bytes(clientData),
    signature: bytes(signature),
  });
  const payload = struct({
    context_rule_ids: scvVec([scvU32(0)]),
    signers: scvMap([
      new xdr.ScMapEntry({ key, val: scvBytes(proof.toXdr()) }),
    ]),
  });
  return JSON.stringify({
    auth: [entry(ORDER, payload).toXdr("base64")],
    wallet,
  });
}

test("a protection names its order and the passkey that approved it", () => {
  const approver = device();
  assert.deepEqual(read(request({ approver })), {
    orderId: ORDER,
    passkey: {
      credentialId: Buffer.from("credential").toString("base64url"),
      publicKey: approver.publicKey,
      wallet: WALLET,
    },
  });
});

test("nobody can pass off another person's passkey as their own", () => {
  const refused = (body: string, site = SITE) =>
    assert.equal(read(body, site), undefined);
  // The network would accept these from a wallet that its owner wrote.
  refused(request({ signer: device() }));
  refused(request({ verifier: address(2) }));
  // A real signature is public, but it is for one order only.
  refused(request({ signedOrderId: "1e".repeat(32) }));
  refused(request(), { ...SITE, host: "copy.example" });
  refused(request(), { ...SITE, networkPassphrase: Networks.PUBLIC });
});

test("only a protection by the wallet itself counts", () => {
  const refused = (body: string) => assert.equal(read(body), undefined);
  refused(request({ policy: address(3) }));
  refused(request({ name: "expire" }));
  refused(request({ wallet: null }));
  refused(request({ wallet: { ...WALLET, contractId: address(4) } }));
});
