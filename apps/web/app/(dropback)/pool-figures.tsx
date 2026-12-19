import { formatUsdc } from "../../lib/format.ts";
import { getChain } from "../../lib/server.ts";
import styles from "./dropback.module.css";

/** The pool, read from its contract now. `undefined` if nobody answers. */
export async function readPool() {
  try {
    const chain = await getChain();
    return { chain, pool: await chain.pool() };
  } catch (error) {
    console.error("the network did not answer:", error);
    return undefined;
  }
}

/** How much of the pool is promised, as a bar. */
export async function PoolFigures() {
  const read = await readPool();
  if (!read) {
    return (
      <p role="status">
        We cannot reach the Stellar network right now. The pool is safe; try
        again in a minute.
      </p>
    );
  }
  const { chain, pool } = read;
  const figures = [
    ["In the pool", pool.balance],
    ["Promised to shoppers", pool.reserved],
    ["Free", pool.free],
  ] as const;
  const most = pool.maxExposureBps / 100;
  return (
    <div className={styles.pool}>
      <dl>
        {figures.map(([name, stroops]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {formatUsdc(stroops)} <small>{chain.token}</small>
            </dd>
          </div>
        ))}
      </dl>
      <div
        aria-label={`${(pool.used_bps / 100).toFixed(1)}% of the pool is promised. New protections stop at ${most}%.`}
        className={styles.meter}
        role="img"
      >
        <span style={{ width: `${pool.used_bps / 100}%` }} />
        <i style={{ left: `${most}%` }} />
      </div>
      <p className={styles.meterNote}>
        <span>{(pool.used_bps / 100).toFixed(1)}% promised</span>
        <span>New protections stop at {most}%</span>
      </p>
    </div>
  );
}

export const PoolLoading = () => (
  <p role="status">Reading the pool from its contract…</p>
);
