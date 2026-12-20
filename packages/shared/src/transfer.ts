import {
  Account,
  Address,
  MuxedAccount,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";

/** A payment in the pool's token. */
export interface Transfer {
  /** The token's contract. */
  token: string;
  /** The shop's account together with the payment's number: an M-address. */
  to: string;
  stroops: bigint;
}

/**
 * The shop's address for one payment. The number becomes part of what the
 * shopper signs, and everybody can read it in the transfer on the network.
 */
export function payTo(shopAccount: string, paymentId: string): string {
  const number = BigInt(`0x${paymentId.slice(0, 16)}`);
  const account = new Account(shopAccount, "0");
  return new MuxedAccount(account, String(number)).accountId();
}

export function transferCall(
  { stroops, to, token }: Transfer,
  from: string,
): xdr.InvokeContractArgs {
  return new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(token).toScAddress(),
    functionName: "transfer",
    args: [
      Address.fromString(from).toScVal(),
      Address.fromString(to).toScVal(),
      nativeToScVal(stroops, { type: "i128" }),
    ],
  });
}

/** What the payer has to sign. Nothing else can be done with the signature. */
export function transferApproval(
  transfer: Transfer,
  from: string,
): xdr.SorobanAuthorizationEntry {
  const random = crypto.getRandomValues(new BigInt64Array(1));
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(from).toScAddress(),
        nonce: random[0] ?? 0n,
        signatureExpirationLedger: 0, // set when it is signed
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function:
        xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          transferCall(transfer, from),
        ),
      subInvocations: [],
    }),
  });
}
