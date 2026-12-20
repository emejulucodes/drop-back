import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import { computeEntryAuthDigest } from "smart-account-kit";
import {
  type Assertion,
  challengeOf,
  isValidAssertion,
  type Passkey,
  parseWallet,
} from "./passkey.ts";
import { WEBAUTHN_VERIFIER } from "./wallet-config.ts";

const PUBLIC_KEY_BYTES = 65;

interface Site {
  policyContractId: string;
  networkPassphrase: string;
  /** The host that the browser asked for. */
  host: string;
}

/**
 * The order that a relayed call protects, and the passkey that approved it.
 * `undefined` for any other call, and for a signature that is not valid.
 *
 * The network's word is not enough here. A wallet is a contract, and anyone can
 * write one that accepts a stranger's public key without a signature. So this
 * checks the passkey's own signature, over exactly this approval.
 */
export function readApproval(
  body: string,
  { host, networkPassphrase, policyContractId }: Site,
): { orderId: string; passkey: Passkey } | undefined {
  const { auth, wallet: sent } = JSON.parse(body);
  const wallet = parseWallet(sent);
  if (!wallet) return undefined;
  const text = String(auth[0]);
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(text, "base64");
  const { credentials, rootInvocation } = entry;
  const called = rootInvocation.function;
  if (
    credentials.type !== "sorobanCredentialsAddress" &&
    credentials.type !== "sorobanCredentialsAddressV2"
  ) {
    return undefined;
  }
  const { address, signature, signatureExpirationLedger } =
    credentials.type === "sorobanCredentialsAddress"
      ? credentials.address
      : credentials.addressV2;
  if (
    called.type !== "sorobanAuthorizedFunctionTypeContractFn" ||
    signature.type !== "scvMap" ||
    Address.fromScAddress(address).toString() !== wallet.contractId
  ) {
    return undefined;
  }
  const { args, contractAddress, functionName } = called.contractFn;
  if (
    Address.fromScAddress(contractAddress).toString() !== policyContractId ||
    functionName.toString() !== "create_policy" ||
    !args[0]
  ) {
    return undefined;
  }
  const field = (name: string) =>
    signature.map?.find(
      ({ key }) => key.type === "scvSymbol" && key.sym.toString() === name,
    )?.val;
  const rules = field("context_rule_ids");
  const signers = field("signers");
  const [signer, ...others] =
    signers?.type === "scvMap" ? (signers.map ?? []) : [];
  if (!rules || !signer || others.length > 0) return undefined;
  const [kind, verifier, key] = scValToNative(signer.key);
  if (kind !== "External" || verifier !== WEBAUTHN_VERIFIER) return undefined;

  const keyData = Buffer.from(key);
  const passkey = {
    credentialId: keyData.subarray(PUBLIC_KEY_BYTES).toString("base64url"),
    publicKey: keyData.subarray(0, PUBLIC_KEY_BYTES).toString("base64url"),
    wallet,
  };
  const proof = scValToNative(
    xdr.ScVal.fromXdr(Buffer.from(scValToNative(signer.val))),
  );
  const base64 = (bytes: Uint8Array) =>
    Buffer.from(bytes).toString("base64url");
  const assertion: Assertion = {
    credentialId: passkey.credentialId,
    authenticatorData: base64(proof.authenticator_data),
    clientData: base64(proof.client_data),
    signature: base64(proof.signature),
  };
  const { authDigest } = computeEntryAuthDigest(
    networkPassphrase,
    text, // the library reads it with its own copy of the Stellar library
    signatureExpirationLedger,
    scValToNative(rules),
    "preimage-v1", // how our wallets' code, WALLET_WASM_HASH, does it
  );
  const isApproved =
    challengeOf(assertion) === base64(authDigest) &&
    isValidAssertion(assertion, passkey.publicKey, host, "ieee-p1363");
  if (!isApproved) return undefined;
  const { order_id } = scValToNative(args[0]);
  return { orderId: Buffer.from(order_id).toString("hex"), passkey };
}
