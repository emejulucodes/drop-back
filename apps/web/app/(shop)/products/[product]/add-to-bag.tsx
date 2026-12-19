"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Icon } from "../../../ui/icons.tsx";
import styles from "../../shop.module.css";

/** Without scripts, the form goes to the bag page instead. */
export function AddToBag({
  inBag,
  product,
}: {
  inBag: boolean;
  product: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<"ready" | "busy" | "failed">("ready");

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "busy") return;
    setState("busy");
    const answer = await fetch("/api/bag", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({ add: product }),
    }).catch(() => undefined);
    setState(answer?.ok ? "ready" : "failed");
    if (answer?.ok) router.refresh(); // the header counts the bag
  }

  if (inBag) {
    return (
      <p className={styles.added} role="status">
        <span className={styles.link}>
          <Icon name="check" size={20} /> In your bag
        </span>
        <Link className={styles.link} href="/bag">
          See your bag <Icon name="arrow" size={18} />
        </Link>
      </p>
    );
  }
  return (
    <form action="/api/bag" method="post" onSubmit={add}>
      <input name="add" type="hidden" value={product} />
      <button className={styles.plain} type="submit">
        Add to bag
      </button>
      {state === "failed" && (
        <p role="alert">That did not work. Please try again.</p>
      )}
    </form>
  );
}
