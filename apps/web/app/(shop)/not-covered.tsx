import Link from "next/link";
import { formatUsd } from "../../lib/format.ts";
import { parseCoverLimit } from "../../lib/server.ts";
import { readVersion } from "../../lib/version.ts";

/** Why a purchase cannot be protected here, and where it can be. */
export function NotCovered() {
  const limit = formatUsd(parseCoverLimit(process.env));
  const { other } = readVersion(process.env);
  // Only the 60-second demo, whose test money we issue, covers every product.
  const demo = other?.name === "60-second demo" ? other : undefined;
  return (
    <>
      {`This version protects purchases up to ${limit}, because its pool holds a limited amount of test money.`}
      {demo && (
        <>
          {" The "}
          <Link href={demo.url}>{demo.name}</Link>
          {" protects every product."}
        </>
      )}
    </>
  );
}
