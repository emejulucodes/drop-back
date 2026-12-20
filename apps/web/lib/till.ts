import { payTo, type Transfer, transferCall } from "@dropback/shared/transfer";
import { xdr } from "@stellar/stellar-sdk";
import type { Payment } from "./repository.ts";
import { toStroops } from "./rules.ts";
import type { OnSigned, Sender } from "./sender.ts";

/**
 * The shop's own account. Shoppers pay into it, and it gives new wallets their
 * test money. It has no role in any contract.
 */
export class Till {
  readonly #sender: Sender;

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

  give(transfer: Transfer, onSigned: OnSigned): Promise<string> {
    const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
      transferCall(transfer, this.#sender.address),
    );
    return this.#sender.send(func, [], onSigned);
  }
}
