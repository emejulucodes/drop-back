import { payTo, type Transfer, transferCall } from "@dropback/shared/transfer";
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import type { Payment } from "./repository.ts";
import { toStroops } from "./rules.ts";
import type { OnSigned, Outcome, Sender } from "./sender.ts";

/**
 * The shop's own account. Shoppers pay into it. It pays the commissions, and gives
 * new wallets their test money. It has no role in any contract.
 */
export class Till {
  readonly #sender: Sender;

  get address(): string {
    return this.#sender.address;
  }

  constructor(sender: Sender) {
    this.#sender = sender;
  }

  /** What the shopper has to pay, and where. */
  bill({ id, totalCents }: Payment, token: string): Transfer {
    return {
      token,
      to: payTo(this.#sender.address, id),
      stroops: toStroops(totalCents),
    };
  }

  /** Pays into DropBack's pool. Only the shop's own account can approve it. */
  contribute(
    pool: string,
    stroops: bigint,
    onSigned: OnSigned,
  ): Promise<string> {
    const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
      new xdr.InvokeContractArgs({
        contractAddress: Address.fromString(pool).toScAddress(),
        functionName: "contribute",
        args: [
          Address.fromString(this.#sender.address).toScVal(),
          nativeToScVal(stroops, { type: "i128" }),
        ],
      }),
    );
    return this.#sender.send(func, [], onSigned);
  }

  give(transfer: Transfer, onSigned: OnSigned): Promise<string> {
    const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
      transferCall(transfer, this.#sender.address),
    );
    return this.#sender.send(func, [], onSigned);
  }

  outcome(hash: string, validUntil: number): Promise<Outcome> {
    return this.#sender.outcome(hash, validUntil);
  }
}
