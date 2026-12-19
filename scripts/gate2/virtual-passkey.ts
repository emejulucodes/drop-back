// Runs the /passkey-test page in desktop Chrome with a SIMULATED authenticator:
// Chrome's own test device, which approves every request without a fingerprint.
// It checks the page, the relayer and the contracts. It does not replace a test
// with a real passkey.
//
//   node gate2/virtual-passkey.ts [site]
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SITE = process.argv[2] ?? "http://localhost:3200";
const CHROME =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--remote-debugging-port=0",
    "--no-first-run",
    `--user-data-dir=${mkdtempSync(join(tmpdir(), "dropback-gate2-"))}`,
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
process.on("exit", () => chrome.kill());

const browserUrl = await new Promise<string>((resolve, reject) => {
  let text = "";
  chrome.stderr.on("data", (chunk) => {
    text += chunk;
    const url = /listening on (ws:\S+)/.exec(text)?.[1];
    if (url) resolve(url);
  });
  chrome.once("exit", () => reject(new Error(`Chrome ended: ${text}`)));
});
const targets = await fetch(`http://${new URL(browserUrl).host}/json`);
const [page] = (await targets.json()) as { webSocketDebuggerUrl: string }[];
if (!page) throw new Error("Chrome has no page");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener("open", resolve));

type Answer = { id?: number; result?: unknown; error?: { message: string } };
const waiting = new Map<number, (answer: Answer) => void>();
socket.addEventListener("message", ({ data }) => {
  const answer = JSON.parse(String(data));
  waiting.get(answer.id)?.(answer);
  if (answer.method === "Runtime.exceptionThrown") {
    console.log("page error:", JSON.stringify(answer.params).slice(0, 500));
  }
});
let lastId = 0;
async function send<T>(method: string, params: object = {}): Promise<T> {
  lastId += 1;
  const id = lastId;
  const answer = await new Promise<Answer>((resolve) => {
    waiting.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
  return answer.result as T;
}
const evaluate = async (expression: string) =>
  (
    await send<{ result: { value?: unknown } }>("Runtime.evaluate", {
      expression,
    })
  ).result.value;

await send("Runtime.enable");
await send("WebAuthn.enable");
await send("WebAuthn.addVirtualAuthenticator", {
  options: {
    protocol: "ctap2",
    transport: "internal",
    hasResidentKey: true,
    hasUserVerification: true,
    isUserVerified: true,
    automaticPresenceSimulation: true,
  },
});
await send("Page.navigate", { url: `${SITE}/passkey-test` });

const CARD = "document.querySelector('main .card')?.innerText ?? ''";
const LINKS =
  "[...document.querySelectorAll('main .card a')].map((a) => a.href).join('\\n')";
const deadline = Date.now() + 90_000;
let started = false;
let text = "";
while (Date.now() < deadline && !/Passed\.|Failed:/.test(text)) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  text = String(await evaluate(CARD));
  // The page ignores clicks until its scripts have loaded.
  if (!started || text.trim() === "Start the test") {
    started = true;
    await evaluate("document.querySelector('main .card button')?.click()");
  }
}
console.log(text);
console.log(await evaluate(LINKS));
process.exit(text.includes("Passed.") ? 0 : 1);
