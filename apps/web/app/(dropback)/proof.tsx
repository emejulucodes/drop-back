import { explorer, formatMoment, formatUsd } from "../../lib/format.ts";
import type { ProtectionView } from "../../lib/protection-view.ts";
import styles from "./dropback.module.css";

/** Everything a doubtful reader can check, behind one plain button. */
export function Proof({ view }: { view: ProtectionView }) {
  const { contracts, first, protection, second, token } = view;
  const { payout } = protection;
  const records = [
    { what: "Purchase protected", at: protection.createdAt, tx: protection.tx },
    ...[first, second].map((check, index) => ({
      what: `${index === 0 ? "First" : "Second"} check${
        check?.priceCents === undefined
          ? ""
          : `: ${formatUsd(check.priceCents)}`
      }`,
      at: check?.at,
      tx: check?.tx,
    })),
    { what: "Money sent", at: payout?.paidAt, tx: payout?.tx },
  ];
  return (
    <details className={styles.proof}>
      <summary>See the proof</summary>
      <p>
        Each step is a public record on the Stellar test network. Nobody can
        change it, and that includes us. Stellar does clear the whole test
        network from time to time.
      </p>
      <ul className={styles.records}>
        {records.map(({ at, tx, what }) =>
          tx && at ? (
            <li key={what}>
              <span>{what}</span>
              <span>{formatMoment(at)}</span>
              <a href={explorer("tx", tx)} rel="noreferrer" target="_blank">
                Open record<span className="spoken">: {what}</span>
              </a>
            </li>
          ) : null,
        )}
      </ul>
      <p>
        A check counts only if two of three watchers read the same price and
        sign it. They run on three servers, and each key is held by a different
        member of our team. Ours also sends an AI agent to{" "}
        <a href={`/listings/${protection.listingId}`}>this public page</a>, and
        signs only if the agent finds the same price there. Payouts are in{" "}
        {token}, our test money.
      </p>
      <p>
        Protection number {String(protection.policyId)}, held by{" "}
        <a
          href={explorer("contract", contracts.policy ?? "")}
          rel="noreferrer"
          target="_blank"
        >
          this contract
        </a>
        .
      </p>
    </details>
  );
}
