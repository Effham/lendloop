"use client";

import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import {
  Button,
  Card,
  CategoryTag,
  Empty,
  ErrorText,
  formatDate,
  Loading,
  PageTitle,
  ToolForm,
  useAction,
} from "@/components/ui";
import { api } from "@/convex/_generated/api";

type Listing = FunctionReturnType<typeof api.tools.mine>[number];

function ListingCard({ t }: { t: Listing }) {
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState(false);
  const { busy, error, run } = useAction();

  if (editing) {
    return (
      <Card>
        <ToolForm
          initial={{ name: t.name, category: t.category, condition: t.condition, description: t.description }}
          submitLabel="Save"
          onSubmit={async (v) => {
            await update({ toolId: t._id, ...v });
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{t.name}</h3>
          <div className="mt-1 flex items-center gap-2 text-xs text-stone-500">
            <CategoryTag category={t.category} />
            <span className="capitalize">{t.condition}</span>
          </div>
        </div>
        <span className="text-xs text-stone-500">
          {t.availability.state === "on_loan" ? `On loan until ${formatDate(t.availability.until)}` : "Available"}
        </span>
      </div>
      <p className="mt-2 text-sm text-stone-600">{t.description}</p>
      <div className="mt-3 flex items-center gap-2">
        <Button variant="secondary" onClick={() => setEditing(true)}>
          Edit
        </Button>
        <Button
          variant="danger"
          disabled={busy}
          onClick={() => {
            if (confirm(`Remove "${t.name}"? Pending requests for it will be cancelled.`)) {
              void run(() => remove({ toolId: t._id }));
            }
          }}
        >
          Remove
        </Button>
        <ErrorText error={error} />
      </div>
    </Card>
  );
}

export default function ListingsPage() {
  const tools = useQuery(api.tools.mine);
  const create = useMutation(api.tools.create);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageTitle title="My listings">
        <Button onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "List a tool"}</Button>
      </PageTitle>
      {adding && (
        <Card className="mb-6">
          <ToolForm
            submitLabel="List tool"
            onSubmit={async (v) => {
              await create(v);
              setAdding(false);
            }}
          />
        </Card>
      )}
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>You have not listed anything yet.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {tools.map((t) => (
            <ListingCard key={t._id} t={t} />
          ))}
        </div>
      )}
    </>
  );
}
