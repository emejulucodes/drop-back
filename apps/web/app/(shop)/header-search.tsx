"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/icons.tsx";
import styles from "./shop.module.css";

/** Opens a search field under the header. The shop page has its own field too. */
export function HeaderSearch() {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  return (
    <>
      <button
        aria-controls="header-search"
        aria-expanded={open}
        className={styles.tool}
        onClick={() => setOpen(!open)}
        type="button"
      >
        <Icon name={open ? "close" : "search"} />
        <span className="spoken">{open ? "Close the search" : "Search"}</span>
      </button>
      <search className={styles.headerSearch} hidden={!open} id="header-search">
        <form
          action="/shop"
          onKeyDown={({ key }) => key === "Escape" && setOpen(false)}
        >
          <label className="spoken" htmlFor="header-q">
            Search the shop
          </label>
          <Icon name="search" size={20} />
          <input
            id="header-q"
            maxLength={60}
            name="q"
            placeholder="Lamps, cables, headphones…"
            ref={field}
            type="search"
          />
          <button type="submit">Search</button>
        </form>
      </search>
    </>
  );
}
