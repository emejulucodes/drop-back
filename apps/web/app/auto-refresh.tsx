"use client";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

/**
 * Reads the page again every few seconds while somebody is looking at it. It waits
 * for each answer: on a slow network, a new request would replace the last one
 * before it arrives, and the page would never change.
 */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  const [isWaiting, startTransition] = useTransition();
  useEffect(() => {
    if (isWaiting) return;
    const timer = setInterval(() => {
      if (!document.hidden) startTransition(() => router.refresh());
    }, seconds * 1_000);
    return () => clearInterval(timer);
  }, [isWaiting, router, seconds]);
  return null;
}
