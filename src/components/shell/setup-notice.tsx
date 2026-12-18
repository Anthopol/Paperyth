export function SetupNotice() {
  return (
    <main id="main" className="mx-auto max-w-xl px-6 py-24">
      <p className="kicker">setup required</p>
      <h1 className="mt-2 font-serif text-3xl">Paperyth isn&apos;t connected to Supabase yet</h1>
      <p className="mt-4 text-muted-foreground">
        Copy <code className="font-mono">.env.example</code> to <code className="font-mono">.env.local</code>, fill in
        the Supabase URL and keys, run the migration in <code className="font-mono">supabase/migrations</code>, then
        restart <code className="font-mono">npm run dev</code>. See <code className="font-mono">docs/PROGRESS.md</code> →
        &ldquo;Manual setup&rdquo;.
      </p>
    </main>
  );
}
