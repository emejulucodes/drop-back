import type { ReactNode } from "react";
import { ShopFrame } from "./frame.tsx";

export default function ShopLayout({ children }: { children: ReactNode }) {
  return <ShopFrame>{children}</ShopFrame>;
}
