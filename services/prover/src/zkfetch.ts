import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { ReclaimProof } from "@dropback/shared/zktls";
import type { ProofRequest } from "./pinned.ts";

const PROGRAM = new URL("../zkfetch/prove.mjs", import.meta.url);
const TIMEOUT_MS = 90_000;

/**
 * Makes one proof in a process of its own. That keeps Reclaim's library and its
 * native code apart from this service, and lets a stuck attempt be ended.
 */
export function zkFetch(
  token: string,
  request: ProofRequest,
  { program = PROGRAM, timeoutMs = TIMEOUT_MS } = {},
): Promise<ReclaimProof> {
  return new Promise((resolve, reject) => {
    const { PATH, HOME } = process.env;
    const child = fork(fileURLToPath(program), {
      env: {
        PATH,
        HOME,
        RECLAIM_ORG_TOKEN: token,
      } as unknown as NodeJS.ProcessEnv,
      execArgv: [],
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    const fail = (reason: string) =>
      reject(new Error(reason.replaceAll(token, "[token]").slice(0, 300)));
    const timer = setTimeout(() => {
      fail(`no proof after ${timeoutMs / 1_000} seconds`);
      child.kill("SIGKILL");
    }, timeoutMs);
    child.once("message", (answer: { proof?: ReclaimProof; error?: string }) =>
      answer.proof ? resolve(answer.proof) : fail(answer.error ?? "no proof"),
    );
    child.once("error", (error) => fail(error.message));
    child.once("close", (code) => {
      clearTimeout(timer);
      fail(`zkFetch ended with code ${code}`); // ignored after an answer
    });
    child.send(request, () => {}); // a failure also closes the process
  });
}
