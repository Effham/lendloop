"use client";

import { ConvexError } from "convex/values";
import { useState, type ReactNode } from "react";
import { CATEGORIES, CONDITIONS } from "@/convex/lib/constants";
import { toast } from "sonner";

export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];
export { CATEGORIES, CONDITIONS };

// Convex errors carry either a plain message or { field, message } (convex/lib/errors.ts).
export function errorMessage(e: unknown): string {
  if (!(e instanceof ConvexError)) return "Something went wrong. Please try again.";
  return typeof e.data === "object" && e.data?.message ? String(e.data.message) : String(e.data);
}

function errorField(e: unknown): string | null {
  return e instanceof ConvexError && typeof e.data === "object" && e.data?.field ? String(e.data.field) : null;
}

// Runs a Convex call with a busy flag. Success shows a green toast when `done` is given.
// A server validation error for one field lands in `errors[field]`, shown under that field;
// any other error is a red toast.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setErrors({});
    try {
      await fn();
      if (done) toast.success(done);
      return true;
    } catch (e) {
      const field = errorField(e);
      if (field) setErrors({ [field]: errorMessage(e) });
      else toast.error(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  // Editing a field clears its error.
  const clear = (field: string) => errors[field] && setErrors({});
  return { busy, errors, clear, run };
}

// Props for an input that can show a server error: red border, and the message read out with it.
export function invalid(errors: Record<string, string>, field: string) {
  return errors[field] ? { "aria-invalid": true, "aria-describedby": `${field}-error` } : {};
}

export function FieldError({ field, errors }: { field: string; errors: Record<string, string> }) {
  if (!errors[field]) return null;
  return (
    <p id={`${field}-error`} role="alert" className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
      <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 shrink-0 fill-current">
        <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v4.5h-1.5V4.5Zm0 5.75h1.5v1.5h-1.5v-1.5Z" />
      </svg>
      {errors[field]}
    </p>
  );
}

// Shared look for text fields; turns red while the server has rejected the value.
export const fieldClass =
  "min-h-10 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm aria-invalid:border-red-500 aria-invalid:ring-2 aria-invalid:ring-red-100"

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
    primary: "bg-ink text-white hover:bg-ink-2",
    // White with a hairline, so it still reads as a button on the grey cards.
    secondary: "bg-white text-ink ring-1 ring-stone-200 hover:ring-stone-300 hover:bg-stone-50",
    danger: "bg-red-50 text-red-700 hover:bg-red-100",
  }[variant];
  return (
    <button
      className={`min-h-10 rounded-xl px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

// A scalloped seal with a tick: the Trusted Lender mark, used wherever a lender is named.
export function TrustedBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-mint whitespace-nowrap py-0.5 pr-2 pl-1 align-middle text-[11px] font-medium text-ink ${className}`}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0">
        <path
          fill="var(--color-ink)"
          d="M12 1.5l2.4 1.8 3-.3 1.1 2.8 2.8 1.1-.3 3 1.8 2.4-1.8 2.4.3 3-2.8 1.1-1.1 2.8-3-.3L12 22.5l-2.4-1.8-3 .3-1.1-2.8-2.8-1.1.3-3L1.2 12l1.8-2.4-.3-3 2.8-1.1L6.6 2.7l3 .3z"
        />
        <path d="M7.8 12.3l2.8 2.8 5.6-5.8" fill="none" stroke="var(--color-mint)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Trusted Lender
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-stone-100 p-5 ${className}`}>{children}</div>;
}

// Empty states get a toolbox drawing and an optional heading, so a blank page still feels alive.
export function Empty({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-stone-300 px-6 py-14 text-center">
      <svg aria-hidden viewBox="0 0 120 120" className="float h-28 w-28">
        <circle cx="60" cy="60" r="56" fill="var(--color-mint-soft)" />
        <rect x="24" y="50" width="72" height="42" rx="8" fill="var(--color-mint)" stroke="var(--color-ink)" strokeWidth="3" />
        <path d="M46 50v-8a6 6 0 0 1 6-6h16a6 6 0 0 1 6 6v8" fill="none" stroke="var(--color-ink)" strokeWidth="3" />
        <path d="M24 66h72" stroke="var(--color-ink)" strokeWidth="3" />
        <rect x="53" y="61" width="14" height="10" rx="3" fill="#fff" stroke="var(--color-ink)" strokeWidth="3" />
        <path d="M84 22l4 8 8 4-8 4-4 8-4-8-8-4 8-4z" fill="var(--color-ink)" className="twinkle" />
      </svg>
      {title && <p className="mt-5 text-lg font-medium text-ink">{title}</p>}
      <p className={`${title ? "mt-1" : "mt-5"} max-w-sm text-sm text-stone-500`}>{children}</p>
    </div>
  );
}

// The logo's loop, with an arc running round it, centred on the screen wherever it is rendered.
// Fades in after 200 ms so quick loads don't flash.
export function Loading() {
  return (
    <div role="status" className="loader pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center gap-4">
      <span aria-hidden className="relative grid h-14 w-14 place-items-center">
        <span className="absolute inset-0 rounded-full border-2 border-mint-soft" />
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-ink [animation-duration:0.9s]" />
        <span className="grid h-8 w-8 place-items-center rounded-full bg-mint">
          <span className="h-3.5 w-3.5 rounded-full border-2 border-ink" />
        </span>
      </span>
      <span className="text-sm text-stone-500">Loading…</span>
    </div>
  );
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-3xl sm:text-4xl">{title}</h1>
      {children}
    </div>
  );
}

export function CategoryTag({ category }: { category: string }) {
  return <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wide text-stone-600 ring-1 ring-stone-200">{category}</span>;
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-mint text-ink",
  declined: "bg-stone-200 text-stone-700",
  cancelled: "bg-stone-200 text-stone-700",
  returned: "bg-sky-100 text-sky-800",
  overdue: "bg-red-100 text-red-800",
};

export function StatusBadge({ status, overdue }: { status: string; overdue?: boolean }) {
  const key = overdue ? "overdue" : status;
  const label = overdue ? "Overdue" : status === "approved" ? "On loan" : status;
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[key]}`}>{label}</span>;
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
    <ul className="mt-3 space-y-1 border-t border-stone-200 pt-3 font-mono text-[11px] text-stone-500">
      {activity.map((a, i) => (
        <li key={i} className="flex items-center gap-2" title={a.detail ?? undefined}>
          <span className={`h-1.5 w-1.5 rounded-full ${a.status === "sent" ? "bg-mint0" : "bg-red-500"}`} />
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
  const { busy, errors, clear, run } = useAction();
  const field = `mt-1 w-full ${fieldClass}`;
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run(() => onSubmit(v), initial ? "Changes saved" : `${v.name} is listed`)) && !initial) {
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
          onChange={(e) => {
            setV({ ...v, name: e.target.value });
            clear("name");
          }}
          placeholder="Cordless drill"
          {...invalid(errors, "name")}
        />
        <FieldError field="name" errors={errors} />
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
          onChange={(e) => {
            setV({ ...v, description: e.target.value });
            clear("description");
          }}
          placeholder="What's included, anything a borrower should know"
          {...invalid(errors, "description")}
        />
        <FieldError field="description" errors={errors} />
      </label>
      <div className="flex items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={busy} className="flex-1">
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
