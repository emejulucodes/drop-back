import Link from "next/link";
import type { ReactNode } from "react";
import "./old.css";

/** Pages that have not been redesigned yet. */
export default function OldLayout({ children }: { children: ReactNode }) {
  return (
    <div className="old">
      <p className="notice">
        Demo store on the Stellar test network. The products are not real and no
        payment is taken.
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
    </div>
  );
}
