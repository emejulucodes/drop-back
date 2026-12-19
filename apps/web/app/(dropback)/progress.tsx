import type { CSSProperties } from "react";
import {
  explorer,
  formatDuration,
  formatMoment,
  formatUsd,
} from "../../lib/format.ts";
import type { Step } from "../../lib/timeline.ts";
import { Icon, type IconName } from "../ui/icons.tsx";
import { Countdown } from "./countdown.tsx";
import styles from "./progress.module.css";

const LOOK: Record<Step["name"], [title: string, icon: IconName]> = {
  protected: ["Protected", "shield"],
  dropped: ["Price fell", "tag"],
  first: ["First check", "eye"],
  waiting: ["Waiting", "clock"],
  second: ["Second check", "eye"],
  paid: ["Money sent", "wallet"],
};

/** Every step of one protection, as a line that fills up. */
export function ProgressLine({
  minGapSecs,
  steps,
}: {
  minGapSecs: number;
  steps: Step[];
}) {
  return (
    <ol className={styles.line}>
      {steps.map((step, index) => {
        const [title, icon] = LOOK[step.name];
        return (
          <li
            className={styles[step.state]}
            data-state={step.state}
            data-step={step.name}
            key={step.name}
            style={{ "--step": index } as CSSProperties}
          >
            <span className={styles.dot}>
              <Icon name={step.state === "done" ? "check" : icon} size={20} />
            </span>
            <span className={styles.text}>
              <strong>{title}</strong>
              <span>{detail(step, minGapSecs)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function detail({ at, name, priceCents, state, tx }: Step, gap: number) {
  if (state === "skipped") return "Did not happen";
  if (name === "waiting") {
    if (state === "current" && at !== undefined) {
      return <Countdown seconds={at - Math.floor(Date.now() / 1_000)} />;
    }
    return formatDuration(gap);
  }
  if (state === "current") return name === "dropped" ? "Watching" : "Now";
  if (state === "next" || at === undefined) return "";
  const time = formatMoment(at).split(", ")[1];
  const text =
    priceCents === undefined ? time : `${formatUsd(priceCents)}, ${time}`;
  if (!tx) return text;
  return (
    <a href={explorer("tx", tx)} rel="noreferrer" target="_blank">
      {text}
      <span className="spoken">, open the public record</span>
    </a>
  );
}
