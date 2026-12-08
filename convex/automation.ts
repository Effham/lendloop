import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { firstName, requireAdmin, todayUTC } from "./lib/auth";

const kindValidator = v.union(
  v.literal("notification"),
  v.literal("webhook"),
  v.literal("reminder"),
  v.literal("workflow_error"),
);

// Idempotent write-back. One row per idempotencyKey, however many times n8n
// retries. A "failed" row may be upgraded to "sent"; a "sent" row never changes.
export const recordEvent = internalMutation({
  args: {
    idempotencyKey: v.string(),
    requestId: v.optional(v.id("requests")),
    kind: kindValidator,
    status: v.union(v.literal("sent"), v.literal("failed")),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing) {
      if (existing.status === "failed" && args.status === "sent") {
        await ctx.db.patch(existing._id, { status: "sent", detail: args.detail, at: Date.now() });
        return { created: false, updated: true };
      }
      return { created: false, updated: false };
    }
    await ctx.db.insert("automationEvents", { ...args, at: Date.now() });
    return { created: true, updated: false };
  },
});

export function reminderKey(requestId: string, day: string) {
  return `reminder:${requestId}:${day}`;
}

// Overdue loans that have not had a reminder sent today. Only the fields a
// reminder needs: borrower first name and email, tool name, due date.
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUTC();
    const loans = await ctx.db
      .query("requests")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .collect();
    const out = [];
    for (const loan of loans) {
      const key = reminderKey(loan._id, today);
      const already = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", key))
        .unique();
      if (already?.status === "sent") continue;
      const borrower = await ctx.db.get(loan.borrowerId);
      const tool = await ctx.db.get(loan.toolId);
      if (!borrower?.email) continue; // ponytail: no email, no reminder; surfaced in admin loans view as overdue
      out.push({
        requestId: loan._id,
        reminderKey: key,
        borrowerName: firstName(borrower.name),
        borrowerEmail: borrower.email,
        toolName: tool?.name ?? "a borrowed tool",
        dueDate: loan.endDate,
        daysOverdue: Math.round((Date.parse(today) - Date.parse(loan.endDate)) / 86_400_000),
      });
    }
    return out;
  },
});

// Turns an untrusted string into a request id, or null if it is not one.
export const findRequest = internalQuery({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const requestId = ctx.db.normalizeId("requests", id);
    if (!requestId || !(await ctx.db.get(requestId))) return null;
    return requestId;
  },
});

// Returns false if this signature was seen before (a replay).
export const consumeSignature = internalMutation({
  args: { signature: v.string() },
  handler: async (ctx, { signature }) => {
    const seen = await ctx.db
      .query("usedSignatures")
      .withIndex("by_signature", (q) => q.eq("signature", signature))
      .unique();
    if (seen) return false;
    await ctx.db.insert("usedSignatures", { signature, at: Date.now() });
    return true;
  },
});

export const pruneSignatures = internalMutation({
  args: {},
  handler: async (ctx) => {
    // Anything older than the timestamp tolerance can no longer pass verify().
    const cutoff = Date.now() - 60 * 60 * 1000;
    const old = await ctx.db
      .query("usedSignatures")
      .withIndex("by_at", (q) => q.lt("at", cutoff))
      .take(1000);
    for (const row of old) await ctx.db.delete(row._id);
  },
});

// Admin panel: failed webhooks, failed reminders and n8n error-workflow reports.
export const recentFailures = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const events = await ctx.db.query("automationEvents").order("desc").take(200);
    return events
      .filter((e) => e.status === "failed")
      .slice(0, 30)
      .map((e) => ({ _id: e._id, kind: e.kind, detail: e.detail ?? null, at: e.at, requestId: e.requestId ?? null }));
  },
});
