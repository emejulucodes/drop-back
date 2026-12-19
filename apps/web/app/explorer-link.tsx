import { explorer } from "../lib/format.ts";

export function ExplorerLink({
  kind = "tx",
  id,
  children = "View transaction",
}: {
  kind?: "tx" | "contract";
  id: string;
  children?: string;
}) {
  return (
    <a href={explorer(kind, id)} rel="noreferrer" target="_blank">
      {children}
    </a>
  );
}
