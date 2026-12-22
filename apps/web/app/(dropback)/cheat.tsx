"use client";
import { useState } from "react";
import { CAP_PERCENT } from "../../lib/shop/rules.ts";
import { Icon } from "../ui/icons.tsx";
import styles from "./landing.module.css";

const TRUE = "$95.00";
const LIE = "$1.00";
const NONE = "No answer";

/** The visitor decides what each watcher says. The rule is the contract's. */
export function Cheat() {
  const [says, setSays] = useState([TRUE, TRUE, NONE]);
  const agree = (answer: string) =>
    says.filter((said) => said === answer).length >= 2;
  let verdict = "No two agree. The contract refuses, and nothing is paid.";
  if (agree(TRUE)) verdict = "Two agree on $95.00. The contract accepts.";
  if (agree(LIE)) {
    verdict = `Two lied together, so this check counts. That is why the watchers must belong to different people. Even then we pay at most ${CAP_PERCENT}%, and only after a second check.`;
  }
  return (
    <div className={styles.cheat}>
      {says.map((said, index) => (
        <fieldset key={index === 0 ? "one" : index === 1 ? "two" : "three"}>
          <legend>Watcher {index + 1}</legend>
          <div>
            {[TRUE, LIE, NONE].map((answer) => (
              <label
                className={
                  answer === LIE && said === LIE ? styles.lie : undefined
                }
                key={answer}
              >
                <input
                  checked={said === answer}
                  name={`watcher-${index}`}
                  onChange={() =>
                    setSays(says.map((old, i) => (i === index ? answer : old)))
                  }
                  type="radio"
                />
                <span>{answer}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <output
        className={`${styles.verdict} ${agree(TRUE) || agree(LIE) ? styles.accepted : ""}`}
      >
        <Icon name={agree(TRUE) || agree(LIE) ? "check" : "close"} size={30} />
        <span>{verdict}</span>
      </output>
      <small>
        An example. The shop really asks {TRUE} here. The three watchers run on
        three servers, and each key is held by a different member of our team.
      </small>
    </div>
  );
}
