# Run a DropBack watcher

For a person who agreed to run one watcher on their own server. It takes about half an hour, and then nothing to do.

## What you are agreeing to

A watcher reads a price from the shop's public address and signs what it saw. Ours also use an AI agent, which needs about 4 GB of memory more: see "The AI agent" in [its README](../services/watcher/README.md). On a smaller server, leave `AGENT_URL` out. A contract on Stellar pays a shopper only if two of three watchers signed the same price at the same time. Your part is to hold one key that nobody else has ever seen.

- It is on Stellar's test network. No money here has any value, and your key holds none.
- Your key can do one thing: sign prices. It cannot move anything.
- **Never send your secret key to anyone, us included, and do not give us access to your server.** If we could read the key, your watcher would prove nothing.
- If your watcher is off, the other two can still agree. If two are off, payouts wait.

## What you need

- A server that is always on, with Ubuntu 24.04, one processor and 1 GB of memory. Use your own account, and please not the hosting account of another DropBack watcher.
- Two web names that point to it, one for each version of the site. Use names of your own, or send us the server's IP address and we make `watcher-<you>.drop-back.app` and `watcher-<you>-24h.drop-back.app`. The names are not secret and give no power over your key.
- Ports 80 and 443 open, in the cloud's network settings. On Oracle Cloud's Ubuntu image the server has its own firewall as well: open the two ports before its `REJECT` rule, which is the fifth, with `sudo iptables -I INPUT 5 -p tcp --dport 80 -j ACCEPT && sudo iptables -I INPUT 5 -p tcp --dport 443 -j ACCEPT && sudo netfilter-persistent save`.

## 1. Install

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt-get install -y nodejs git caddy && sudo npm install --global pnpm@12.30.1
```

```bash
sudo useradd --system --shell /usr/sbin/nologin dropback-watcher && sudo git clone https://github.com/emejulucodes/drop-back.git /opt/dropback-watcher && cd /opt/dropback-watcher && sudo pnpm install --frozen-lockfile --prod --filter @dropback/watcher...
```

The program is short. Please read it before you run it: `services/watcher/src/server.ts` and `packages/shared/src/store-price.ts`.

The clock must be right, because a watcher refuses a time that is more than 5 seconds from its own. This must say `yes`:

```bash
timedatectl show --property NTPSynchronized --value
```

## 2. Make your key

This writes the secret to a file that only root can read, and prints the public half. It refuses to replace a key that exists.

```bash
sudo install -d -m 700 /etc/dropback-watcher && cd /opt/dropback-watcher/services/watcher && sudo node -e 'const{Keypair}=require("@stellar/stellar-sdk");const k=Keypair.random();require("fs").writeFileSync("/etc/dropback-watcher/key.env",`WATCHER_SECRET=${k.secret()}\n`,{flag:"wx",mode:0o600});console.log(k.publicKey())'
```

**Send us the line that starts with `G`, and your two web names. Then wait.** The contract's list of keys is fixed when it is made, so we must make new contracts with your key in them. We then tell you that the new addresses are on GitHub.

## 3. Start it

Get the new addresses, and check that your own public key is in both files:

```bash
cd /opt/dropback-watcher && sudo git pull --ff-only && sudo pnpm install --frozen-lockfile --prod --filter @dropback/watcher... && grep -A 4 watcher_public_keys deploy/testnet.json deploy/testnet-24h.json
```

Write the settings of the two watchers. They use the same key, but each signs for one contract, so a signature never counts in both:

```bash
cd /opt/dropback-watcher && for v in "demo testnet drop-back.app 8080" "24h testnet-24h 24h.drop-back.app 8081"; do set -- $v; printf 'STORE_URL=https://%s\nATTEST_CONTRACT_ID=%s\nPORT=%s\n' "$3" "$(node -p "require('./deploy/$2.json').contracts.attest.id")" "$4" | sudo tee "/etc/dropback-watcher/$1.env"; done
```

Create `/etc/systemd/system/dropback-watcher@.service`:

```ini
[Unit]
Description=DropBack watcher (%i)
After=network-online.target
Wants=network-online.target

[Service]
User=dropback-watcher
WorkingDirectory=/opt/dropback-watcher/services/watcher
EnvironmentFile=/etc/dropback-watcher/key.env
EnvironmentFile=/etc/dropback-watcher/%i.env
ExecStart=/usr/bin/node src/main.ts
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now dropback-watcher@demo dropback-watcher@24h
```

The watchers listen only inside your server. Caddy gives them an encrypted address. Add this to `/etc/caddy/Caddyfile`, with your own two names:

```
watcher-you.drop-back.app {
	reverse_proxy 127.0.0.1:8080
}
watcher-you-24h.drop-back.app {
	reverse_proxy 127.0.0.1:8081
}
```

```bash
sudo systemctl reload caddy
```

## 4. Check it

From another computer, with your own name:

```bash
curl https://watcher-you.drop-back.app/health
```

It must show `"status":"ok"`, your public key, and the `attest` address from `deploy/testnet.json`. Do the same for the 24-hour name, with `deploy/testnet-24h.json`. Then tell us that it works.

## While it runs

| To | Do |
|---|---|
| See what it does | `journalctl -u 'dropback-watcher@*' -n 50`. It writes one line when it starts, and is quiet after that |
| Stop | `sudo systemctl disable --now dropback-watcher@demo dropback-watcher@24h`, and tell us |
| Update | Only when we ask and say why. Read the change first: `sudo git fetch`, then `sudo git log -p ..origin/main`. Then step 3's first command, and `sudo systemctl restart dropback-watcher@demo dropback-watcher@24h` |

If you think that somebody has read your key, stop both watchers and tell us. A key cannot be taken off the list; we would have to make new contracts.

## For us, when the keys arrive

The keys are in the constructor of `attest`, and `claim` and `policy` are bound to it, so this needs **new contracts for both versions**. We did this on 22 December 2026, for Mike (Oracle Cloud) and Abby (Microsoft Azure):

1. A third key, made on our server: `/opt/dropback/secrets/watcher-own.env`.
2. `WATCHER_PUBLIC_KEYS=<ours>,<Mike's>,<Abby's> pnpm deploy:testnet`, and the same with `pnpm deploy:24h`. The scripts take public keys only.
3. Fund both pools. The free money of the old 24-hour pool moved into the new one; the old 60-second pool keeps its test tokens.
4. Put the watchers in the keepers' `WATCHER_URLS` (`deploy/live/compose.yml`) and update the site.
5. Run the whole journey again on both sites.

The old contracts are in `deploy/dev.json` (60 seconds) and `deploy/previous/` (24 hours). The site reads only the new ones, so a purchase protected in the old contracts shows as not protected, and nothing pays it any more.

Three watchers with separate keys prove what the shop's server said. They do not stop a dishonest shop from publishing a false price.
