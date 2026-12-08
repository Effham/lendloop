// Where to land after sign-in. Only same-site paths, so `?next=` can't send users off-site.
// Browsers read "//host" and "/\host" as another site, so both are refused.
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/tools";
}
