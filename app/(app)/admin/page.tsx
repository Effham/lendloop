"use client";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { RequestCard } from "@/components/RequestCard";
import { Button, Card, CategoryTag, Empty, Loading, PageTitle, timeAgo, useAction } from "@/components/ui";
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
  const { busy, run } = useAction();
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
              onChange={(e) => run(
                  () => setTrusted({ userId: u._id, trusted: e.target.checked }),
                  e.target.checked ? `${u.name} is now a Trusted Lender` : `${u.name} is no longer a Trusted Lender`,
                )}
            />
            Trusted Lender
          </label>
        </div>
      ))}
    </Card>
  );
}

function Listings() {
  const tools = useQuery(api.tools.listForAdmin);
  const remove = useMutation(api.tools.remove);
  const { busy, run } = useAction();
  if (!tools) return <Loading />;
  if (tools.length === 0) return <Empty>No listings.</Empty>;
  const removeTool = (id: Id<"tools">, name: string) => {
    if (confirm(`Remove "${name}" for everyone?`)) void run(() => remove({ toolId: id }), `${name} removed for everyone`);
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
  const router = useRouter();
  const denied = me !== undefined && me?.role !== "admin";
  // A non-admin is sent back to All tools with a toast saying why. This is only the UX:
  // the lock is in Convex, where every admin query and mutation checks the role itself.
  useEffect(() => {
    if (!denied) return;
    toast.error("You're not authorised to view the Admin page.", { id: "admin-denied" });
    router.replace("/tools");
  }, [denied, router]);
  if (me === undefined || denied) return <Loading />;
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
