"use client";

import { AuthLoading, Unauthenticated } from "convex/react";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

// A sign-in button that holds its place while Clerk loads: shown disabled until
// auth is known, so the layout never jumps. Clicking opens the animated AuthModal.
export function SignInSlot({
  className,
  children,
  redirectUrl = "/tools",
}: {
  className: string;
  children: ReactNode;
  redirectUrl?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const open = () =>
    router.push(`${pathname}?${new URLSearchParams({ auth: "sign-in", next: redirectUrl })}`, { scroll: false });
  return (
    <>
      <AuthLoading>
        <button disabled aria-busy="true" className={`${className} pointer-events-none cursor-wait opacity-50`}>
          {children}
        </button>
      </AuthLoading>
      <Unauthenticated>
        <button type="button" onClick={open} className={className}>
          {children}
        </button>
      </Unauthenticated>
    </>
  );
}
