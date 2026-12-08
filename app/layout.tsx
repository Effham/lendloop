import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Host_Grotesk, JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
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
        <ClerkProvider appearance={clerkAppearance}>
          <ConvexClientProvider>
            {children}
            <Suspense>
              <AuthModal />
            </Suspense>
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
