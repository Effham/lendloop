import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { firstName, requireAdmin, requireUser, todayUTC } from "./lib/auth";
import { fieldError } from "./lib/errors";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LOAN_DAYS = 30;
const MAX_MESSAGE = 300;

// A real calendar day. JavaScript rolls "2026-02-31" over to 3 March, so round-trip it.
function isDay(value: string) {
  return DATE.test(value) && !isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export type NotifyEvent =
  | "created"
  | "approved"
  | "declined"
  | "cancelled"
  | "returned"
  | "listing_removed";

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

function overlaps(a: { startDate: string; endDate: string }, b: { startDate: string; endDate: string }) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

async function approvedLoansFor(ctx: QueryCtx, toolId: Id<"tools">) {
  return (
    await ctx.db
      .query("requests")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect()
  ).filter((r) => r.status === "approved");
}

async function notify(ctx: MutationCtx, requestId: Id<"requests">, event: NotifyEvent) {
  // Scheduled from inside the mutation, so the webhook is only sent if the
  // state change commits, and is always sent when it does.
  await ctx.scheduler.runAfter(0, internal.notify.deliver, { requestId, event, attempt: 1 });
}

export const create = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
  },
  handler: async (ctx, { toolId, startDate, endDate, message }) => {
    const viewer = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw new ConvexError("Listing not found");
    if (tool.ownerId === viewer._id) throw new ConvexError("You cannot borrow your own tool");

    if (!isDay(startDate) || !isDay(endDate)) {
      throw fieldError(isDay(startDate) ? "endDate" : "startDate", "Dates must be YYYY-MM-DD");
    }
    if (startDate < todayUTC()) throw fieldError("startDate", "Start date cannot be in the past");
    if (endDate < startDate) throw fieldError("endDate", "End date must be on or after the start date");
    if (daysBetween(startDate, endDate) + 1 > MAX_LOAN_DAYS) {
      throw fieldError("endDate", `Loans are limited to ${MAX_LOAN_DAYS} days`);
    }

    const range = { startDate, endDate };
    if ((await approvedLoansFor(ctx, toolId)).some((r) => overlaps(r, range))) {
      throw new ConvexError("The tool is already lent out for some of those dates");
    }
    const duplicate = (
      await ctx.db
        .query("requests")
        .withIndex("by_borrower", (q) => q.eq("borrowerId", viewer._id))
        .collect()
    ).some((r) => r.toolId === toolId && r.status === "pending");
    if (duplicate) throw new ConvexError("You already have a pending request for this tool");

    const trimmed = message?.trim() || undefined;
    if (trimmed && trimmed.length > MAX_MESSAGE) {
      throw fieldError("message", `Note must be ${MAX_MESSAGE} characters or fewer`);
    }
    const requestId = await ctx.db.insert("requests", {
      toolId,
      lenderId: tool.ownerId,
      borrowerId: viewer._id,
      startDate,
      endDate,
      status: "pending",
      message: trimmed,
    });
    await notify(ctx, requestId, "created");
    return requestId;
  },
});

async function loadForLender(ctx: MutationCtx, requestId: Id<"requests">) {
  const viewer = await requireUser(ctx);
  const request = await ctx.db.get(requestId);
  // Same error for "missing" and "not yours", so ids cannot be probed.
  if (!request || request.lenderId !== viewer._id) throw new ConvexError("Request not found");
  return request;
}

export const approve = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const request = await loadForLender(ctx, requestId);
    if (request.status !== "pending") throw new ConvexError(`Request is already ${request.status}`);
    const tool = await ctx.db.get(request.toolId);
    if (!tool || tool.removedAt !== undefined) throw new ConvexError("Listing was removed");
    if ((await approvedLoansFor(ctx, request.toolId)).some((r) => overlaps(r, request))) {
      throw new ConvexError("You already approved another loan for overlapping dates");
    }
    await ctx.db.patch(requestId, { status: "approved", decidedAt: Date.now() });
    await notify(ctx, requestId, "approved");
  },
});

export const decline = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const request = await loadForLender(ctx, requestId);
    if (request.status !== "pending") throw new ConvexError(`Request is already ${request.status}`);
    await ctx.db.patch(requestId, { status: "declined", decidedAt: Date.now() });
    await notify(ctx, requestId, "declined");
  },
});

// The lender confirms the tool came back.
export const markReturned = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const request = await loadForLender(ctx, requestId);
    if (request.status !== "approved") throw new ConvexError("Only active loans can be marked returned");
    await ctx.db.patch(requestId, { status: "returned", returnedAt: Date.now() });
    await notify(ctx, requestId, "returned");
  },
});

// The borrower withdraws a request that has not been decided yet.
export const cancel = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const viewer = await requireUser(ctx);
    const request = await ctx.db.get(requestId);
    if (!request || request.borrowerId !== viewer._id) throw new ConvexError("Request not found");
    if (request.status !== "pending") throw new ConvexError(`Request is already ${request.status}`);
    await ctx.db.patch(requestId, { status: "cancelled", decidedAt: Date.now() });
    await notify(ctx, requestId, "cancelled");
  },
});

async function activityFor(ctx: QueryCtx, requestId: Id<"requests">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_request", (q) => q.eq("requestId", requestId))
    .order("desc")
    .take(5);
  return events.map((e) => ({ kind: e.kind, status: e.status, detail: e.detail ?? null, at: e.at }));
}

// Shapes a request for one viewer. Contact email is only shared between the
// two parties while a loan is active, which is when they need to arrange pickup.
async function present(ctx: QueryCtx, r: Doc<"requests">, side: "lender" | "borrower" | "admin") {
  const tool = await ctx.db.get(r.toolId);
  const lender = await ctx.db.get(r.lenderId);
  const borrower = await ctx.db.get(r.borrowerId);
  const counterpart = side === "lender" ? borrower : lender;
  const today = todayUTC();
  return {
    _id: r._id,
    _creationTime: r._creationTime,
    toolName: tool?.name ?? "Removed tool",
    toolRemoved: tool?.removedAt !== undefined,
    startDate: r.startDate,
    endDate: r.endDate,
    status: r.status,
    message: r.message ?? null,
    overdue: r.status === "approved" && r.endDate < today,
    lenderName: side === "admin" ? (lender?.name ?? "Unknown") : firstName(lender?.name ?? ""),
    borrowerName: side === "admin" ? (borrower?.name ?? "Unknown") : firstName(borrower?.name ?? ""),
    counterpartEmail: side !== "admin" && r.status === "approved" ? (counterpart?.email ?? null) : null,
    activity: await activityFor(ctx, r._id),
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireUser(ctx);
    const rows = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", viewer._id))
      .order("desc")
      .collect();
    return Promise.all(rows.map((r) => present(ctx, r, "borrower")));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireUser(ctx);
    const rows = await ctx.db
      .query("requests")
      .withIndex("by_lender", (q) => q.eq("lenderId", viewer._id))
      .order("desc")
      .collect();
    return Promise.all(rows.map((r) => present(ctx, r, "lender")));
  },
});

// The number on the Incoming requests tab: requests on your tools still waiting for you.
export const pendingIncomingCount = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireUser(ctx);
    const rows = await ctx.db
      .query("requests")
      .withIndex("by_lender", (q) => q.eq("lenderId", viewer._id))
      .collect();
    return rows.filter((r) => r.status === "pending").length;
  },
});

export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    // ponytail: unpaginated. Switch to .paginate() once the admin list gets long.
    const rows = await ctx.db.query("requests").order("desc").take(200);
    return Promise.all(rows.map((r) => present(ctx, r, "admin")));
  },
});
