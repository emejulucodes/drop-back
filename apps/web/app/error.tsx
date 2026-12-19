"use client";
import shop from "./(shop)/shop.module.css";

export default function ErrorPage() {
  return (
    <div className={shop.shop}>
      <main className={shop.page} role="alert">
        <div className={shop.empty}>
          <h1>We could not open this page.</h1>
          <p className={shop.lead}>
            The shop or the Stellar test network did not answer. Your orders and
            protections are safe. Please try again in a minute.
          </p>
          <button
            className={shop.button}
            onClick={() => window.location.reload()}
            type="button"
          >
            Try again
          </button>
        </div>
      </main>
    </div>
  );
}
