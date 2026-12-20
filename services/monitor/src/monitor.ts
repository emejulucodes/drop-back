/** What is wrong with a site right now: the part, and the words for it. */
export type Problems = Map<string, string>;

export interface MonitorOptions {
  site: string;
  look(): Promise<Problems>;
  /** Fails if the message did not arrive. */
  send(message: string): Promise<void>;
  /** Milliseconds. */
  now?: () => number;
}

/** One bad answer can be chance. Two in a row are news, and so are two good ones. */
const ROUNDS = 2;
const REMIND_MS = 6 * 3_600_000;

interface Known {
  text: string;
  bad: number;
  good: number;
  /** When the owner last heard of it. */
  toldAt?: number;
}

/** Tells the owner what stops working, what works again, and little else. */
export class Monitor {
  readonly #options: Required<MonitorOptions>;
  readonly #known = new Map<string, Known>();

  constructor(options: MonitorOptions) {
    this.#options = { now: Date.now, ...options };
  }

  /** One look. Fails only if a message did not arrive; the next look repeats it. */
  async round(): Promise<void> {
    const { look, now, send, site } = this.#options;
    const problems = await look();
    for (const [part, text] of problems) {
      const { bad = 0, toldAt } = this.#known.get(part) ?? {};
      this.#known.set(part, { text, toldAt, bad: bad + 1, good: 0 });
    }
    for (const [part, known] of this.#known) {
      if (problems.has(part)) continue;
      known.good += 1;
      known.bad = 0;
      if (known.toldAt === undefined) this.#known.delete(part);
    }

    const all = [...this.#known];
    const isDue = ({ toldAt }: Known) =>
      toldAt === undefined || now() - toldAt >= REMIND_MS;
    const wrong = all.filter(([, k]) => k.bad >= ROUNDS && isDue(k));
    const solved = all.filter(([, k]) => k.good >= ROUNDS);
    if (wrong.length + solved.length === 0) return;
    await send(
      [
        site,
        ...wrong.map(([part, { text }]) => `PROBLEM: ${part}. ${text}`),
        ...solved.map(([part]) => `WORKS AGAIN: ${part}.`),
      ].join("\n"),
    );
    for (const [, known] of wrong) known.toldAt = now();
    for (const [part] of solved) this.#known.delete(part);
  }
}
