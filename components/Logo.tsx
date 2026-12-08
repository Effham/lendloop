import Link from "next/link";

// Wordmark: a mint loop beside the name.
export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex min-h-11 items-center gap-2 text-lg font-medium tracking-tight">
      <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-mint">
        <span className="h-3 w-3 rounded-full border-2 border-ink" />
      </span>
      LendLoop
    </Link>
  );
}
