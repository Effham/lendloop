import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalQuery } from "./_generated/server";
import { firstName } from "./lib/auth";
import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "./lib/hmac";

const eventValidator = v.union(
  v.literal("created"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
  v.literal("listing_removed"),
);

// Delays before attempts 2..5. Five attempts over roughly 45 minutes.
const BACKOFF_MS = [30_000, 120_000, 600_000, 1_800_000];
const MAX_ATTEMPTS = BACKOFF_MS.length + 1;

// Who hears about each event. The lender learns about new and withdrawn
// requests; the borrower learns about every decision on theirs.
const RECIPIENT = {
  created: "lender",
  cancelled: "lender",
  approved: "borrower",
  declined: "borrower",
  returned: "borrower",
  listing_removed: "borrower",
} as const;

// The whole payload n8n receives. Recipient first name and email, the other
// party's first name, the tool name and dates. No ids beyond the request id,
// no descriptions, no roles, nothing about anyone else.
export const payload = internalQuery({
  args: { requestId: v.id("requests"), event: eventValidator },
  handler: async (ctx, { requestId, event }) => {
    const r = await ctx.db.get(requestId);
    if (!r) return null;
    const tool = await ctx.db.get(r.toolId);
    const lender = await ctx.db.get(r.lenderId);
    const borrower = await ctx.db.get(r.borrowerId);
    const [to, other] = RECIPIENT[event] === "lender" ? [lender, borrower] : [borrower, lender];
    return {
      eventId: `${requestId}:${event}`,
      event,
      requestId,
      recipient: { name: firstName(to?.name ?? ""), email: to?.email ?? null },
      otherPartyName: firstName(other?.name ?? ""),
      toolName: tool?.name ?? "a tool",
      startDate: r.startDate,
      endDate: r.endDate,
    };
  },
});

export const deliver = internalAction({
  args: { requestId: v.id("requests"), event: eventValidator, attempt: v.number() },
  handler: async (ctx, { requestId, event, attempt }) => {
    const data = await ctx.runQuery(internal.notify.payload, { requestId, event });
    if (!data) return;

    const fail = (detail: string) =>
      ctx.runMutation(internal.automation.recordEvent, {
        idempotencyKey: `webhook:${data.eventId}`,
        requestId,
        kind: "webhook",
        status: "failed",
        detail,
      });

    const url = process.env.N8N_NOTIFY_WEBHOOK_URL;
    const secret = process.env.LENDLOOP_WEBHOOK_SECRET;
    if (!url || !secret) {
      await fail("N8N_NOTIFY_WEBHOOK_URL or LENDLOOP_WEBHOOK_SECRET is not set");
      return;
    }

    const body = JSON.stringify(data);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    let error: string;
    let retryable = true;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: await sign(secret, timestamp, body),
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return;
      error = `n8n answered HTTP ${res.status}`;
      // A 4xx other than timeout/rate limit will not fix itself on retry.
      retryable = res.status >= 500 || res.status === 408 || res.status === 429;
    } catch (e) {
      error = `network error: ${e instanceof Error ? e.message : String(e)}`;
    }

    if (retryable && attempt < MAX_ATTEMPTS) {
      console.warn(`notify ${data.eventId} attempt ${attempt} failed (${error}), retrying`);
      await ctx.scheduler.runAfter(BACKOFF_MS[attempt - 1], internal.notify.deliver, {
        requestId,
        event,
        attempt: attempt + 1,
      });
      return;
    }
    console.error(`notify ${data.eventId} gave up after ${attempt} attempt(s): ${error}`);
    await fail(`${error} (after ${attempt} attempt${attempt > 1 ? "s" : ""})`);
  },
});
