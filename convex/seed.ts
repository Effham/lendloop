import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { todayUTC } from "./lib/auth";

// Demo data. Internal, so only the CLI or dashboard can run it:
//   npx convex run seed:run
//   npx convex run seed:run '{"email":"you@example.com"}'   # also wires you in
// Safe to run twice: existing seed users and tools are reused.

function day(offset: number) {
  return todayUTC(Date.now() + offset * 86_400_000);
}

async function seedUser(ctx: MutationCtx, key: string, name: string, trusted = false) {
  const tokenIdentifier = `seed|${key}`;
  const existing = await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();
  if (existing) return existing._id;
  return await ctx.db.insert("users", {
    tokenIdentifier,
    name,
    email: `${key}@example.com`,
    role: "user",
    trustedLender: trusted,
  });
}

type ToolSeed = {
  name: string;
  category: "power tools" | "hand tools" | "garden" | "kitchen" | "camping" | "cleaning" | "other";
  condition: "like new" | "good" | "fair" | "worn";
  description: string;
};

async function seedTool(ctx: MutationCtx, ownerId: Id<"users">, t: ToolSeed) {
  const existing = (
    await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
      .collect()
  ).find((x) => x.name === t.name);
  return existing?._id ?? (await ctx.db.insert("tools", { ownerId, ...t }));
}

async function seedRequest(
  ctx: MutationCtx,
  toolId: Id<"tools">,
  lenderId: Id<"users">,
  borrowerId: Id<"users">,
  startDate: string,
  endDate: string,
  status: "pending" | "approved" | "returned",
  message?: string,
) {
  const existing = (
    await ctx.db
      .query("requests")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect()
  ).find((r) => r.borrowerId === borrowerId && r.status === status);
  if (existing) return existing._id;
  return await ctx.db.insert("requests", {
    toolId,
    lenderId,
    borrowerId,
    startDate,
    endDate,
    status,
    message,
    decidedAt: status === "pending" ? undefined : Date.now(),
    returnedAt: status === "returned" ? Date.now() : undefined,
  });
}

export const run = internalMutation({
  args: { email: v.optional(v.string()) },
  handler: async (ctx, { email }) => {
    const alice = await seedUser(ctx, "alice", "Alice Moreno");
    const ben = await seedUser(ctx, "ben", "Ben Okafor", true);
    const chloe = await seedUser(ctx, "chloe", "Chloe Nguyen");

    const drill = await seedTool(ctx, alice, {
      name: "Cordless drill (18V)",
      category: "power tools",
      condition: "good",
      description: "Two batteries and a charger. Bits not included.",
    });
    await seedTool(ctx, alice, {
      name: "Stand mixer",
      category: "kitchen",
      condition: "like new",
      description: "5 litre bowl, dough hook, whisk and paddle.",
    });
    const tent = await seedTool(ctx, ben, {
      name: "4-person tent",
      category: "camping",
      condition: "good",
      description: "Pitches in about 15 minutes. Footprint included.",
    });
    const mower = await seedTool(ctx, ben, {
      name: "Push lawn mower",
      category: "garden",
      condition: "fair",
      description: "Manual reel mower, no fuel needed. Blades sharpened in spring.",
    });
    await seedTool(ctx, ben, {
      name: "Hedge trimmer",
      category: "garden",
      condition: "good",
      description: "Electric, 10 m cable. Bring an extension lead for big gardens.",
    });
    await seedTool(ctx, chloe, {
      name: "Carpet cleaner",
      category: "cleaning",
      condition: "good",
      description: "Upright wet cleaner. Please rinse the tank after use.",
    });
    const saw = await seedTool(ctx, chloe, {
      name: "Circular saw",
      category: "power tools",
      condition: "worn",
      description: "Works fine, blade could use replacing soon.",
    });
    await seedTool(ctx, chloe, {
      name: "Camping stove",
      category: "camping",
      condition: "like new",
      description: "Two burners. Gas canister not included.",
    });

    await seedRequest(ctx, drill, alice, ben, day(1), day(3), "pending", "Putting up shelves this weekend.");
    await seedRequest(ctx, mower, ben, alice, day(-2), day(4), "approved");
    // Overdue: picked up 10 days ago, due back 3 days ago. The daily n8n run reminds Chloe.
    await seedRequest(ctx, tent, ben, chloe, day(-10), day(-3), "approved");
    await seedRequest(ctx, saw, chloe, alice, day(-20), day(-15), "returned");

    if (!email) return "Seeded 3 demo neighbours, 8 tools and 4 requests.";

    const me = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!me) throw new ConvexError(`No user with email ${email}. Sign in to the app once, then rerun.`);
    const ladder = await seedTool(ctx, me._id, {
      name: "Extension ladder (5 m)",
      category: "hand tools",
      condition: "good",
      description: "Aluminium, two sections. Needs two people to carry.",
    });
    await seedTool(ctx, me._id, {
      name: "Pressure washer",
      category: "cleaning",
      condition: "like new",
      description: "Patio and car nozzles included.",
    });
    await seedRequest(ctx, ladder, me._id, chloe, day(2), day(5), "pending", "Clearing the gutters, two days at most.");
    const stove = (
      await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("ownerId", chloe))
        .collect()
    ).find((t) => t.name === "Camping stove")!;
    await seedRequest(ctx, stove._id, chloe, me._id, day(-6), day(-1), "approved");
    return `Seeded demo data and wired in ${email}: 2 listings, 1 incoming request, 1 overdue loan.`;
  },
});

// Deletes everything the end-to-end test users made: their listings, every request they
// lent or borrowed, and the automation events for those requests. Only accounts with a
// "+clerk_test" address are touched; Clerk reserves those for testing and never emails them,
// so no real neighbour's data can match. The test suite runs it before and after each run,
// so the admin page never fills up with test leftovers. The user rows stay (sessions need them).
export const clearTestData = internalMutation({
  args: {},
  handler: async (ctx) => {
    const testers = (await ctx.db.query("users").collect()).filter((u) => u.email?.includes("+clerk_test@"));
    const deleteRequest = async (id: Id<"requests">) => {
      const events = await ctx.db
        .query("automationEvents")
        .withIndex("by_request", (q) => q.eq("requestId", id))
        .collect();
      for (const e of events) await ctx.db.delete(e._id);
      await ctx.db.delete(id);
    };
    let tools = 0;
    let requests = 0;
    for (const u of testers) {
      for (const index of ["by_lender", "by_borrower"] as const) {
        const field = index === "by_lender" ? "lenderId" : "borrowerId";
        const rows = await ctx.db
          .query("requests")
          .withIndex(index, (q) => q.eq(field, u._id))
          .collect();
        for (const r of rows) {
          if (await ctx.db.get(r._id)) {
            await deleteRequest(r._id);
            requests++;
          }
        }
      }
      const owned = await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("ownerId", u._id))
        .collect();
      for (const t of owned) {
        await ctx.db.delete(t._id);
        tools++;
      }
      if (u.trustedLender) await ctx.db.patch(u._id, { trustedLender: false });
    }
    return { tools, requests };
  },
});
