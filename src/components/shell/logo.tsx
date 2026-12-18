import Link from "next/link";

export function Logo({ href = "/research/new" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-mono text-sm tracking-tight">
      <span aria-hidden className="grid size-6 place-items-center rounded-[3px] bg-primary font-serif text-[15px] font-semibold text-primary-foreground">
        P
      </span>
      <span className="font-semibold">paperyth</span>
    </Link>
  );
}
