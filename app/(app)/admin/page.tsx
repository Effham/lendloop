"use client";

import { useMutation, useQuery } from "convex/react";
import { RequestCard } from "@/components/RequestCard";
import { Button, Card, CategoryTag, Empty, ErrorText, Loading, PageTitle, timeAgo, useAction } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>
      {children}
    </section>
  );
}

function Users() {
  const users = useQuery(api.users.listForAdmin);
  const setTrusted = useMutation(api.users.setTrustedLender);
  const { busy, error, run } = useAction();
  if (!users) return <Loading />;
  return (
    <Card className="divide-y divide-stone-100 p-0">
      {users.map((u) => (
        <div key={u._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="text-sm">
            <span className="font-medium">{u.name}</span>
            <span className="ml-2 text-stone-500">{u.email}</span>
            {u.role === "admin" && <span className="ml-2 rounded bg-stone-900 px-1.5 py-0.5 text-xs text-white">admin</span>}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={u.trustedLender}
              disabled={busy}
              onChange={(e) => run(() => setTrusted({ userId: u._id, trusted: e.target.checked }))}
            />
            Trusted Lender
          </label>
        </div>
      ))}
      <ErrorText error={error} />
    </Card>
  );
}

function Listings() {
  const tools = useQuery(api.tools.listForAdmin);
  const remove = useMutation(api.tools.remove);
  const { busy, error, run } = useAction();
  if (!tools) return <Loading />;
  if (tools.length === 0) return <Empty>No listings.</Empty>;
  const removeTool = (id: Id<"tools">, name: string) => {
    if (confirm(`Remove "${name}" for everyone?`)) void run(() => remove({ toolId: id }));
  };
  return (
    <Card className="divide-y divide-stone-100 p-0">
      {tools.map((t) => (
        <div key={t._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
          <div className={t.removed ? "text-stone-400 line-through" : ""}>
            <span className="font-medium">{t.name}</span> <CategoryTag category={t.category} />
            <span className="ml-2 text-stone-500">by {t.ownerName}</span>
          </div>
          {!t.removed && (
            <Button variant="danger" disabled={busy} onClick={() => removeTool(t._id, t.name)}>
              Remove
            </Button>
          )}
        </div>
      ))}
      <ErrorText error={error} />
    </Card>
  );
}

function Failures() {
  const failures = useQuery(api.automation.recentFailures);
  if (!failures) return <Loading />;
  if (failures.length === 0) return <Empty>No automation failures. Every webhook and reminder went through.</Empty>;
  return (
    <Card className="divide-y divide-stone-100 p-0">
      {failures.map((f) => (
        <div key={f._id} className="px-4 py-2.5 text-sm">
          <span className="font-medium text-red-700">{f.kind}</span>
          <span className="ml-2 text-stone-500">{timeAgo(f.at)}</span>
          <p className="text-stone-600">{f.detail}</p>
        </div>
      ))}
    </Card>
  );
}

function Loans() {
  const loans = useQuery(api.requests.allLoans);
  if (!loans) return <Loading />;
  if (loans.length === 0) return <Empty>No requests yet.</Empty>;
  return (
    <div className="space-y-3">
      {loans.map((r) => (
        <RequestCard key={r._id} r={r} who={`${r.borrowerName} from ${r.lenderName}`} />
      ))}
    </div>
  );
}

export default function AdminPage() {
  const me = useQuery(api.users.me);
  if (me === undefined) return <Loading />;
  // UX only. Every admin query and mutation checks the role again in Convex.
  if (me?.role !== "admin") return <Empty>This page is for admins.</Empty>;
  return (
    <>
      <PageTitle title="Admin" />
      <Section title="Automation failures">
        <Failures />
      </Section>
      <Section title="Neighbours">
        <Users />
      </Section>
      <Section title="All listings">
        <Listings />
      </Section>
      <Section title="All loans and requests">
        <Loans />
      </Section>
    </>
  );
}
