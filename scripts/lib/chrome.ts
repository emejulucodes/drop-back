import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

interface Message {
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { message: string };
}

/**
 * A new, empty Chrome with a SIMULATED authenticator: Chrome's own test device,
 * which approves every request without a fingerprint.
 */
export class Chrome {
  readonly #socket: WebSocket;
  readonly #waiting = new Map<number, (answer: Message) => void>();
  readonly #listeners = new Map<string, (text: string) => void>();
  #lastId = 0;
  #authenticatorId = "";

  static async start(): Promise<Chrome> {
    const process_ = spawn(
      CHROME,
      [
        "--headless=new",
        "--remote-debugging-port=0",
        "--no-first-run",
        `--user-data-dir=${mkdtempSync(join(tmpdir(), "dropback-chrome-"))}`,
        "about:blank",
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    process.on("exit", () => process_.kill());
    const browserUrl = await new Promise<string>((resolve, reject) => {
      let text = "";
      process_.stderr.on("data", (chunk) => {
        text += chunk;
        const url = /listening on (ws:\S+)/.exec(text)?.[1];
        if (url) resolve(url);
      });
      process_.once("error", reject);
      process_.once("exit", () => reject(new Error(`Chrome ended: ${text}`)));
    });
    const targets = await fetch(`http://${new URL(browserUrl).host}/json`);
    const [page] = (await targets.json()) as { webSocketDebuggerUrl: string }[];
    if (!page) throw new Error("Chrome has no page");
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve) => socket.addEventListener("open", resolve));
    const chrome = new Chrome(socket);
    await chrome.#addAuthenticator();
    return chrome;
  }

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    // Otherwise a script would wait for ever for a browser that is gone.
    socket.addEventListener("close", () => {
      const error = { message: "the test browser has ended" };
      for (const answer of this.#waiting.values()) answer({ error });
    });
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(String(data)) as Message;
      if (message.id) this.#waiting.get(message.id)?.(message);
      if (message.method === "Runtime.bindingCalled") {
        const { name, payload } = message.params as Record<string, string>;
        this.#listeners.get(name ?? "")?.(payload ?? "");
      }
      if (message.method === "Runtime.exceptionThrown") {
        console.log("page error:", JSON.stringify(message.params));
      }
    });
  }

  async #addAuthenticator() {
    await this.send("Runtime.enable");
    await this.send("Network.enable");
    await this.send("WebAuthn.enable");
    const { authenticatorId } = await this.send<{ authenticatorId: string }>(
      "WebAuthn.addVirtualAuthenticator",
      {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      },
    );
    this.#authenticatorId = authenticatorId;
  }

  async passkeyCount(): Promise<number> {
    const { credentials } = await this.send<{ credentials: unknown[] }>(
      "WebAuthn.getCredentials",
      { authenticatorId: this.#authenticatorId },
    );
    return credentials.length;
  }

  /** Deletes the site's cookies and storage. Passkeys are not part of them. */
  async forget(site: string): Promise<void> {
    await this.open("about:blank");
    await this.send("Storage.clearDataForOrigin", {
      origin: new URL(site).origin,
      storageTypes: "all",
    });
  }

  /** The size, scale and touch of a phone. It is still desktop Chrome. */
  async likePhone(): Promise<void> {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await this.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  }

  /** Gives every page a function with this name. Its text arrives here. */
  async listen(name: string, listener: (text: string) => void) {
    this.#listeners.set(name, listener);
    await this.send("Runtime.addBinding", { name });
  }

  /** Saves the whole page as a PNG. */
  async screenshot(file: string): Promise<void> {
    const { data } = await this.send<{ data: string }>(
      "Page.captureScreenshot",
      { captureBeyondViewport: true },
    );
    writeFileSync(file, Buffer.from(data, "base64"));
  }

  /** Makes requests fail whose address matches one of these patterns. */
  block(urls: string[]): Promise<unknown> {
    return this.send("Network.setBlockedURLs", { urls });
  }

  async open(url: string): Promise<void> {
    await this.send("Page.navigate", { url });
    await this.until(`document.readyState === "complete"`);
  }

  async evaluate(expression: string): Promise<unknown> {
    const { result } = await this.send<{ result: { value?: unknown } }>(
      "Runtime.evaluate",
      { expression, awaitPromise: true },
    );
    return result.value;
  }

  /** Waits until the expression is truthy on the page, and returns its value. */
  async until(expression: string, seconds = 20): Promise<unknown> {
    const deadline = Date.now() + seconds * 1_000;
    while (Date.now() < deadline) {
      const value = await this.evaluate(expression);
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const text = await this.evaluate("document.body.innerText");
    throw new Error(`waited in vain for ${expression}. The page says: ${text}`);
  }

  async send<T>(method: string, params: object = {}): Promise<T> {
    this.#lastId += 1;
    const id = this.#lastId;
    if (this.#socket.readyState !== WebSocket.OPEN) {
      throw new Error(`${method}: the test browser has ended`);
    }
    const answer = await new Promise<Message>((resolve) => {
      this.#waiting.set(id, resolve);
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
    this.#waiting.delete(id);
    if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
    return answer.result as T;
  }
}
