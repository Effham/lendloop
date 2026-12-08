"use client";

import { SignInButton, UserButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Loading } from "@/components/ui";
import { api } from "@/convex/_generated/api";

// Creates the Convex user row on first visit, then renders the page. Queries
// before that would fail with "Sign in required" because there is no row yet.
function EnsureUser({ children }: { children: ReactNode }) {
  const ensure = useMutation(api.users.ensure);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    ensure()
      .then(() => setReady(true))
      .catch(() => setFailed(true));
  }, [ensure]);
  if (failed) return <p className="text-red-700">Could not load your account. Refresh to try again.</p>;
  return ready ? <>{children}</> : <Loading />;
}

function Nav() {
  const me = useQuery(api.users.me);
  const path = usePathname();
  const links = [
    { href: "/tools", label: "All tools" },
    { href: "/listings", label: "My listings" },
    { href: "/requests", label: "My requests" },
    { href: "/incoming", label: "Incoming requests" },
    ...(me?.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  return (
    <nav className="flex flex-wrap gap-1">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`rounded-lg px-3 py-1.5 text-sm ${
            path.startsWith(l.href) ? "bg-emerald-50 font-medium text-emerald-800" : "text-stone-600 hover:bg-stone-100"
          }`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            Lend<span className="text-emerald-700">Loop</span>
          </Link>
          <Authenticated>
            <Nav />
          </Authenticated>
          <UserButton />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <AuthLoading>
          <Loading />
        </AuthLoading>
        <Unauthenticated>
          <SignInButton mode="modal">
            <button className="rounded-lg bg-emerald-700 px-4 py-2 text-white">Sign in to continue</button>
          </SignInButton>
        </Unauthenticated>
        <Authenticated>
          <EnsureUser>{children}</EnsureUser>
        </Authenticated>
      </main>
    </div>
  );
}
