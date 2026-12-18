"use client";

/** Last-resort error screen (the root layout itself failed), so no app styles are assumed. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "Georgia, serif", background: "#faf7f0", color: "#2b2620", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0 }}>
        <main style={{ maxWidth: 420, padding: 24 }}>
          <p style={{ fontFamily: "monospace", fontSize: 12, textTransform: "uppercase", letterSpacing: ".1em" }}>paperyth · error</p>
          <h1 style={{ fontWeight: 400 }}>Paperyth couldn&apos;t load</h1>
          <p>Check your connection and try again.</p>
          <button onClick={reset} style={{ padding: "8px 14px", borderRadius: 6, border: "1px solid #2b2620", background: "#2b2620", color: "#faf7f0", cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
