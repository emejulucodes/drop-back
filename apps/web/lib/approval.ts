import {
  Address,
  buildAuthorizationEntryPreimage,
  hash,
  inspectAuthEntry,
  Keypair,
  StrKey,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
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
  networkPassphrase: string;
  /** The host that the browser asked for. */
  host: string;
}

/** A contract call, and the passkey or own wallet that approved it. */
export interface Approval {
  contractId: string;
  name: string;
  args: unknown[];
  passkey: Passkey;
}

/**
 * Reads a call that a shopper approved. For a passkey, `sent` is the wallet as its
 * browser describes it. `undefined` for a signature that is not valid.
 *
 * The network's word is not enough here. A wallet is a contract, and anyone can
 * write one that accepts a stranger's public key without a signature. So this
 * checks the passkey's own signature, over exactly this approval.
 */
export function readApproval(
  text: string,
  sent: unknown,
  { host, networkPassphrase }: Site,
): Approval | undefined {
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(text, "base64");
  const own = readOwnWallet(entry, networkPassphrase);
  if (own) return own;
  const wallet = parseWallet(sent);
  if (!wallet) return undefined;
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
  return { ...readCall(called.contractFn), passkey };
}

/**
 * An approval from a shopper's own Stellar wallet. Its address is its public key,
 * so it can be checked without asking anybody. Wallets with several keys still
 * work; they just cannot open their orders in another browser.
 */
function readOwnWallet(
  entry: xdr.SorobanAuthorizationEntry,
  networkPassphrase: string,
): Approval | undefined {
  const { address, signatureExpirationLedger, signers } =
    inspectAuthEntry(entry);
  const called = entry.rootInvocation.function;
  const [signed, ...others] = signers[0]?.signatures ?? [];
  if (
    !address ||
    !StrKey.isValidEd25519PublicKey(address) ||
    signers.length !== 1 ||
    signed?.publicKey !== address ||
    others.length > 0 ||
    called.type !== "sorobanAuthorizedFunctionTypeContractFn"
  ) {
    return undefined;
  }
  const payload = buildAuthorizationEntryPreimage(
    entry,
    signatureExpirationLedger ?? 0,
    networkPassphrase,
  ).toXdr();
  const key = Keypair.fromPublicKey(address);
  if (!key.verify(hash(payload), signed.signature)) return undefined;
  return {
    ...readCall(called.contractFn),
    passkey: {
      credentialId: address,
      publicKey: address,
      wallet: { contractId: address },
    },
  };
}

const readCall = ({
  args,
  contractAddress,
  functionName,
}: xdr.InvokeContractArgs) => ({
  contractId: Address.fromScAddress(contractAddress).toString(),
  name: functionName.toString(),
  args: args.map((value) => scValToNative(value)),
});

/** The order that this call protects. */
export function protectedOrder(
  { args, contractId, name }: Approval,
  policyContractId: string,
): string | undefined {
  const { order_id } = Object(args[0]);
  return contractId === policyContractId &&
    name === "create_policy" &&
    order_id instanceof Uint8Array
    ? Buffer.from(order_id).toString("hex")
    : undefined;
}
