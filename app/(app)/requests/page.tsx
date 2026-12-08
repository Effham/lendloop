"use client";

import { useMutation, useQuery } from "convex/react";
import { RequestCard, type RequestView } from "@/components/RequestCard";
import { Button, Empty, ErrorText, formatDate, Loading, PageTitle, useAction } from "@/components/ui";
import { api } from "@/convex/_generated/api";

function Row({ r }: { r: RequestView }) {
  const cancel = useMutation(api.requests.cancel);
  const { busy, error, run } = useAction();
  return (
    <RequestCard
      r={r}
      who={`from ${r.lenderName}`}
      actions={
        r.status === "pending" ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => run(() => cancel({ requestId: r._id }))}>
              Withdraw request
            </Button>
            <ErrorText error={error} />
          </>
        ) : r.overdue ? (
          <p className="text-sm text-red-700">This was due back on {formatDate(r.endDate)}. Please return it to {r.lenderName}.</p>
        ) : null
      }
    />
  );
}

export default function MyRequestsPage() {
  const requests = useQuery(api.requests.myRequests);
  return (
    <>
      <PageTitle title="My requests" />
      {requests === undefined ? (
        <Loading />
      ) : requests.length === 0 ? (
        <Empty>You have not asked to borrow anything yet.</Empty>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <Row key={r._id} r={r} />
          ))}
        </div>
      )}
    </>
  );
}
