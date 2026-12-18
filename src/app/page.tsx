import Link from "next/link";
import { redirect } from "next/navigation";
import { optionalUserId } from "@/lib/auth/session";
import { Logo } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { buttonVariants } from "@/components/ui/button";

export default async function Home() {
  if (await optionalUserId()) redirect("/research/new");
  return (
    <div className="grid-paper flex min-h-dvh flex-col">
      <header className="flex h-12 items-center justify-between px-4">
        <Logo href="/" />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-16">
        <p className="kicker">a research instrument for art scholarship</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight md:text-5xl">
          From a research idea to a long, cited synthesis of real papers.
        </h1>
        <p className="mt-5 max-w-xl font-serif text-lg text-muted-foreground">
          Paperyth finds scholarship in art history, African art and heritage, museums, provenance and the art market.
          You curate the papers. It writes a synthesis in which every claim cites a real source. Then you edit it,
          annotate it, listen to it, quiz yourself on it and publish it.
        </p>
        <div className="mt-8 flex gap-3">
          <Link href="/sign-in" className={buttonVariants({ size: "lg" })}>
            Sign in
          </Link>
        </div>
        <dl className="meta mt-14 grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ["sources", "OpenAlex · CORE"],
            ["citations", "validated, never invented"],
            ["audio", "narrator or two hosts"],
            ["export", "PDF · public page"],
          ].map(([k, v]) => (
            <div key={k} className="border-t pt-2">
              <dt className="uppercase">{k}</dt>
              <dd className="text-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </main>
    </div>
  );
}
