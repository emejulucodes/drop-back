import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/geist/wght.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { readVersion } from "../lib/version.ts";
import "./base.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "https://drop-back.app"),
  title: { default: "Halfwatt", template: "%s | Halfwatt" },
  description:
    "Light, sound and power for your desk. If our price falls after you buy, DropBack sends you the difference.",
};
export const viewport: Viewport = { themeColor: "#14213a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  const { name, other } = readVersion(process.env);
  return (
    <html lang="en">
      <body>
        <p className="network">
          Stellar testnet; no real money.{" "}
          <span>
            {name}
            {other && (
              <>
                {" | "}
                <a href={other.url}>{other.name}</a>
              </>
            )}
          </span>
        </p>
        {children}
      </body>
    </html>
  );
}
