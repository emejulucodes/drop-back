const API = "https://api.telegram.org";
const TIMEOUT_MS = 10_000;

/** A Telegram bot. Its token is part of every address, so none is ever logged. */
export class Telegram {
  readonly #base: string;

  constructor(token: string, api = API) {
    this.#base = `${api}/bot${token}`;
  }

  async send(chatId: string, text: string): Promise<void> {
    await this.#call("sendMessage", { chat_id: chatId, text });
  }

  /** The chats that have written to the bot lately. Only their numbers. */
  async chats(): Promise<string[]> {
    const updates = await this.#call("getUpdates", {});
    if (!Array.isArray(updates)) return [];
    const ids = updates.flatMap((update) => update?.message?.chat?.id ?? []);
    return [...new Set(ids.map(String))];
  }

  async #call(method: string, body: object): Promise<unknown> {
    const answer = await fetch(`${this.#base}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).then(
      (response) => response.json() as Promise<unknown>,
      () => undefined,
    );
    const { description, ok, result } = Object(answer);
    if (ok !== true) {
      throw new Error(`Telegram: ${description ?? "no answer"}`);
    }
    return result;
  }
}
