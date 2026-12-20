import { Asset, type Keypair, Operation } from "@stellar/stellar-sdk";
import { ensureFunded, sendOperations } from "./network.ts";

/**
 * Makes an account ready to take payments in our test token, and gives it some.
 * An ordinary account must accept an asset first; passkey wallets need not.
 */
export async function giveTokens(
  issuer: Keypair,
  accounts: { key: Keypair; amount: string }[],
): Promise<string> {
  const asset = new Asset("tUSDC", issuer.publicKey());
  const keys = accounts.map(({ key }) => key);
  await Promise.all(
    [issuer, ...keys].map((key) => ensureFunded(key.publicKey())),
  );
  const [payer, ...others] = keys;
  if (!payer) throw new Error("nobody to give tokens to");
  const { hash } = await sendOperations(
    accounts.flatMap(({ amount, key }) => [
      Operation.changeTrust({ asset, source: key.publicKey() }),
      ...(Number(amount) > 0
        ? [
            Operation.payment({
              asset,
              amount,
              destination: key.publicKey(),
              source: issuer.publicKey(),
            }),
          ]
        : []),
    ]),
    [payer, ...others, issuer],
  );
  return hash;
}
