import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { Refusal } from "@dropback/shared/json-server";

const DAY_SECS = 86_400;

/**
 * Counts attempts in the last 24 hours. The count is in a file, so restarting
 * the service does not reset it.
 */
export class Quota {
  readonly #file: string;
  readonly #perDay: number;

  constructor(file: string, perDay: number) {
    this.#file = file;
    this.#perDay = perDay;
    this.#save(this.#load()); // a file it cannot use must fail at the start
  }

  left(now: number): number {
    return Math.max(0, this.#perDay - this.#recent(now).length);
  }

  /** Counts one attempt, before it is made. */
  take(now: number): void {
    const recent = this.#recent(now);
    const oldest = recent[0];
    if (recent.length >= this.#perDay) {
      throw new Refusal(429, "daily_limit", {
        retry_after: oldest === undefined ? DAY_SECS : oldest + DAY_SECS - now,
      });
    }
    this.#save([...recent, now]);
  }

  #recent(now: number): number[] {
    return this.#load().filter((at) => at > now - DAY_SECS);
  }

  #load(): number[] {
    let text: string;
    try {
      text = readFileSync(this.#file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const attempts: unknown = JSON.parse(text);
    if (!Array.isArray(attempts) || !attempts.every(Number.isSafeInteger)) {
      throw new Error(`${this.#file} is damaged`);
    }
    return attempts;
  }

  #save(attempts: number[]): void {
    const draft = `${this.#file}.new`;
    writeFileSync(draft, JSON.stringify(attempts));
    renameSync(draft, this.#file);
  }
}
