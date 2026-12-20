import { type Transfer, transferCall } from "@dropback/shared/transfer";
import { Address, xdr } from "@stellar/stellar-sdk";
import { WALLET_WASM_HASH } from "../wallet/wallet-config.ts";
import {
  CallRefused,
  type OnSigned,
  type Outcome,
  type Sender,
} from "./sender.ts";

interface RelayRequest {
  func: xdr.HostFunction;
  auth: xdr.SorobanAuthorizationEntry[];
}

/**
 * Reads a wallet's request, and refuses everything except creating a passkey
 * wallet and protecting a purchase.
 */
export function parseRelayRequest(
  body: string,
  policyContractId: string,
): RelayRequest {
  const { func, auth } = decode(body);
  if (!isWalletCreation(func) && !isProtection(func, policyContractId)) {
    throw new CallRefused("this store does not pay for that call");
  }
  // Such an entry would be approved by our own account, because it is the one
  // that sends the transaction.
  const ours = "sorobanCredentialsSourceAccount";
  const [entry, ...others] = auth;
  if (!entry || others.length > 0 || entry.credentials.type === ours) {
    throw new CallRefused("one signature from the caller's wallet is needed");
  }
  return { func, auth };
}

function decode(body: string): RelayRequest {
  try {
    const { func, auth } = JSON.parse(body);
    return {
      func: xdr.HostFunction.fromXdr(func, "base64"),
      auth: auth.map((entry: string) =>
        xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64"),
      ),
    };
  } catch {
    throw new CallRefused("expected { func, auth } in base64 XDR");
  }
}

function isWalletCreation(func: xdr.HostFunction): boolean {
  if (func.type !== "hostFunctionTypeCreateContractV2") return false;
  const { executable } = func.createContractV2;
  return (
    executable.type === "contractExecutableWasm" &&
    Buffer.from(executable.wasmHash.value).toString("hex") === WALLET_WASM_HASH
  );
}

function isProtection(func: xdr.HostFunction, policyContractId: string) {
  if (func.type !== "hostFunctionTypeInvokeContract") return false;
  const { contractAddress, functionName } = func.invokeContract;
  return (
    Address.fromScAddress(contractAddress).toString() === policyContractId &&
    functionName.toString() === "create_policy"
  );
}

/**
 * Sends shoppers' transactions and pays the network fee, so that they need no
 * XLM. Its account has no role in any contract.
 */
export class FeePayer {
  readonly #sender: Sender;
  readonly #policyContractId: string;

  constructor(sender: Sender, policyContractId: string) {
    this.#sender = sender;
    this.#policyContractId = policyContractId;
  }

  /**
   * Sends a wallet's request, and returns the hash of a transaction that
   * succeeded.
   *
   * It takes the text, not parsed XDR: a production build gives pages and routes
   * their own copies of the Stellar library, which refuse each other's objects.
   */
  async send(body: string): Promise<string> {
    const { auth, func } = parseRelayRequest(body, this.#policyContractId);
    return this.#sender.send(func, auth);
  }

  /** Sends a payment that its payer has approved. The shop sets the amount. */
  async pay(transfer: Transfer, approval: string, onSigned: OnSigned) {
    const entry = decodeApproval(approval);
    const { credentials } = entry;
    if (
      credentials.type !== "sorobanCredentialsAddress" &&
      credentials.type !== "sorobanCredentialsAddressV2"
    ) {
      throw new CallRefused("a signature from the payer is needed");
    }
    const { address } =
      credentials.type === "sorobanCredentialsAddress"
        ? credentials.address
        : credentials.addressV2;
    const from = Address.fromScAddress(address).toString();
    const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
      transferCall(transfer, from),
    );
    return this.#sender.send(func, [entry], onSigned);
  }

  outcome(hash: string, validUntil: number): Promise<Outcome> {
    return this.#sender.outcome(hash, validUntil);
  }
}

function decodeApproval(text: string): xdr.SorobanAuthorizationEntry {
  try {
    return xdr.SorobanAuthorizationEntry.fromXdr(text, "base64");
  } catch {
    throw new CallRefused("expected an authorization entry in base64 XDR");
  }
}
