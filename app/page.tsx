"use client";

import { SignInButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated, useQuery } from "convex/react";
import Link from "next/link";
import { CategoryTag, Loading } from "@/components/ui";
import { api } from "@/convex/_generated/api";

export default function Home() {
  // Public query: name and category only, no owner details.
  const tools = useQuery(api.tools.publicAvailable);

  return (
    <main className="mx-auto max-w-4xl px-4 py-12">
      <header className="mb-12 flex items-center justify-between">
        <span className="text-lg font-semibold tracking-tight">
          Lend<span className="text-emerald-700">Loop</span>
        </span>
        <AuthLoading>
          <span className="text-sm text-stone-400">…</span>
        </AuthLoading>
        <Authenticated>
          <Link href="/tools" className="text-sm font-medium text-emerald-700 hover:underline">
            Open the board →
          </Link>
        </Authenticated>
      </header>

      <section className="mb-14 text-center">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Borrow what you need.
          <br />
          <span className="text-emerald-700">Lend what you don&apos;t.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-stone-600">
          LendLoop is a tool-lending board for your neighbourhood. List the drill you use twice a year, borrow
          the tent you need for one weekend.
        </p>
        <div className="mt-8">
          <Unauthenticated>
            <SignInButton mode="modal" forceRedirectUrl="/tools">
              <button className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800">
                Sign in to lend or borrow
              </button>
            </SignInButton>
          </Unauthenticated>
          <Authenticated>
            <Link
              href="/tools"
              className="inline-block rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800"
            >
              Go to the board
            </Link>
          </Authenticated>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-stone-500">Available right now</h2>
        {tools === undefined ? (
          <Loading />
        ) : tools.length === 0 ? (
          <p className="text-stone-500">Nothing listed yet. Be the first to lend something.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {tools.map((t) => (
              <li
                key={t._id}
                className="flex items-center justify-between rounded-lg border border-stone-200 bg-white px-4 py-3"
              >
                <span className="font-medium">{t.name}</span>
                <CategoryTag category={t.category} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
