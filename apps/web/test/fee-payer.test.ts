import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, Keypair, xdr } from "@stellar/stellar-sdk";
import { parseRelayRequest } from "../lib/payments/fee-payer.ts";
import { CallRefused } from "../lib/payments/sender.ts";
import { WALLET_WASM_HASH } from "../lib/wallet/wallet-config.ts";

const POLICY = "CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG";
const POOL = "CCASNRY3QO446IRPEPARSJ6GJ6ICLMD2FWYR7Z62P4XTOBY4QI4NYVNA";
const SHOPPER = Address.fromString(Keypair.random().publicKey()).toScAddress();

const callArgs = (contract: string, name: string) =>
  new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(contract).toScAddress(),
    functionName: name,
    args: [],
  });
const call = (contract: string, name: string) =>
  xdr.HostFunction.hostFunctionTypeInvokeContract(callArgs(contract, name));
const creation = (wasmHash: string) =>
  xdr.HostFunction.hostFunctionTypeCreateContractV2(
    new xdr.CreateContractArgsV2({
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: SHOPPER,
          salt: new Uint8Array(32),
        }),
      ),
      executable: xdr.ContractExecutable.contractExecutableWasm(
        Buffer.from(wasmHash, "hex"),
      ),
      constructorArgs: [],
    }),
  );
const entry = (credentials: xdr.SorobanCredentials) =>
  new xdr.SorobanAuthorizationEntry({
    credentials,
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function:
        xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          callArgs(POLICY, "create_policy"),
        ),
      subInvocations: [],
    }),
  });
const SHOPPER_ENTRY = entry(
  xdr.SorobanCredentials.sorobanCredentialsAddress(
    new xdr.SorobanAddressCredentials({
      address: SHOPPER,
      nonce: 1n,
      signatureExpirationLedger: 1,
      signature: xdr.ScVal.scvVoid(),
    }),
  ),
);
const OUR_ENTRY = entry(
  xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
);
const body = (func: xdr.HostFunction, auth = [SHOPPER_ENTRY]) =>
  JSON.stringify({
    func: func.toXdr("base64"),
    auth: auth.map((item) => item.toXdr("base64")),
  });
const refuses = (text: string) =>
  assert.throws(() => parseRelayRequest(text, POLICY), CallRefused);

test("pays for creating a wallet and protecting a purchase", () => {
  for (const func of [
    call(POLICY, "create_policy"),
    creation(WALLET_WASM_HASH),
  ]) {
    const parsed = parseRelayRequest(body(func), POLICY);
    assert.equal(parsed.func.toXdr("base64"), func.toXdr("base64"));
    assert.equal(parsed.auth.length, 1);
  }
});

test("pays for nothing else", () => {
  refuses(body(call(POLICY, "expire")));
  refuses(body(call(POOL, "create_policy")));
  refuses(body(creation("00".repeat(32))));
});

test("never approves a call with its own account", () => {
  const func = call(POLICY, "create_policy");
  refuses(body(func, [OUR_ENTRY]));
  refuses(body(func, [SHOPPER_ENTRY, OUR_ENTRY]));
  refuses(body(func, []));
});

test("refuses a body that it cannot read", () => {
  for (const text of ["", "{}", "null", '{"func":"AAAA","auth":[]}']) {
    refuses(text);
  }
});
