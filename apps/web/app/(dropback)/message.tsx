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
    <div className={styles.page}>
      <h1>{title}</h1>
      {children}
    </div>
  );
}
