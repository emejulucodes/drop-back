import styles from "./dropback.module.css";

/** For pages whose figures come from before the network stopped answering. */
export const OldNews = () => (
  <p className={styles.oldNews} role="status">
    We cannot reach the Stellar test network right now, so there may be news
    that we do not see yet. Your protections and any payout are safe: they are
    on the network, not on this site.
  </p>
);
