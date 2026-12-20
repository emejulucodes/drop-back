import {
  hash,
  Keypair,
  Networks,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import type { Chrome } from "./chrome.ts";

type Request = Record<string, string>;

/**
 * SIMULATED: answers a page as the Varial extension does, with a throwaway
 * testnet account. The page uses the real library. It approves everything,
 * except the request after `declineNext`.
 */
export class SimulatedWallet {
  readonly key = Keypair.random();
  /** What the page asked for, in order. */
  readonly asked: string[] = [];
  passphrase: string = Networks.TESTNET;
  declineNext = false;

  async install(chrome: Chrome): Promise<void> {
    await chrome.listen("simulatedWallet", async (text) => {
      const { messageId, ...request } = JSON.parse(text);
      const answer = {
        source: "FREIGHTER_EXTERNAL_MSG_RESPONSE",
        messagedId: messageId, // the extension spells it like this
        ...this.#answer(request),
      };
      await chrome.evaluate(
        `window.postMessage(${JSON.stringify(answer)}, location.origin)`,
      );
    });
    await chrome.send("Page.enable");
    await chrome.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.addEventListener("message", ({ data }) => {
        if (data?.source === "FREIGHTER_EXTERNAL_MSG_REQUEST") {
          simulatedWallet(JSON.stringify(data));
        }
      })`,
    });
  }

  #answer(request: Request): object {
    const { type = "" } = request;
    const signerAddress = this.key.publicKey();
    this.asked.push(type);
    const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
    const isQuestion = type.startsWith("SUBMIT_");
    if (isQuestion && this.declineNext) {
      this.declineNext = false;
      const message = "The user rejected this request.";
      return { apiError: { code: -4, message } };
    }
    switch (type) {
      case "REQUEST_CONNECTION_STATUS":
        return { isConnected: true };
      case "REQUEST_ALLOWED_STATUS":
        return { isAllowed: true };
      case "REQUEST_ACCESS":
        return { publicKey: signerAddress };
      case "REQUEST_NETWORK_DETAILS":
        return {
          networkDetails: {
            network: "TESTNET",
            networkPassphrase: this.passphrase,
          },
        };
      case "SUBMIT_TRANSACTION": {
        const transaction = TransactionBuilder.fromXDR(
          request.transactionXdr ?? "",
          Networks.TESTNET,
        );
        transaction.sign(this.key);
        return { signedTransaction: transaction.toXDR(), signerAddress };
      }
      case "SUBMIT_AUTH_ENTRY": {
        const preimage = Buffer.from(request.entryXdr ?? "", "base64");
        const signedAuthEntry = base64(this.key.sign(hash(preimage)));
        return { signedAuthEntry, signerAddress };
      }
      case "SUBMIT_BLOB": {
        const text = `Stellar Signed Message:\n${request.blob}`;
        const payload = hash(new TextEncoder().encode(text));
        return { signedBlob: base64(this.key.sign(payload)), signerAddress };
      }
      default:
        return { apiError: { code: -1, message: `unknown request ${type}` } };
    }
  }
}
