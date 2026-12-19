"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="card" role="alert">
      <h1>This page could not be loaded</h1>
      <p>
        The Stellar test network or our store did not answer. Protected
        purchases are not affected: they are recorded on the network.
      </p>
      <button className="button" onClick={reset} type="button">
        Try again
      </button>
    </div>
  );
}
