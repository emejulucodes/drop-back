import Link from "next/link";
import { PRODUCTS } from "../../../lib/catalogue.ts";
import {
  formatDuration,
  formatTime,
  formatUsd,
  formatUsdc,
} from "../../../lib/format.ts";
import { visit } from "../../../lib/page.ts";
import { getChain } from "../../../lib/server.ts";
import type { Protection, Reading } from "../../../lib/timeline.ts";
import { AutoRefresh } from "../../auto-refresh.tsx";
import { ExplorerLink } from "../../explorer-link.tsx";
import { ProtectionProgress } from "../../protection-progress.tsx";

const PRODUCT_RULE_SECS = 86_400;

export default async function ProtectionsPage() {
  const { store, sessionId } = await visit();
  const orders = await store.orders(sessionId);
  const drops = await store.drops(orders, sessionId);
  const { events, minGapSecs, token } = await getChain();
  await events.refresh();
  const protections = orders.flatMap((order) => {
    const protection = events.protection(order.id);
    return protection ? [{ order, protection }] : [];
  });
  const open = protections.some(
    ({ protection }) => !protection.payout && !protection.expiredTx,
  );
  return (
    <>
      {open && <AutoRefresh seconds={5} />}
      <h1>My protections</h1>
      <p className="muted">
        A payout needs two proven readings of a lower price. Demo gap between
        them: {formatDuration(minGapSecs)}; product rule:{" "}
        {formatDuration(PRODUCT_RULE_SECS)}. In this demo, our own team runs the
        watchers that prove prices. <Link href="/pool">How it works</Link>
      </p>
      {protections.length === 0 && (
        <div className="card">
          <p>
            None of your orders is protected.{" "}
            <Link href={orders.length > 0 ? "/orders" : "/"}>
              {orders.length > 0 ? "See my orders" : "See the products"}
            </Link>
          </p>
          <p className="muted">
            This page reads the test network, which keeps 7 days of history.
          </p>
        </div>
      )}
      {protections.map(({ order, protection }) => (
        <ProtectionCard
          droppedAt={drops.get(order.id)}
          key={order.id}
          minGapSecs={minGapSecs}
          name={PRODUCTS.find(({ id }) => id === order.product)?.name ?? ""}
          protection={protection}
          readings={events.readings(protection.listingId)}
          token={token}
        />
      ))}
    </>
  );
}

function ProtectionCard({
  droppedAt,
  minGapSecs,
  name,
  protection,
  readings,
  token,
}: {
  droppedAt?: number;
  minGapSecs: number;
  name: string;
  token: string;
  protection: Protection;
  readings: Reading[];
}) {
  const { payout, expiredTx } = protection;
  return (
    <section className="card">
      <div className="row">
        <h2>{name}</h2>
        <p className="price">
          {payout && `${formatUsdc(payout.stroops)} ${token} paid`}
          {expiredTx && "Ended without a payout"}
        </p>
      </div>
      <p className="muted">
        You paid {formatUsd(protection.pricePaidCents)}. The most you can get
        back is {formatUsd(protection.capCents)}. Protected until{" "}
        {formatTime(protection.expiresAt)}.
      </p>
      <ProtectionProgress
        droppedAt={droppedAt}
        minGapSecs={minGapSecs}
        protection={protection}
        readings={readings}
      />
      {readings.length > 0 && <Readings readings={readings} />}
    </section>
  );
}

const METHODS: Record<string, string> = {
  Watchers: "Two of three watchers",
  ZkTls: "zkTLS",
};

function Readings({ readings }: { readings: Reading[] }) {
  return (
    <details>
      <summary>All proven prices ({readings.length})</summary>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Price</th>
              <th>Observed</th>
              <th>Proof</th>
              <th>Explorer</th>
            </tr>
          </thead>
          <tbody>
            {readings.map(({ id, method, observedAt, priceCents, tx }) => (
              <tr key={String(id)}>
                <td>{formatUsd(priceCents)}</td>
                <td>{formatTime(observedAt)}</td>
                <td>{METHODS[method] ?? method}</td>
                <td>
                  <ExplorerLink id={tx} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
