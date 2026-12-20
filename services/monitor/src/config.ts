import { parseOrigin } from "@dropback/shared";

export interface Config {
  sites: string[];
  telegram?: { token: string; chatId?: string };
}

/** Reads and checks the settings. Errors never repeat a secret. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const sites = (env.SITES ?? "")
    .split(",")
    .map((site) => parseOrigin("SITES", site.trim()));
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chatId } = env;
  if (token && !/^\d+:[\w-]+$/.test(token)) {
    throw new Error("TELEGRAM_BOT_TOKEN is not a bot's token");
  }
  if (chatId && !/^-?\d+$/.test(chatId)) {
    throw new Error("TELEGRAM_CHAT_ID must be a number");
  }
  return {
    sites,
    ...(token && { telegram: { token, ...(chatId && { chatId }) } }),
  };
}
