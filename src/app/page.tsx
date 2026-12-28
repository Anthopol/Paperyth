import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BookOpenCheck, Headphones, Library, Network, PenLine, Search, ShieldCheck, Sparkles } from "lucide-react";
import { optionalUserId, supabaseConfigured } from "@/lib/auth/session";
import { getSettings } from "@/lib/settings";
import { Logo } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { buttonVariants } from "@/components/ui/button";

const STEPS = [
  { icon: PenLine, title: "Describe your idea", body: "Type or say a topic, a question, or a thesis you want to test. Any field." },
  { icon: Search, title: "Real papers are found", body: "Paperyth searches OpenAlex and CORE, hundreds of millions of scholarly works, and favours open-access papers it can read in full." },
  { icon: BookOpenCheck, title: "You choose what counts", body: "Review the proposed set: keep, remove, search for more or add your own PDFs." },
  { icon: Sparkles, title: "Get a cited review", body: "A long, structured synthesis where every claim points to a paper in your set. Nothing is made up." },
];

const FEATURES = [
  { icon: ShieldCheck, title: "Citations you can trust", body: "Every citation is checked against your paper set before you see it. A claim that can't be traced to a source doesn't get through." },
  { icon: Headphones, title: "Listen to it", body: "A narrator or a two-host conversation, generated on your own device. Download it as an MP3." },
  { icon: BookOpenCheck, title: "Make it stick", body: "Quizzes from your own research, with spaced review so you remember what you read." },
  { icon: Network, title: "See connections", body: "A knowledge map shows how papers and ideas link up across everything you've researched." },
  { icon: Library, title: "Your library", body: "Edit, annotate, tag and search all your research. Export to PDF or publish a public page." },
  { icon: PenLine, title: "Your voice", body: "Rewrite any section yourself, keep notes beside it, and compare your edits with the original." },
];

const FAQ = [
  ["What can I research?", "Anything with scholarly literature: history, art, science, health, policy, education, business and more. Paperyth adapts to the field of your idea."],
  ["Where do the papers come from?", "OpenAlex and CORE, two large open catalogues of academic work. Open-access papers are read in full; others are summarised from their abstract, and Paperyth tells you which is which."],
  ["Can the AI invent sources?", "No. The writer can only cite papers in your set, using reference tokens that are checked by the server before anything is shown or saved."],
  ["Is my research private?", "Yes. Everything is private until you choose to publish it."],
];

