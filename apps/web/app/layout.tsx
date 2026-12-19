import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "DropBack",
  description: "Get the difference back when a price falls after you buy.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <p className="notice">
          Demo store on the Stellar test network. The products are not real and
          no payment is taken.
        </p>
        <header>
          <Link className="brand" href="/">
            DropBack
          </Link>
          <Link href="/">Products</Link>
          <Link href="/orders">My orders</Link>
          <Link href="/protections">My protections</Link>
          <Link href="/pool">Pool</Link>
          <Link href="/admin">Store admin</Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
