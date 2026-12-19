import type { ReactNode } from "react";
import styles from "./dropback.module.css";

/** A page that has only something to say: an error, or nothing to show. */
export function Message({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <>
      <div className={styles.rail} />
      <div className={styles.message}>
        <h1>{title}</h1>
        {children}
      </div>
    </>
  );
}
