"use client";

import { SignInButton } from "@clerk/nextjs";
import { AuthLoading, Unauthenticated } from "convex/react";
import type { ReactNode } from "react";

// A sign-in button that holds its place while Clerk loads: shown disabled until
// auth is known, so the layout never jumps when the real button arrives.
export function SignInSlot({
  className,
  children,
  redirectUrl = "/tools",
}: {
  className: string;
  children: ReactNode;
  redirectUrl?: string;
}) {
  return (
    <>
      <AuthLoading>
        <button disabled aria-busy="true" className={`${className} pointer-events-none cursor-wait opacity-50`}>
          {children}
        </button>
      </AuthLoading>
      <Unauthenticated>
        <SignInButton mode="modal" forceRedirectUrl={redirectUrl}>
          <button className={className}>{children}</button>
        </SignInButton>
      </Unauthenticated>
    </>
  );
}
