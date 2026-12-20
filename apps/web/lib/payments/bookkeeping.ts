import { canTakePayments, getCommissions, getPayments } from "../server.ts";

const INTERVAL_MS = 15_000;
// Next.js may load this file more than once in one process.
const shared = globalThis as {
  dropbackBooks?: NodeJS.Timeout;
  dropbackBooksOpen?: boolean;
};

/** Keeps the books from the moment the store starts, also without visitors. */
export function startBookkeeping() {
  shared.dropbackBooks ??= setInterval(keepBooks, INTERVAL_MS).unref();
  void keepBooks();
}

/**
 * Finishes payments that a crash interrupted, and pays the commissions that are
 * due. What fails is tried again on the next round.
 */
export async function keepBooks(): Promise<void> {
  if (shared.dropbackBooksOpen || !canTakePayments()) return;
  shared.dropbackBooksOpen = true;
  try {
    await (await getPayments()).finishOpen();
    await (await getCommissions()).payDue();
  } catch (error) {
    console.error("bookkeeping, will retry:", error);
  } finally {
    shared.dropbackBooksOpen = false;
  }
}
