"use client";

import { ConvexError } from "convex/values";
import { useState, type ReactNode } from "react";
import { CATEGORIES, CONDITIONS } from "@/convex/lib/constants";

export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];
export { CATEGORIES, CONDITIONS };

export function errorMessage(e: unknown): string {
  if (e instanceof ConvexError) return String(e.data);
  return "Something went wrong. Please try again.";
}

// Wraps a mutation call with a busy flag and a readable error.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

export function formatDate(iso: string): string {
  return new Date(iso + "T00:00:00Z").toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) {
  const styles = {
    primary: "bg-emerald-700 text-white hover:bg-emerald-800",
    secondary: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-100",
    danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
  }[variant];
  return (
    <button
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-stone-200 bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

export function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {error}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-stone-500">{children}</p>;
}

export function Loading() {
  return <p className="text-stone-500">Loading…</p>;
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </div>
  );
}

export function CategoryTag({ category }: { category: string }) {
  return <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600 capitalize">{category}</span>;
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-stone-200 text-stone-700",
  cancelled: "bg-stone-200 text-stone-700",
  returned: "bg-sky-100 text-sky-800",
  overdue: "bg-red-100 text-red-800",
};

export function StatusBadge({ status, overdue }: { status: string; overdue?: boolean }) {
  const key = overdue ? "overdue" : status;
  const label = overdue ? "Overdue" : status === "approved" ? "On loan" : status;
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[key]}`}>{label}</span>;
}

type Activity = { kind: string; status: string; detail: string | null; at: number };

function describe(a: Activity): string {
  const ok = a.status === "sent";
  switch (a.kind) {
    case "reminder":
      return ok ? "Overdue reminder sent" : "Overdue reminder failed";
    case "notification":
      return ok ? "Notification sent" : "Notification failed";
    case "webhook":
      return "Could not reach the notification service";
    default:
      return "Automation error";
  }
}

export function ActivityList({ activity }: { activity: Activity[] }) {
  if (activity.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1 border-t border-stone-100 pt-3 text-xs text-stone-500">
      {activity.map((a, i) => (
        <li key={i} className="flex items-center gap-2" title={a.detail ?? undefined}>
          <span className={`h-1.5 w-1.5 rounded-full ${a.status === "sent" ? "bg-emerald-500" : "bg-red-500"}`} />
          {describe(a)} {timeAgo(a.at)}
        </li>
      ))}
    </ul>
  );
}

export type ToolInput = { name: string; category: Category; condition: Condition; description: string };

export function ToolForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: ToolInput;
  submitLabel: string;
  onSubmit: (v: ToolInput) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [v, setV] = useState<ToolInput>(
    initial ?? { name: "", category: "power tools", condition: "good", description: "" },
  );
  const { busy, error, run } = useAction();
  const field = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm";
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => onSubmit(v)) && !initial) {
          setV({ name: "", category: v.category, condition: "good", description: "" });
        }
      }}
    >
      <label className="text-sm sm:col-span-2">
        Name
        <input
          className={field}
          required
          maxLength={80}
          value={v.name}
          onChange={(e) => setV({ ...v, name: e.target.value })}
          placeholder="Cordless drill"
        />
      </label>
      <label className="text-sm">
        Category
        <select
          className={`${field} capitalize`}
          value={v.category}
          onChange={(e) => setV({ ...v, category: e.target.value as Category })}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Condition
        <select
          className={`${field} capitalize`}
          value={v.condition}
          onChange={(e) => setV({ ...v, condition: e.target.value as Condition })}
        >
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm sm:col-span-2">
        Short description
        <textarea
          className={field}
          required
          maxLength={500}
          rows={2}
          value={v.description}
          onChange={(e) => setV({ ...v, description: e.target.value })}
          placeholder="What's included, anything a borrower should know"
        />
      </label>
      <div className="flex items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <ErrorText error={error} />
      </div>
    </form>
  );
}
