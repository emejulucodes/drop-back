# Monitor

Reads `/api/health` of each site once a minute, through its public address, and writes to the owner in Telegram when a part stops, runs low or works again. One bad answer is ignored; two in a row are news. While a problem lasts, it repeats the message every 6 hours. A message that did not arrive is sent again with the next look.

| Setting | Meaning |
|---|---|
| `SITES` | Addresses of the sites, separated by commas |
| `TELEGRAM_BOT_TOKEN` | Optional. Without it, alerts appear only in the log |
| `TELEGRAM_CHAT_ID` | Who gets the messages. If it is missing, the log shows the chats that wrote to the bot |

How to create the bot: `deploy/live/README.md`, "Status and alerts".

The monitor remembers nothing after a restart, so it then reports a problem that still lasts once more.
