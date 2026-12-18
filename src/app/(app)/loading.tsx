/** Shown while a signed-in page loads on the server. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-8 md:px-8" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="h-3 w-24 animate-pulse rounded bg-muted" />
      <div className="h-8 w-2/3 animate-pulse rounded bg-muted" />
      <div className="space-y-2 pt-4">
        {[100, 92, 96, 70].map((w) => (
          <div key={w} className="h-3 animate-pulse rounded bg-muted" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}
