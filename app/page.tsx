"use client";

import { SignInButton } from "@clerk/nextjs";
import { Authenticated, Unauthenticated, useQuery } from "convex/react";
import Link from "next/link";
import { useState, type PointerEvent, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { CategoryTag, Loading } from "@/components/ui";
import { api } from "@/convex/_generated/api";

function PrimaryAction() {
  return (
    <>
      <Unauthenticated>
        <SignInButton mode="modal" forceRedirectUrl="/tools">
          <button className="min-h-12 rounded-xl bg-ink px-6 font-medium text-white hover:bg-ink-2">
            Sign in to lend or borrow
          </button>
        </SignInButton>
      </Unauthenticated>
      <Authenticated>
        <Link
          href="/tools"
          className="btn inline-flex min-h-12 items-center rounded-xl bg-ink px-6 font-medium text-white hover:bg-ink-2"
        >
          Open the board
        </Link>
      </Authenticated>
    </>
  );
}

// The board as it looks signed in, drawn in HTML. Rows match the seed data.
const BOARD = [
  { name: "Cordless drill", category: "power tools", owner: "Alice", trusted: false, state: "Available" },
  { name: "Hedge trimmer", category: "garden", owner: "Ben", trusted: true, state: "On loan until 14 Dec" },
  { name: "4-person tent", category: "camping", owner: "Chloe", trusted: false, state: "Booked from 20 Dec" },
  { name: "Stand mixer", category: "kitchen", owner: "Ben", trusted: true, state: "Available" },
  { name: "Pressure washer", category: "cleaning", owner: "Alice", trusted: false, state: "Available" },
];

function BoardWindow() {
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-30px_rgba(0,0,0,0.35)] ring-1 ring-black/5">
      <div className="flex items-center gap-1.5 border-b border-stone-200 px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
        <span className="ml-3 font-mono text-xs text-stone-500">lendloop / all tools</span>
      </div>
      <div className="flex gap-1.5 overflow-hidden px-5 pt-5 pr-12 pb-3">
        {["All", "Power tools", "Garden", "Camping", "Kitchen"].map((c, i) => (
          <span
            key={c}
            className={`shrink-0 rounded-full px-3 py-1 text-xs ${i === 0 ? "bg-ink text-white" : "bg-stone-100 text-stone-600"}`}
          >
            {c}
          </span>
        ))}
      </div>
      <ul className="px-5 pr-12 pb-6">
        {BOARD.map((t) => (
          <li key={t.name} className="flex items-center gap-4 border-t border-stone-100 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{t.name}</p>
              <p className="text-xs text-stone-500">
                {t.owner}
                {t.trusted && <span className="ml-1.5 rounded bg-mint px-1.5 py-px text-[11px] text-ink">Trusted lender</span>}
              </p>
            </div>
            <span className="hidden sm:inline">
              <CategoryTag category={t.category} />
            </span>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                t.state === "Available" ? "bg-mint text-ink" : "bg-stone-100 text-stone-600"
              }`}
            >
              {t.state}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// The result card: its three steps arrive once on load and again when the pointer enters.
function ApprovedCard() {
  const [run, setRun] = useState(0);
  const steps = ["Chloe asked for 12 to 14 Dec", "Ben approved the request", "Both got an email from n8n"];
  return (
    <div
      onPointerEnter={() => setRun((r) => r + 1)}
      className="w-[300px] rounded-2xl bg-white p-4 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.4)] ring-1 ring-black/5"
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Hedge trimmer</p>
        <span className="rounded-full bg-mint px-2.5 py-0.5 text-xs font-medium">On loan</span>
      </div>
      <ol key={run} className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li
            key={s}
            className="enter flex items-center gap-2 text-xs text-stone-600"
            style={{ animationDelay: `${400 + i * 700}ms` }}
          >
            <span className="grid h-4 w-4 place-items-center rounded-full bg-ink text-[9px] text-white">✓</span>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

// Cursor spotlight: a soft light with a dot grid follows the pointer over the art frame.
function Spotlight({ children }: { children: ReactNode }) {
  function move(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mo-x", `${((e.clientX - r.left) / r.width) * 100}%`);
    e.currentTarget.style.setProperty("--mo-y", `${((e.clientY - r.top) / r.height) * 100}%`);
  }
  function leave(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.style.removeProperty("--mo-x");
    e.currentTarget.style.removeProperty("--mo-y");
  }
  return (
    <div onPointerMove={move} onPointerLeave={leave} className="spotlight relative isolate overflow-hidden rounded-3xl">
      {children}
    </div>
  );
}

function Hero() {
  return (
    <section className="flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
        <Logo />
        <Unauthenticated>
          <SignInButton mode="modal" forceRedirectUrl="/tools">
            <button className="min-h-11 rounded-xl px-4 text-sm font-medium hover:bg-stone-100">Sign in</button>
          </SignInButton>
        </Unauthenticated>
        <Authenticated>
          <Link href="/tools" className="btn flex min-h-11 items-center rounded-xl px-4 text-sm font-medium hover:bg-stone-100">
            Open the board
          </Link>
        </Authenticated>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-10 px-5 pt-6 pb-10 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:py-12">
        <div className="lg:col-span-5">
          <h1 className="enter text-[40px] leading-[1.02] tracking-[-0.04em] sm:text-6xl lg:text-[64px]">
            Borrow what you need. <span className="text-stone-500">Lend what you don&apos;t.</span>
          </h1>
          <p className="enter enter-2 mt-6 max-w-md text-lg leading-relaxed text-stone-600">
            LendLoop is a tool-lending board for your street. List the drill you use twice a year. Borrow the tent for
            one weekend.
          </p>
          <div className="enter enter-3 mt-8 flex flex-wrap gap-3">
            <PrimaryAction />
            <a
              href="#available"
              className="btn inline-flex min-h-12 items-center rounded-xl bg-stone-100 px-6 font-medium hover:bg-stone-200"
            >
              See what&apos;s listed
            </a>
          </div>
          <p className="enter enter-3 mt-6 font-mono text-xs text-stone-500">
            Free. Loans up to 30 days. The lender approves each one.
          </p>
        </div>

        <div className="enter enter-2 lg:col-span-6 lg:col-start-7">
          <Spotlight>
            <div className="relative h-[300px] bg-[#dfeee4] sm:h-[460px] lg:h-[620px]">
              <div className="absolute top-8 -right-7 left-8 sm:top-12 sm:left-12 lg:top-16 lg:left-16">
                <BoardWindow />
              </div>
              <div className="absolute bottom-8 left-8 hidden sm:block">
                <ApprovedCard />
              </div>
            </div>
          </Spotlight>
        </div>
      </div>
    </section>
  );
}

function Available() {
  // Public query: name and category only, no owner details.
  const tools = useQuery(api.tools.publicAvailable);
  return (
    <section id="available" className="scroll-mt-4 bg-stone-100 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="max-w-xl text-4xl sm:text-5xl">Tools on the board right now</h2>
          <p className="max-w-sm text-stone-600">Sign in to see who lends each one and when it&apos;s free.</p>
        </div>
        <div className="mt-12">
          {tools === undefined ? (
            <Loading />
          ) : tools.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-stone-300 p-10 text-center text-stone-500">
              Nothing listed yet. The first drill on the board could be yours.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((t) => (
                <li key={t._id} className="lift flex min-h-20 items-center justify-between gap-3 rounded-2xl bg-white px-5 py-4">
                  <span className="font-medium">{t.name}</span>
                  <CategoryTag category={t.category} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  {
    title: "List a tool",
    text: "Name, category, condition and a line on what comes with it. Edit or remove it any time.",
    ui: (
      <div className="space-y-2 text-sm">
        <div className="rounded-lg border border-stone-300 bg-white px-3 py-2">Ladder, 3 m extension</div>
        <div className="flex gap-2">
          <div className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-600">Hand tools</div>
          <div className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-600">Good</div>
        </div>
      </div>
    ),
  },
  {
    title: "Ask for the dates",
    text: "Pick a start and end date, up to 30 days. Dates that clash with an approved loan are refused.",
    ui: (
      <div className="flex items-center gap-2 font-mono text-sm">
        <span className="rounded-lg bg-white px-3 py-2 ring-1 ring-stone-300">12 Dec</span>
        <span className="text-stone-400">to</span>
        <span className="rounded-lg bg-white px-3 py-2 ring-1 ring-stone-300">14 Dec</span>
      </div>
    ),
  },
  {
    title: "Lend it, get it back",
    text: "The owner approves or declines. If a loan runs late, the borrower gets a reminder each morning.",
    ui: (
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 ring-1 ring-stone-200">
          Camping stove <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">Overdue</span>
        </div>
        <p className="flex items-center gap-2 font-mono text-[11px] text-stone-500">
          <span className="h-1.5 w-1.5 rounded-full bg-mint-deep" /> Overdue reminder sent 09:00
        </p>
      </div>
    ),
  },
];

function HowItWorks() {
  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <h2 className="max-w-2xl text-4xl sm:text-5xl">One loan in three steps</h2>
        <ol className="mt-12 grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col rounded-3xl bg-stone-100 p-6">
              <span className="font-mono text-xs text-stone-500">0{i + 1}</span>
              <h3 className="mt-2 text-2xl">{s.title}</h3>
              <p className="mt-2 text-stone-600">{s.text}</p>
              <div className="mt-auto pt-8">{s.ui}</div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Close() {
  return (
    <section className="bg-ink py-24 text-white sm:py-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <p className="max-w-4xl text-5xl leading-[1.02] font-medium tracking-[-0.04em] sm:text-7xl">
          The ladder you need is <span className="text-mint">probably three doors down.</span>
        </p>
        <div className="mt-10">
          <Unauthenticated>
            <SignInButton mode="modal" forceRedirectUrl="/tools">
              <button className="min-h-12 rounded-xl bg-mint px-6 font-medium text-ink hover:bg-white">
                Sign in to lend or borrow
              </button>
            </SignInButton>
          </Unauthenticated>
          <Authenticated>
            <Link
              href="/tools"
              className="btn inline-flex min-h-12 items-center rounded-xl bg-mint px-6 font-medium text-ink hover:bg-white"
            >
              Open the board
            </Link>
          </Authenticated>
        </div>
        <p className="mt-24 border-t border-white/15 pt-6 font-mono text-xs text-white/50">
          LendLoop. Built with Next.js, Clerk, Convex and n8n.
        </p>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <main>
      <Hero />
      <Available />
      <HowItWorks />
      <Close />
    </main>
  );
}
