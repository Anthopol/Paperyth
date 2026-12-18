import Link from "next/link";
import { Logo } from "@/components/shell/logo";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
      <Logo />
      <p className="kicker">404</p>
      <h1 className="font-serif text-3xl">Nothing here</h1>
      <p className="text-muted-foreground">This page doesn&apos;t exist, or it&apos;s private. Shared pages stop working when their owner makes them private.</p>
      <div className="flex gap-2">
        <Link href="/library" className={buttonVariants()}>
          Your library
        </Link>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Home
        </Link>
      </div>
    </main>
  );
}
