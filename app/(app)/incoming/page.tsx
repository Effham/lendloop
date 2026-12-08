"use client";

import { useMutation, useQuery } from "convex/react";
import { RequestCard, type RequestView } from "@/components/RequestCard";
import { Button, Empty, Loading, PageTitle, useAction } from "@/components/ui";
import { api } from "@/convex/_generated/api";

function Row({ r }: { r: RequestView }) {
  const approve = useMutation(api.requests.approve);
  const decline = useMutation(api.requests.decline);
  const markReturned = useMutation(api.requests.markReturned);
  const { busy, run } = useAction();
  const id = { requestId: r._id };
  return (
    <RequestCard
      r={r}
      who={`requested by ${r.borrowerName}`}
      actions={
        <>
          {r.status === "pending" && (
            <>
              <Button disabled={busy} onClick={() => run(() => approve(id), "Approved. You can now see each other\u2019s email.")}>
                Approve
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => run(() => decline(id), "Request declined")}>
                Decline
              </Button>
            </>
          )}
          {r.status === "approved" && (
            <Button variant="secondary" disabled={busy} onClick={() => run(() => markReturned(id), "Marked as returned")}>
              Mark as returned
            </Button>
          )}
        </>
      }
    />
  );
}

export default function IncomingPage() {
  const requests = useQuery(api.requests.incoming);
  return (
    <>
      <PageTitle title="Incoming requests" />
      {requests === undefined ? (
        <Loading />
      ) : requests.length === 0 ? (
        <Empty title="No requests yet">When a neighbour asks to borrow one of your tools, it shows up here for you to approve.</Empty>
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
