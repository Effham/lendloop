import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Host_Grotesk, JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
import { Toaster } from "sonner";
import { AuthModal } from "@/components/AuthModal";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import "./globals.css";

const host = Host_Grotesk({ variable: "--font-host", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "LendLoop: tool lending for your neighbourhood",
  description: "Borrow what you need. Lend what you don't. A tool-lending board for your street.",
};

// Clerk's forms in the LendLoop palette; the card sits flat inside our own modal.
// signInUrl/signUpUrl point Clerk at that modal, so every step of a sign-in or sign-up
// (email code, bot check, after Google) stays in the app instead of falling back to
// Clerk's hosted pages.
const clerkAppearance = {
  variables: {
    colorPrimary: "#232323",
    colorForeground: "#232323",
    colorMutedForeground: "#686868",
    colorBackground: "#ffffff",
    colorInput: "#ffffff",
    colorRing: "#a1ffcb",
    borderRadius: "0.75rem",
    fontFamily: "var(--font-host), system-ui, sans-serif",
  },
  elements: {
    rootBox: { width: "100%" },
    cardBox: { width: "100%", boxShadow: "none", border: "none" },
    card: { boxShadow: "none" },
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${host.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full bg-white text-ink">
        <ClerkProvider appearance={clerkAppearance} signInUrl="/?auth=sign-in" signUpUrl="/?auth=sign-up">
          <ConvexClientProvider>
            {children}
            <Suspense>
              <AuthModal />
            </Suspense>
            <Toaster
              position="top-right"
              richColors
              // Below the sticky header, so a toast never covers the nav or the account button.
              offset={{ top: 84, right: 24 }}
              mobileOffset={{ top: 144 }}
              toastOptions={{ style: { fontFamily: "var(--font-host), system-ui, sans-serif", borderRadius: "0.75rem" } }}
            />
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
