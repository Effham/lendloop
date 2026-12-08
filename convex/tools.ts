import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { firstName, requireAdmin, requireUser, todayUTC } from "./lib/auth";
import { fieldError } from "./lib/errors";
import { categoryValidator, conditionValidator } from "./schema";

const MAX_NAME = 80;
const MAX_DESCRIPTION = 500;

function cleanText(value: string, max: number, label: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw fieldError(field, `${label} is required`);
  if (trimmed.length > max) throw fieldError(field, `${label} must be ${max} characters or fewer`);
  return trimmed;
}

type Availability =
  | { state: "available"; nextBooking: string | null }
  | { state: "on_loan"; until: string };

// ponytail: one indexed query per tool. Fine for a neighbourhood board; add a
// denormalised `currentLoanId` on tools if listings grow into the thousands.
async function availabilityOf(ctx: QueryCtx, toolId: Id<"tools">): Promise<Availability> {
  const today = todayUTC();
  const approved = (
    await ctx.db
      .query("requests")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect()
  ).filter((r) => r.status === "approved");
  const current = approved.find((r) => r.startDate <= today);
  if (current) return { state: "on_loan", until: current.endDate };
  const next = approved.map((r) => r.startDate).sort()[0] ?? null;
  return { state: "available", nextBooking: next };
}

async function activeTools(ctx: QueryCtx): Promise<Doc<"tools">[]> {
  return await ctx.db
    .query("tools")
    .withIndex("by_removed", (q) => q.eq("removedAt", undefined))
    .collect();
}

// Public, no sign-in. Returns only name and category of tools free today:
// no owner, description or ids beyond what React needs for keys.
export const publicAvailable = query({
  args: {},
  handler: async (ctx) => {
    const tools = await activeTools(ctx);
    const out = [];
    for (const t of tools) {
      if ((await availabilityOf(ctx, t._id)).state === "available") {
        out.push({ _id: t._id, name: t.name, category: t.category });
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const list = query({
  args: { category: v.optional(categoryValidator) },
  handler: async (ctx, { category }) => {
    const viewer = await requireUser(ctx);
    const tools = (await activeTools(ctx)).filter((t) => !category || t.category === category);
    const out = [];
    for (const t of tools) {
      const owner = await ctx.db.get(t.ownerId);
      out.push({
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        description: t.description,
        // Signed-in neighbours see the lender's first name and trust badge only.
        ownerName: owner ? firstName(owner.name) : "Neighbour",
        ownerTrusted: owner?.trustedLender ?? false,
        isMine: t.ownerId === viewer._id,
        availability: await availabilityOf(ctx, t._id),
      });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer._id))
      .collect();
    const out = [];
    for (const t of tools.filter((t) => t.removedAt === undefined)) {
      out.push({ ...t, availability: await availabilityOf(ctx, t._id) });
    }
    return out;
  },
});

const toolFields = {
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
};

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const viewer = await requireUser(ctx);
    return await ctx.db.insert("tools", {
      ownerId: viewer._id,
      name: cleanText(args.name, MAX_NAME, "Name", "name"),
      category: args.category,
      condition: args.condition,
      description: cleanText(args.description, MAX_DESCRIPTION, "Description", "description"),
    });
  },
});

// Owners only. Admins can remove listings but not rewrite other people's text.
export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...args }) => {
    const viewer = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw new ConvexError("Listing not found");
    if (tool.ownerId !== viewer._id) throw new ConvexError("You can only edit your own listings");
    await ctx.db.patch(toolId, {
      name: cleanText(args.name, MAX_NAME, "Name", "name"),
      category: args.category,
      condition: args.condition,
      description: cleanText(args.description, MAX_DESCRIPTION, "Description", "description"),
    });
  },
});

// Owner or admin. Soft delete; open requests on the tool are cancelled and
// the borrowers notified. An approved loan stays open until the tool comes back.
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const viewer = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw new ConvexError("Listing not found");
    if (tool.ownerId !== viewer._id && viewer.role !== "admin") {
      throw new ConvexError("You can only remove your own listings");
    }
    await ctx.db.patch(toolId, { removedAt: Date.now(), removedBy: viewer._id });
    const pending = (
      await ctx.db
        .query("requests")
        .withIndex("by_tool", (q) => q.eq("toolId", toolId))
        .collect()
    ).filter((r) => r.status === "pending");
    for (const r of pending) {
      await ctx.db.patch(r._id, { status: "cancelled", decidedAt: Date.now() });
      await ctx.scheduler.runAfter(0, internal.notify.deliver, {
        requestId: r._id,
        event: "listing_removed",
        attempt: 1,
      });
    }
  },
});

// Admin view: every listing including removed ones.
export const listForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = await ctx.db.query("tools").order("desc").collect();
    const out = [];
    for (const t of tools) {
      const owner = await ctx.db.get(t.ownerId);
      out.push({
        _id: t._id,
        name: t.name,
        category: t.category,
        ownerName: owner?.name ?? "Unknown",
        removed: t.removedAt !== undefined,
      });
    }
    return out;
  },
});
