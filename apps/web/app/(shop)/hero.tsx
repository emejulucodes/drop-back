"use client";
import Link from "next/link";
import {
  Children,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "../ui/icons.tsx";
import styles from "./home.module.css";

/** How long a slide stays before the next, in milliseconds. */
const STAY = 7_000;

/**
 * The opening slides. They can be swiped or chosen below, and move on by
 * themselves unless the visitor pauses them, points at them, or prefers less
 * motion.
 */
export function Hero({
  children,
  labels,
}: {
  children: ReactNode;
  labels: string[];
}) {
  const slides = Children.toArray(children);
  const track = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [held, setHeld] = useState(false);
  const [still, setStill] = useState(false);
  const moving = !stopped && !held && !still;

  const show = useCallback((index: number) => {
    const list = track.current;
    if (!list) return;
    list.scrollTo({ left: index * list.clientWidth });
  }, []);

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setStill(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const list = track.current;
    if (!list) return;
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShown([...list.children].indexOf(entry.target));
          }
        }
      },
      { root: list, threshold: 0.6 },
    );
    for (const slide of list.children) seen.observe(slide);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!moving) return;
    const next = setTimeout(() => show((shown + 1) % slides.length), STAY);
    return () => clearTimeout(next);
  }, [moving, shown, show, slides.length]);

  return (
    <section
      aria-label="Featured"
      aria-roledescription="carousel"
      className={styles.hero}
      onBlur={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onPointerEnter={(event) => event.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      <ul className={styles.slides} ref={track}>
        {slides.map((slide, index) => (
          <li
            aria-label={`${index + 1} of ${slides.length}: ${labels[index]}`}
            aria-roledescription="slide"
            inert={index !== shown}
            key={labels[index]}
          >
            {slide}
          </li>
        ))}
      </ul>
      <div className={styles.slideNav}>
        <div className={styles.slideTabs}>
          {labels.map((label, index) => (
            <button
              aria-current={index === shown ? "true" : undefined}
              key={label}
              onClick={() => show(index)}
              type="button"
            >
              <span
                className={styles.slideLine}
                data-moving={moving && index === shown ? "" : undefined}
                key={`${label}-${shown}`}
                style={{ animationDuration: `${STAY}ms` }}
              />
              {label}
            </button>
          ))}
        </div>
        <button
          className={styles.pause}
          onClick={() => setStopped(!stopped)}
          type="button"
        >
          <Icon name={stopped ? "play" : "pause"} size={18} />
          <span className="spoken">
            {stopped ? "Play the slides" : "Pause the slides"}
          </span>
        </button>
      </div>
    </section>
  );
}

/** The lamp in its room. The visitor can dim the room; the lamp stays lit. */
export function LampSlide({
  day,
  night,
  price,
}: {
  day: ReactNode;
  night: ReactNode;
  price: string;
}) {
  const [dark, setDark] = useState(false);
  return (
    <div
      className={`${styles.slide} ${styles.lamp} ${dark ? styles.dark : ""}`}
    >
      {day}
      <div className={styles.night}>{night}</div>
      <div className={styles.heroText}>
        <p className={styles.kicker}>New in light</p>
        <h1>
          Good light
          <br />
          changes a room.
        </h1>
        <p>The Moonrise lamp. Warm, round and {price}.</p>
        <div className={styles.heroActions}>
          <Link className={styles.heroBuy} href="/products/globe">
            See the lamp
          </Link>
          <button
            aria-pressed={dark}
            className={styles.switch}
            onClick={() => setDark(!dark)}
            type="button"
          >
            <Icon name={dark ? "sun" : "moon"} size={20} />
            {dark ? "Let the day in" : "Dim the room"}
          </button>
        </div>
      </div>
    </div>
  );
}
