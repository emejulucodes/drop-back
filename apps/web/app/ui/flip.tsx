"use client";
import { type ReactNode, useState } from "react";
import styles from "./label.module.css";

/**
 * Shows `after` as soon as there is one. If it arrives while the visitor is
 * watching, or if `play` is set, `before` turns over into it once. The styles
 * leave the movement out for people who prefer less of it.
 */
export function Flip({
  after,
  before,
  play,
}: {
  after?: ReactNode;
  before: ReactNode;
  play: boolean;
}) {
  const [startedBefore] = useState(!after);
  const turns = Boolean(after) && (play || startedBefore);
  return (
    <div className={styles.window}>
      {after && (
        <div className={turns ? styles.turnIn : undefined}>{after}</div>
      )}
      {!after && before}
      {turns && (
        <div aria-hidden="true" className={styles.turnOut}>
          {before}
        </div>
      )}
    </div>
  );
}
