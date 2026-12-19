/** A request the watcher will not sign, with the answer the caller gets. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, number>;

  constructor(
    status: number,
    code: string,
    details: Record<string, number> = {},
  ) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
