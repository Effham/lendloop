"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import {
  Button,
  Card,
  CATEGORIES,
  CategoryTag,
  type Category,
  Empty,
  ErrorText,
  formatDate,
  Loading,
  PageTitle,
  ToolForm,
  useAction,
} from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

function today(offset = 0) {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

function BorrowForm({ toolId, onSent, onCancel }: { toolId: Id<"tools">; onSent: () => void; onCancel: () => void }) {
  const create = useMutation(api.requests.create);
  const [startDate, setStart] = useState(today(1));
  const [endDate, setEnd] = useState(today(3));
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAction();
  const field = "min-h-10 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm";
  return (
    <form
      className="mt-3 space-y-2 border-t border-stone-100 pt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => create({ toolId, startDate, endDate, message: message || undefined }))) onSent();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 text-xs text-stone-600">
          From
          <input type="date" className={`${field} mt-1 block w-full min-w-0`} min={today()} value={startDate} onChange={(e) => setStart(e.target.value)} required />
        </label>
        <label className="min-w-0 text-xs text-stone-600">
          Until
          <input type="date" className={`${field} mt-1 block w-full min-w-0`} min={startDate} value={endDate} onChange={(e) => setEnd(e.target.value)} required />
        </label>
      </div>
      <input
        className={`${field} block w-full min-w-0`}
        maxLength={300}
        placeholder="Optional note to the lender"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={busy}>
          Send request
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <ErrorText error={error} />
    </form>
  );
}

export default function ToolsPage() {
  const [category, setCategory] = useState<Category | undefined>();
  const tools = useQuery(api.tools.list, { category });
  const createTool = useMutation(api.tools.create);
  const [showForm, setShowForm] = useState(false);
  const [borrowing, setBorrowing] = useState<Id<"tools"> | null>(null);
  const [sent, setSent] = useState<Id<"tools"> | null>(null);

  return (
    <>
      <PageTitle title="All tools">
        <Button onClick={() => setShowForm((s) => !s)}>{showForm ? "Close" : "List a tool"}</Button>
      </PageTitle>

      {showForm && (
        <Card className="mb-6">
          <ToolForm
            submitLabel="List tool"
            onSubmit={async (v) => {
              await createTool(v);
              setShowForm(false);
            }}
          />
        </Card>
      )}

      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        {[undefined, ...CATEGORIES].map((c) => (
          <button
            key={c ?? "all"}
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={`rounded-full px-3 py-1 text-sm capitalize ${
              category === c ? "bg-stone-900 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
            }`}
          >
            {c ?? "All"}
          </button>
        ))}
      </div>

      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>No tools in this category yet.</Empty>
      ) : (
        <div className="grid items-start gap-4 sm:grid-cols-2">
          {tools.map((t) => (
            <Card key={t._id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{t.name}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                    <CategoryTag category={t.category} />
                    <span className="capitalize">{t.condition}</span>
                    <span>·</span>
                    <span>
                      {t.isMine ? "Your listing" : `Lent by ${t.ownerName}`}
                      {t.ownerTrusted && (
                        <span className="ml-1 rounded bg-mint px-1.5 py-0.5 font-medium text-ink">
                          Trusted Lender
                        </span>
                      )}
                    </span>
                  </div>
                </div>
                {t.availability.state === "available" ? (
                  <span className="shrink-0 rounded-full bg-mint px-2 py-0.5 text-xs font-medium text-ink">
                    Available
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    On loan until {formatDate(t.availability.until)}
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm text-stone-600">{t.description}</p>
              {t.availability.state === "available" && t.availability.nextBooking && (
                <p className="mt-1 text-xs text-stone-500">Booked from {formatDate(t.availability.nextBooking)}</p>
              )}
              {!t.isMine &&
                (borrowing === t._id ? (
                  <BorrowForm
                    toolId={t._id}
                    onCancel={() => setBorrowing(null)}
                    onSent={() => {
                      setBorrowing(null);
                      setSent(t._id);
                    }}
                  />
                ) : sent === t._id ? (
                  <p className="mt-3 text-sm font-medium text-mint-deep">Request sent. Track it under My requests.</p>
                ) : (
                  <Button
                    variant="secondary"
                    className="mt-3"
                    onClick={() => {
                      setBorrowing(t._id);
                      setSent(null);
                    }}
                  >
                    Request to borrow
                  </Button>
                ))}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
