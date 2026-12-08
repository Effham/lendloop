"use client";

import { useMutation, useQuery } from "convex/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import {
  Button,
  Card,
  CATEGORIES,
  CategoryTag,
  type Category,
  Empty,
  FieldError,
  fieldClass,
  formatDate,
  invalid,
  Loading,
  PageTitle,
  ToolForm,
  TrustedBadge,
  useAction,
} from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

function today(offset = 0) {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

// The borrow form opens in a small dialog, so the tool grid never changes height.
function BorrowDialog({
  tool,
  onSent,
  onClose,
}: {
  tool: { _id: Id<"tools">; name: string } | null;
  onSent: () => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!tool) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.documentElement.classList.add("modal-open");
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.classList.remove("modal-open");
      window.removeEventListener("keydown", onKey);
    };
  }, [tool, onClose]);
  const ease = [0.22, 1, 0.36, 1] as const;
  return (
    <AnimatePresence>
      {tool && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-ink/35 p-4 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.22, ease }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="borrow-title"
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.45)]"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: reduce ? 0 : 0.3, ease }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm text-stone-500">Request to borrow</p>
            <h2 id="borrow-title" className="text-2xl">
              {tool.name}
            </h2>
            <BorrowForm toolId={tool._id} onSent={onSent} onCancel={onClose} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function BorrowForm({ toolId, onSent, onCancel }: { toolId: Id<"tools">; onSent: () => void; onCancel: () => void }) {
  const create = useMutation(api.requests.create);
  const [startDate, setStart] = useState(today(1));
  const [endDate, setEnd] = useState(today(3));
  const [message, setMessage] = useState("");
  const { busy, errors, clear, run } = useAction();
  const field = fieldClass;
  return (
    <form
      className="mt-5 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await run(() =>
            create({
              toolId,
              startDate,
              endDate,
              message: message || undefined,
            }),
            "Request sent. The lender will be notified.",
          )
        )
          onSent();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 text-xs text-stone-600">
          From
          <input
            type="date"
            className={`${field} mt-1 block w-full min-w-0`}
            min={today()}
            value={startDate}
            onChange={(e) => {
              setStart(e.target.value);
              clear("startDate");
            }}
            required
            {...invalid(errors, "startDate")}
          />
          <FieldError field="startDate" errors={errors} />
        </label>
        <label className="min-w-0 text-xs text-stone-600">
          Until
          <input
            type="date"
            className={`${field} mt-1 block w-full min-w-0`}
            min={startDate}
            value={endDate}
            onChange={(e) => {
              setEnd(e.target.value);
              clear("endDate");
            }}
            required
            {...invalid(errors, "endDate")}
          />
          <FieldError field="endDate" errors={errors} />
        </label>
      </div>
      <div>
        <input
          className={`${field} block w-full min-w-0`}
          maxLength={300}
          placeholder="Optional note to the lender"
          aria-label="Note to the lender"
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            clear("message");
          }}
          {...invalid(errors, "message")}
        />
        <FieldError field="message" errors={errors} />
      </div>
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={busy} className="flex-1">
          Send request
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export default function ToolsPage() {
  const [category, setCategory] = useState<Category | undefined>();
  // One query for every category, filtered here: switching is instant and the cards can animate.
  const all = useQuery(api.tools.list, {});
  const tools = all?.filter((t) => !category || t.category === category);
  const reduce = useReducedMotion();
  const createTool = useMutation(api.tools.create);
  const [showForm, setShowForm] = useState(false);
  const [borrowing, setBorrowing] = useState<{
    _id: Id<"tools">;
    name: string;
  } | null>(null);
  const [sent, setSent] = useState<Id<"tools"> | null>(null);
  const closeBorrow = () => setBorrowing(null);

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
            className={`relative rounded-full px-3 py-1 text-sm capitalize transition-colors duration-300 ${
              category === c ? "text-white" : "text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
            }`}
          >
            {category === c && (
              <motion.span
                layoutId="category-pill"
                aria-hidden
                className="absolute inset-0 rounded-full bg-ink"
                transition={{ duration: reduce ? 0 : 0.45, ease: [0.4, 0, 0.2, 1] }}
              />
            )}
            <span className="relative">{c ?? "All"}</span>
          </button>
        ))}
      </div>

      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>No tools in this category yet.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <AnimatePresence mode="popLayout" initial={false}>
            {tools.map((t, i) => (
              <motion.div
                key={t._id}
                layout={!reduce}
                className="flex"
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  scale: 0.98,
                  transition: { duration: reduce ? 0 : 0.15 },
                }}
                transition={{
                  duration: reduce ? 0 : 0.35,
                  ease: [0.22, 1, 0.36, 1],
                  delay: reduce ? 0 : Math.min(i, 6) * 0.03,
                }}
              >
                <Card className="flex w-full flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{t.name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                        <CategoryTag category={t.category} />
                        <span className="capitalize">{t.condition}</span>
                        <span>·</span>
                        <span>
                          {t.isMine ? "Your listing" : `Lent by ${t.ownerName}`}
                          {t.ownerTrusted && <TrustedBadge className="ml-1.5" />}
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
                    (sent === t._id ? (
                      <p className="mt-auto pt-4 text-sm font-medium text-mint-deep">
                        Request sent. Track it under My requests.
                      </p>
                    ) : (
                      <div className="mt-auto flex justify-end pt-4">
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setBorrowing({ _id: t._id, name: t.name });
                            setSent(null);
                          }}
                        >
                          Request to borrow →
                        </Button>
                      </div>
                    ))}
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      <BorrowDialog
        tool={borrowing}
        onClose={closeBorrow}
        onSent={() => {
          setSent(borrowing!._id);
          setBorrowing(null);
        }}
      />
    </>
  );
}
