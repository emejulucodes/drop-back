import { connection } from "next/server";
import { formatDuration, formatUsdc } from "../../../lib/format.ts";
import { getChain } from "../../../lib/server.ts";
import { ExplorerLink } from "../../explorer-link.tsx";

const percent = (bps: number) => `${(bps / 100).toFixed(2)}%`;
const PROOFS: Record<string, string> = {
  Watchers:
    "Two of three keys must agree on the price. Each watcher reads the store's public price itself and signs what it saw. In this demo, our team runs the watchers on the same computer as the store, so they are not independent yet. The product needs three operators on separate servers.",
  ZkTls:
    "zkTLS proves what the store's server returned; we trust Reclaim's attestor signature for that.",
};

export default async function PoolPage() {
  await connection();
  const chain = await getChain();
  const pool = await chain.pool();
  const usdc = (stroops: bigint) => `${formatUsdc(stroops)} ${chain.token}`;
  const figures = [
    ["Balance", usdc(pool.balance), "All the money in the pool."],
    [
      "Reserved",
      usdc(pool.reserved),
      "Set aside for protected purchases, each with its largest possible payout.",
    ],
    ["Free", usdc(pool.free), "Balance minus reserved."],
    [
      "Exposure",
      percent(pool.used_bps),
      `The reserved share of the balance. New protections stop at ${percent(pool.maxExposureBps)}.`,
    ],
  ];
  return (
    <>
      <h1>Pool</h1>
      <p className="muted">
        Payouts come from this pool. The figures are read from the contract now.
      </p>
      <div className="grid">
        {figures.map(([name, value, meaning]) => (
          <section className="card" key={name}>
            <h2>{name}</h2>
            <p className="price">{value}</p>
            <p className="muted">{meaning}</p>
          </section>
        ))}
      </div>
      <section className="card">
        <h2>How prices are proven here</h2>
        {chain.methods.map((method) => (
          <p key={method}>{PROOFS[method] ?? method}</p>
        ))}
        <p>
          {`Demo gap between the two readings: ${formatDuration(chain.minGapSecs)}; product rule: ${formatDuration(86_400)}.`}
        </p>
      </section>
      <section className="card">
        <h2>What is simulated</h2>
        <p>
          The products and the checkout are not real. The contracts run on the
          Stellar test network, so the money has no value.
          {chain.token === "tUSDC" &&
            " The pool holds tUSDC, our own test asset, instead of Circle's USDC."}
        </p>
      </section>
      <section className="card">
        <h2>Contracts</h2>
        <dl>
          {Object.entries(chain.contracts).map(([name, id]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <code>{id}</code>{" "}
                <ExplorerLink id={id} kind="contract">
                  View contract
                </ExplorerLink>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
