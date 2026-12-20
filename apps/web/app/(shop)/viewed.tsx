"use client";
import { type ReactNode, useEffect, useRef } from "react";

const KEY = "halfwatt-viewed";
const KEEP = 8;

function read(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Remembers, in this browser only, that the visitor looked at a product. */
export function RememberView({ id }: { id: string }) {
  useEffect(() => {
    const ids = [id, ...read().filter((other) => other !== id)];
    try {
      localStorage.setItem(KEY, JSON.stringify(ids.slice(0, KEEP)));
    } catch {
      // Private windows may refuse; then there is nothing to remember.
    }
  }, [id]);
  return null;
}

/**
 * Shows the cards of products seen before, newest first. The server renders a
 * hidden card for every product; this browser's list decides which appear.
 */
export function RecentlyViewed({
  children,
  className,
  except,
}: {
  children: ReactNode;
  className?: string;
  except?: string;
}) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const ids = read()
      .filter((id) => id !== except)
      .slice(0, 4);
    const root = section.current;
    if (!root || ids.length === 0) return;
    for (const card of root.querySelectorAll<HTMLElement>("[data-product]")) {
      const place = ids.indexOf(card.dataset.product ?? "");
      card.hidden = place < 0;
      card.style.order = String(place);
    }
    root.hidden = false;
  }, [except]);
  return (
    <section className={className} hidden ref={section}>
      {children}
    </section>
  );
}
