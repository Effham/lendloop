"use client";

import { UserButton, useUser } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated, useMutation, useQuery } from "convex/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { SignInSlot } from "@/components/SignInSlot";
import { Loading } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { avatarFor } from "@/lib/avatar";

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

// A small mint count on the Incoming requests tab: requests waiting for you. It springs in,
// the number rolls when it changes, and it goes away at zero. Convex pushes new requests
// live, so it updates without a refresh.
function CountBadge({ count }: { count: number }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {count > 0 && (
        <motion.span
          key="badge"
          className="relative ml-2 inline-flex h-5 min-w-5 items-center justify-center overflow-hidden rounded-full bg-mint px-1.5 text-[11px] font-semibold tabular-nums text-ink"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0, opacity: 0 }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 22 }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={count}
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -10, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
            >
              {count}
            </motion.span>
          </AnimatePresence>
          <span className="sr-only"> waiting for you</span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function Nav() {
  const me = useQuery(api.users.me);
  const waiting = useQuery(api.requests.pendingIncomingCount) ?? 0;
  const path = usePathname();
  const reduce = useReducedMotion();
  const links = [
    { href: "/tools", label: "All tools" },
    { href: "/listings", label: "My listings" },
    { href: "/requests", label: "My requests" },
    { href: "/incoming", label: "Incoming requests", count: waiting },
    ...(me?.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  return (
    <nav aria-label="Main" className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
      {links.map((l) => {
        const active = path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm transition-colors duration-300 ${
              active ? "text-white" : "text-stone-600 hover:bg-stone-100 hover:text-ink"
            }`}
          >
            {/* One pill shared by all links: Motion slides it to the active one. */}
            {active && (
              <motion.span
                layoutId="nav-pill"
                aria-hidden
                className="absolute inset-0 rounded-full bg-ink"
                transition={{ duration: reduce ? 0 : 0.45, ease: [0.4, 0, 0.2, 1] }}
              />
            )}
            <span className="relative flex items-center">
              {l.label}
              {"count" in l && <CountBadge count={l.count ?? 0} />}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

// Clerk's account menu. Without an uploaded photo it shows a DiceBear face, seeded by
// the user's Clerk id, in both the button and the menu's header.
function AccountButton() {
  const { user } = useUser();
  if (!user || user.hasImage) return <UserButton />;
  const face = { backgroundImage: `url("${avatarFor(user.id)}")`, backgroundSize: "cover" };
  return (
    <UserButton
      appearance={{
        elements: {
          avatarBox: face,
          avatarImage: { opacity: 0 },
          userPreviewAvatarBox: face,
          userPreviewAvatarImage: { opacity: 0 },
        },
      }}
    />
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-3 md:grid-cols-[auto_1fr_auto]">
          <Logo />
          <div className="order-3 col-span-2 min-w-0 md:order-none md:col-span-1">
            <Authenticated>
              <Nav />
            </Authenticated>
          </div>
          <AccountButton />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-10 sm:py-14">
        <AuthLoading>
          <Loading />
        </AuthLoading>
        <Unauthenticated>
          <SignInSlot redirectUrl={path} className="min-h-11 rounded-xl bg-ink px-5 py-2 font-medium text-white hover:bg-ink-2">
            Sign in to continue
          </SignInSlot>
        </Unauthenticated>
        <Authenticated>
          <EnsureUser>{children}</EnsureUser>
        </Authenticated>
      </main>
    </div>
  );
}