export default async function Landing() {
  if (await optionalUserId()) redirect("/home");
  const settings = supabaseConfigured() ? await getSettings().catch(() => null) : null;
  const inviteOnly = settings?.invite_only ?? false;
  const pricing = settings?.payments_enabled ?? false;
  const cta = inviteOnly ? "Request access" : "Start researching, free";

  return (
    <div className="grid-paper min-h-dvh">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-6xl items-center gap-3 px-4">
          <Logo href="/" />
          <nav className="ml-auto flex items-center gap-1 text-sm" aria-label="Site">
            <a href="#how" className="hidden rounded-md px-2 py-1 text-muted-foreground hover:text-foreground sm:inline">
              How it works
            </a>
            <a href="#faq" className="hidden rounded-md px-2 py-1 text-muted-foreground hover:text-foreground sm:inline">
              FAQ
            </a>
            {pricing && (
              <Link href="/pricing" className="hidden rounded-md px-2 py-1 text-muted-foreground hover:text-foreground sm:inline">
                Pricing
              </Link>
            )}
            <Link href="/sign-in" className="rounded-md px-2 py-1 hover:bg-muted">
              Sign in
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-[1.1fr_1fr] md:py-24">
          <div>
            <p className="kicker">research, from idea to cited review</p>
            <h1 className="mt-3 font-serif text-4xl leading-[1.1] md:text-6xl">Turn a research idea into a review of real papers.</h1>
            <p className="mt-5 max-w-xl font-serif text-lg text-muted-foreground md:text-xl">
              Paperyth finds the papers, reads them, and writes a long, structured review in which every claim cites a real source. Then you
              edit it, listen to it, quiz yourself on it, and share it.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/sign-in" className={buttonVariants({ size: "lg" })}>
                {cta} <ArrowRight />
              </Link>
              <a href="#how" className={buttonVariants({ size: "lg", variant: "outline" })}>
                See how it works
              </a>
            </div>
            <p className="meta mt-4">{inviteOnly ? "Invite-only for now. Join the waitlist and we'll email you." : "No card needed. Sign in with Google or an email link."}</p>
          </div>

          {/* A sample of the output: what a cited paragraph looks like. */}
          <figure className="rounded-xl border bg-card p-5 shadow-sm md:p-6" aria-label="Example of a cited review">
            <p className="meta mb-3 flex items-center justify-between">
              <span>example · §2 · the restitution debate</span>
              <span className="text-ok">12 citations checked ✓</span>
            </p>
            <div className="paper-prose space-y-3 font-serif text-[15px] leading-relaxed">
              <p>
                Calls for the return of the Benin Bronzes gained force after 2017, when museums began publishing full inventories of their holdings{" "}
                <span className="cite-chip">P3</span>. Scholars disagree on whether loans or full restitution should come first{" "}
                <span className="cite-chip">P7</span> <span className="cite-chip">P12</span>, but most agree that provenance research must be shared openly{" "}
                <span className="cite-chip">P1</span>.
              </p>
              <p className="text-muted-foreground">
                The question is no longer whether objects will return, but how institutions rebuild trust with the communities they were taken from{" "}
                <span className="cite-chip">P9</span>.
              </p>
            </div>
            <figcaption className="meta mt-4 border-t pt-3">Each chip opens the paper it cites, with a note on whether it was read in full or from its abstract.</figcaption>
          </figure>
        </section>

        <section id="how" className="border-y bg-background/70">
          <div className="mx-auto max-w-6xl px-4 py-14 md:py-20">
            <p className="kicker">how it works</p>
            <h2 className="mt-2 font-serif text-3xl md:text-4xl">Four steps, a few minutes.</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-4">
              {STEPS.map(({ icon: Icon, title, body }, i) => (
                <li key={title} className="rounded-lg border bg-card p-4">
                  <p className="meta">{String(i + 1).padStart(2, "0")}</p>
                  <Icon className="mt-2 size-5 text-cite" />
                  <p className="mt-2 font-medium">{title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 md:py-20">
          <p className="kicker">what you get</p>
          <h2 className="mt-2 font-serif text-3xl md:text-4xl">More than a summary.</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-lg border bg-card p-5">
                <Icon className="size-5 text-cite" />
                <p className="mt-3 font-medium">{title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
          <dl className="meta mt-12 grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              ["sources", "OpenAlex · CORE"],
              ["citations", "checked, never invented"],
              ["audio", "narrator or two hosts"],
              ["export", "PDF · public page"],
            ].map(([k, v]) => (
              <div key={k} className="border-t pt-2">
                <dt className="uppercase">{k}</dt>
                <dd className="text-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="faq" className="border-t bg-background/70">
          <div className="mx-auto max-w-3xl px-4 py-14 md:py-20">
            <p className="kicker">questions</p>
            <h2 className="mt-2 font-serif text-3xl">Good to know</h2>
            <div className="mt-6 divide-y rounded-lg border bg-card">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group px-4 py-3">
                  <summary className="cursor-pointer list-none font-medium marker:hidden">
                    <span className="mr-2 font-mono text-cite group-open:hidden">+</span>
                    <span className="mr-2 hidden font-mono text-cite group-open:inline">−</span>
                    {q}
                  </summary>
                  <p className="mt-2 text-sm text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 text-center md:py-24">
          <h2 className="font-serif text-3xl md:text-4xl">Start with one question.</h2>
          <p className="mx-auto mt-3 max-w-lg font-serif text-lg text-muted-foreground">Paperyth does the searching and the first draft. You do the thinking.</p>
          <Link href="/sign-in" className={buttonVariants({ size: "lg", className: "mt-6" })}>
            {cta} <ArrowRight />
          </Link>
        </section>
      </main>

      <footer className="border-t">
        <div className="meta mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-6">
          <span>© {new Date().getFullYear()} Paperyth</span>
          <span>Papers from OpenAlex and CORE</span>
          {pricing && <Link href="/pricing" className="hover:text-foreground">Pricing</Link>}
          <Link href="/sign-in" className="ml-auto hover:text-foreground">
            Sign in
          </Link>
        </div>
      </footer>
    </div>
  );
}
