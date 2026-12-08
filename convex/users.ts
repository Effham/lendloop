import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { getViewer, requireAdmin } from "./lib/auth";

// Called by the client after sign-in. Creates or refreshes the user row from
// the verified Clerk token. New users always start as role "user": nothing the
// client sends can choose a role.
export const ensure = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in required");
    const fullName = [identity.givenName, identity.familyName].filter(Boolean).join(" ");
    const name = identity.name || fullName || identity.nickname || identity.email?.split("@")[0] || "Neighbour";
    const email = identity.email;
    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .unique();
    if (existing) {
      if (existing.name !== name || existing.email !== email) {
        await ctx.db.patch(existing._id, { name, email });
      }
      return existing._id;
    }
    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email,
      role: "user",
      trustedLender: false,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getViewer(ctx);
    if (!user) return null;
    return { _id: user._id, name: user.name, role: user.role, trustedLender: user.trustedLender };
  },
});

export const listForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
      role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    const target = await ctx.db.get(userId);
    if (!target) throw new ConvexError("User not found");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

// Bootstrap only: not callable from the browser. Run with
//   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
export const setRole = internalMutation({
  args: { email: v.string(), role: v.union(v.literal("admin"), v.literal("user")) },
  handler: async (ctx, { email, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new ConvexError(`No user with email ${email}. Sign in once first.`);
    await ctx.db.patch(user._id, { role });
    return `${user.name} is now ${role}`;
  },
});

// Right to erasure, run from the CLI or dashboard like setRole. Removes what identifies
// the person and keeps the rest, so the other party's loan history still reads correctly:
// name and email are replaced, listings are taken down, open requests are cancelled and
// free-text notes are cleared. Delete the user in Clerk as well; signing in again starts
// a fresh account.
export const erase = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new ConvexError(`No user with email ${email}.`);
    const now = Date.now();
    for (const tool of await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect()) {
      if (!tool.removedAt) await ctx.db.patch(tool._id, { removedAt: now, removedBy: user._id });
    }
    const requests = [
      ...(await ctx.db
        .query("requests")
        .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
        .collect()),
      ...(await ctx.db
        .query("requests")
        .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
        .collect()),
    ];
    for (const r of requests) {
      await ctx.db.patch(r._id, {
        message: undefined,
        ...(r.status === "pending" ? { status: "cancelled" as const, decidedAt: now } : {}),
      });
    }
    await ctx.db.patch(user._id, {
      name: "Former neighbour",
      email: undefined,
      tokenIdentifier: `erased|${user._id}`,
      role: "user",
      trustedLender: false,
    });
    return `Erased ${requests.length} request(s) and the listings of user ${user._id}`;
  },
});
