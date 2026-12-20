import { setTimeout as sleep } from "node:timers/promises";
import { loadConfig } from "./config.ts";
import { Monitor } from "./monitor.ts";
import { lookAt } from "./site.ts";
import { Telegram } from "./telegram.ts";

const ROUND_MS = 60_000;

const { sites, telegram } = loadConfig(process.env);
const bot = telegram && new Telegram(telegram.token);
const chatId = telegram?.chatId;

async function send(message: string): Promise<void> {
  console.log(message);
  if (bot && chatId) await bot.send(chatId, message);
}

console.log(`monitor for ${sites.join(" and ")}`);
if (!bot) {
  console.log("no TELEGRAM_BOT_TOKEN: alerts appear only in this log");
} else if (!chatId) {
  const found = await bot.chats().catch((error: Error) => [error.message]);
  console.log(
    `no TELEGRAM_CHAT_ID: alerts appear only in this log. Write to the bot and start this again. Chats that wrote to it: ${found.join(", ") || "none"}`,
  );
} else {
  // Proves on every start that alerts arrive.
  await bot
    .send(chatId, `I am watching ${sites.join(" and ")}.`)
    .catch((error: Error) => console.error(error.message));
}

const monitors = sites.map(
  (site) => new Monitor({ site, send, look: () => lookAt(site) }),
);
const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => stopping.abort());
}
while (!stopping.signal.aborted) {
  await Promise.all(
    monitors.map((monitor) =>
      monitor.round().catch((error: Error) => console.error(error.message)),
    ),
  );
  await sleep(ROUND_MS, undefined, { signal: stopping.signal }).catch(() => {});
}
