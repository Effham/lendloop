import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { CATEGORIES, CONDITIONS } from "./lib/constants";

export { CATEGORIES, CONDITIONS };

export const categoryValidator = v.union(...CATEGORIES.map((c) => v.literal(c)));
export const conditionValidator = v.union(...CONDITIONS.map((c) => v.literal(c)));

export const requestStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"), // tool is lent out
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export default defineSchema({
  // The role lives here, not in Clerk metadata. See README "Where the role lives".
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.optional(v.string()),
    role: v.union(v.literal("admin"), v.literal("user")),
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    // Soft delete keeps loan history readable after a listing is removed.
    removedAt: v.optional(v.number()),
    removedBy: v.optional(v.id("users")),
  })
    .index("by_owner", ["ownerId"])
    .index("by_removed", ["removedAt"]),

  // A borrow request. Once approved it is the loan itself.
  requests: defineTable({
    toolId: v.id("tools"),
    lenderId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD
    endDate: v.string(), // YYYY-MM-DD, inclusive due date
    status: requestStatusValidator,
    message: v.optional(v.string()),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool", ["toolId"])
    .index("by_lender", ["lenderId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_status_end", ["status", "endDate"]),

  // Everything the automation layer did, keyed for idempotency.
  automationEvents: defineTable({
    idempotencyKey: v.string(),
    requestId: v.optional(v.id("requests")),
    kind: v.union(
      v.literal("notification"), // n8n delivered a status notification
      v.literal("webhook"), // Convex -> n8n delivery attempt result
      v.literal("reminder"), // overdue reminder
      v.literal("workflow_error"), // reported by the n8n error workflow
    ),
    status: v.union(v.literal("sent"), v.literal("failed")),
    detail: v.optional(v.string()),
    at: v.number(),
  })
    .index("by_key", ["idempotencyKey"])
    .index("by_request", ["requestId", "at"])
    .index("by_kind_at", ["kind", "at"]),

  // Signatures already accepted by the HTTP endpoints, so a captured request
  // cannot be replayed inside the timestamp window. Pruned by a daily cron.
  usedSignatures: defineTable({
    signature: v.string(),
    at: v.number(),
  })
    .index("by_signature", ["signature"])
    .index("by_at", ["at"]),
});
