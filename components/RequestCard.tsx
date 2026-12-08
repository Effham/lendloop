"use client";

import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { ActivityList, Card, formatDate, StatusBadge } from "./ui";

export type RequestView = FunctionReturnType<typeof api.requests.myRequests>[number];

export function RequestCard({
  r,
  who,
  actions,
}: {
  r: RequestView;
  who: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">
            {r.toolName}
            {r.toolRemoved && <span className="ml-2 text-xs font-normal text-stone-500">(listing removed)</span>}
          </h3>
          <p className="text-sm text-stone-600">
            {formatDate(r.startDate)} to {formatDate(r.endDate)} · {who}
          </p>
          {r.message && <p className="mt-1 text-sm italic text-stone-500">“{r.message}”</p>}
          {r.counterpartEmail && (
            <p className="mt-1 text-sm text-stone-600">
              Contact:{" "}
              <a className="text-ink underline decoration-mint-deep/40 underline-offset-4 hover:underline" href={`mailto:${r.counterpartEmail}`}>
                {r.counterpartEmail}
              </a>
            </p>
          )}
        </div>
        <StatusBadge status={r.status} overdue={r.overdue} />
      </div>
      {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
      <ActivityList activity={r.activity} />
    </Card>
  );
}
