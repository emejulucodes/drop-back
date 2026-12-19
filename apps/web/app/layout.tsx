import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/familjen-grotesk/wght.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./base.css";

export const metadata: Metadata = {
  title: { default: "DropBack", template: "%s | DropBack" },
  description: "Get the difference back when a price falls after you buy.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <p className="network">Stellar testnet; no real money</p>
        {children}
      </body>
    </html>
  );
}
