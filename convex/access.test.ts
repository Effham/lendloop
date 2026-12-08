/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { sign } from "./lib/hmac";

const modules = import.meta.glob("./**/*.ts");
const SECRET = "test-secret";

function day(offset: number) {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

async function setup() {
  const t = convexTest(schema, modules);
  const as = (key: string) =>
    t.withIdentity({ tokenIdentifier: `test|${key}`, name: `${key} Tester`, email: `${key}@example.com` });
  const alice = as("alice");
  const bob = as("bob");
  const admin = as("admin");
  for (const u of [alice, bob, admin]) await u.mutation(api.users.ensure, {});
  await t.mutation(internal.users.setRole, { email: "admin@example.com", role: "admin" });
  const drill = await alice.mutation(api.tools.create, {
    name: "Drill",
    category: "power tools",
    condition: "good",
    description: "Cordless",
  });
  return { t, alice, bob, admin, drill };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("LENDLOOP_WEBHOOK_SECRET", SECRET);
  // No n8n in tests: notify.deliver records a failed webhook instead of calling out.
  vi.stubEnv("N8N_NOTIFY_WEBHOOK_URL", "");
});

describe("public access", () => {
  test("anonymous users see only name and category", async () => {
    const { t } = await setup();
    const tools = await t.query(api.tools.publicAvailable, {});
    expect(tools).toHaveLength(1);
    expect(Object.keys(tools[0]).sort()).toEqual(["_id", "category", "name"]);
  });

  test("anonymous users cannot read the signed-in list or write", async () => {
    const { t, drill } = await setup();
    await expect(t.query(api.tools.list, {})).rejects.toThrow("Sign in required");
    await expect(
      t.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(2) }),
    ).rejects.toThrow("Sign in required");
  });

  test("clients cannot pick their own role", async () => {
    const { bob } = await setup();
    expect((await bob.query(api.users.me, {}))?.role).toBe("user");
    // Calling ensure again (as a client would) never changes the stored role.
    await bob.mutation(api.users.ensure, {});
    expect((await bob.query(api.users.me, {}))?.role).toBe("user");
  });
});

describe("listings", () => {
  test("only the owner can edit", async () => {
    const { alice, bob, admin, drill } = await setup();
    const edit = {
      toolId: drill,
      name: "Hacked",
      category: "garden" as const,
      condition: "worn" as const,
      description: "x",
    };
    await expect(bob.mutation(api.tools.update, edit)).rejects.toThrow("only edit your own");
    await expect(admin.mutation(api.tools.update, edit)).rejects.toThrow("only edit your own");
    await alice.mutation(api.tools.update, { ...edit, name: "Drill v2" });
  });

  test("a user cannot remove someone else's listing, an admin can", async () => {
    const { bob, admin, drill } = await setup();
    await expect(bob.mutation(api.tools.remove, { toolId: drill })).rejects.toThrow("only remove your own");
    await admin.mutation(api.tools.remove, { toolId: drill });
    expect(await bob.query(api.tools.list, {})).toHaveLength(0);
  });
});

describe("requests", () => {
  test("only the lender can approve, decline or mark returned", async () => {
    const { alice, bob, admin, drill } = await setup();
    const requestId = await bob.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(2) });
    for (const who of [bob, admin]) {
      await expect(who.mutation(api.requests.approve, { requestId })).rejects.toThrow("Request not found");
      await expect(who.mutation(api.requests.decline, { requestId })).rejects.toThrow("Request not found");
    }
    await alice.mutation(api.requests.approve, { requestId });
    await expect(bob.mutation(api.requests.markReturned, { requestId })).rejects.toThrow("Request not found");
    await alice.mutation(api.requests.markReturned, { requestId });
  });

  test("only the borrower can cancel", async () => {
    const { alice, bob, drill } = await setup();
    const requestId = await bob.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(2) });
    await expect(alice.mutation(api.requests.cancel, { requestId })).rejects.toThrow("Request not found");
    await bob.mutation(api.requests.cancel, { requestId });
  });

  test("you cannot borrow your own tool or double-book", async () => {
    const { t, alice, bob, drill } = await setup();
    await expect(
      alice.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(2) }),
    ).rejects.toThrow("your own tool");
    const first = await bob.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(3) });
    await alice.mutation(api.requests.approve, { requestId: first });
    const carol = t.withIdentity({ tokenIdentifier: "test|carol", name: "Carol", email: "carol@example.com" });
    await carol.mutation(api.users.ensure, {});
    await expect(
      carol.mutation(api.requests.create, { toolId: drill, startDate: day(2), endDate: day(4) }),
    ).rejects.toThrow("already lent out");
  });

  test("users see only their own requests; all loans is admin only", async () => {
    const { t, alice, bob, admin, drill } = await setup();
    await bob.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(2) });
    const carol = t.withIdentity({ tokenIdentifier: "test|carol", name: "Carol", email: "carol@example.com" });
    await carol.mutation(api.users.ensure, {});
    expect(await carol.query(api.requests.myRequests, {})).toHaveLength(0);
    expect(await carol.query(api.requests.incoming, {})).toHaveLength(0);
    expect(await alice.query(api.requests.incoming, {})).toHaveLength(1);
    await expect(alice.query(api.requests.allLoans, {})).rejects.toThrow("Admins only");
    expect(await admin.query(api.requests.allLoans, {})).toHaveLength(1);
  });

  test("contact email is shared only while a loan is active", async () => {
    const { alice, bob, drill } = await setup();
    const requestId = await bob.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(2) });
    expect((await alice.query(api.requests.incoming, {}))[0].counterpartEmail).toBeNull();
    await alice.mutation(api.requests.approve, { requestId });
    expect((await alice.query(api.requests.incoming, {}))[0].counterpartEmail).toBe("bob@example.com");
  });
});

describe("admin actions", () => {
  test("only admins can mark a trusted lender", async () => {
    const { alice, bob, admin } = await setup();
    const aliceId = (await alice.query(api.users.me, {}))!._id;
    await expect(bob.mutation(api.users.setTrustedLender, { userId: aliceId, trusted: true })).rejects.toThrow(
      "Admins only",
    );
    await expect(bob.query(api.users.listForAdmin, {})).rejects.toThrow("Admins only");
    await admin.mutation(api.users.setTrustedLender, { userId: aliceId, trusted: true });
    const list = await bob.query(api.tools.list, {});
    expect(list[0].ownerTrusted).toBe(true);
  });
});

describe("validation and edge cases", () => {
  const borrow = (
    who: Awaited<ReturnType<typeof setup>>["bob"],
    toolId: Awaited<ReturnType<typeof setup>>["drill"],
    startDate: string,
    endDate: string,
    message?: string,
  ) => who.mutation(api.requests.create, { toolId, startDate, endDate, message });

  test("dates must be real calendar days in YYYY-MM-DD", async () => {
    const { bob, drill } = await setup();
    for (const [s, e] of [
      ["2026-1-5", day(2)],
      ["tomorrow", day(2)],
      [day(1), "2099-02-31"],
      [day(1), "2099-13-01"],
      [day(1), "2099-04-31"],
    ]) {
      await expect(borrow(bob, drill, s, e)).rejects.toThrow("Dates must be YYYY-MM-DD");
    }
  });

  test("start in the past, end before start and loans over 30 days are rejected", async () => {
    const { bob, drill } = await setup();
    await expect(borrow(bob, drill, day(-1), day(2))).rejects.toThrow("cannot be in the past");
    await expect(borrow(bob, drill, day(3), day(2))).rejects.toThrow("on or after the start date");
    await expect(borrow(bob, drill, day(1), day(31))).rejects.toThrow("limited to 30 days");
    // Exactly 30 days, starting today, is allowed.
    await expect(borrow(bob, drill, day(0), day(29))).resolves.toBeDefined();
  });

  test("one pending request per borrower and tool", async () => {
    const { bob, drill } = await setup();
    await borrow(bob, drill, day(1), day(2));
    await expect(borrow(bob, drill, day(5), day(6))).rejects.toThrow("already have a pending request");
  });

  test("notes over 300 characters are rejected, blank notes are dropped", async () => {
    const { t, bob, drill } = await setup();
    await expect(borrow(bob, drill, day(1), day(2), "x".repeat(301))).rejects.toThrow("300 characters or fewer");
    const id = await borrow(bob, drill, day(1), day(2), "   ");
    expect(await t.run((ctx) => ctx.db.get(id))).not.toHaveProperty("message");
  });

  test("listing text is trimmed, required and length-limited", async () => {
    const { t, alice } = await setup();
    const create = (name: string, description = "ok") =>
      alice.mutation(api.tools.create, { name, category: "garden", condition: "good", description });
    await expect(create("   ")).rejects.toThrow("Name is required");
    await expect(create("x".repeat(81))).rejects.toThrow("80 characters or fewer");
    await expect(create("Rake", "x".repeat(501))).rejects.toThrow("500 characters or fewer");
    const id = await create("  Rake  ", "  Wooden handle  ");
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ name: "Rake", description: "Wooden handle" });
  });

  test("status changes follow pending, approved, returned", async () => {
    const { alice, bob, drill } = await setup();
    const id = await borrow(bob, drill, day(1), day(2));
    await expect(alice.mutation(api.requests.markReturned, { requestId: id })).rejects.toThrow("Only active loans");
    await alice.mutation(api.requests.approve, { requestId: id });
    await expect(alice.mutation(api.requests.approve, { requestId: id })).rejects.toThrow("already approved");
    await expect(alice.mutation(api.requests.decline, { requestId: id })).rejects.toThrow("already approved");
    await expect(bob.mutation(api.requests.cancel, { requestId: id })).rejects.toThrow("already approved");
    await alice.mutation(api.requests.markReturned, { requestId: id });
    await expect(alice.mutation(api.requests.markReturned, { requestId: id })).rejects.toThrow("Only active loans");
  });

  test("a lender cannot approve two overlapping requests", async () => {
    const { t, alice, bob, drill } = await setup();
    const carol = t.withIdentity({ tokenIdentifier: "test|carol", name: "Carol Tester", email: "carol@example.com" });
    await carol.mutation(api.users.ensure, {});
    const first = await borrow(bob, drill, day(1), day(4));
    const second = await borrow(carol, drill, day(3), day(6));
    await alice.mutation(api.requests.approve, { requestId: first });
    await expect(alice.mutation(api.requests.approve, { requestId: second })).rejects.toThrow("overlapping dates");
  });

  test("removed listings cannot be borrowed, edited or approved", async () => {
    const { alice, bob, drill } = await setup();
    const id = await borrow(bob, drill, day(1), day(2));
    await alice.mutation(api.tools.remove, { toolId: drill });
    await expect(borrow(bob, drill, day(5), day(6))).rejects.toThrow("Listing not found");
    await expect(
      alice.mutation(api.tools.update, {
        toolId: drill,
        name: "Drill",
        category: "power tools",
        condition: "good",
        description: "x",
      }),
    ).rejects.toThrow("Listing not found");
    await expect(alice.mutation(api.requests.approve, { requestId: id })).rejects.toThrow();
  });
});

describe("erasure", () => {
  test("erase removes personal data and takes listings down", async () => {
    const { t, alice, bob, drill } = await setup();
    const requestId = await bob.mutation(api.requests.create, {
      toolId: drill,
      startDate: day(1),
      endDate: day(2),
      message: "I live at 12 Elm Street",
    });
    await t.mutation(internal.users.erase, { email: "alice@example.com" });
    const row = await t.run((ctx) => ctx.db.query("users").collect());
    const erased = row.find((u) => u.name === "Former neighbour")!;
    expect(erased.email).toBeUndefined();
    expect(row.some((u) => u.email === "alice@example.com" || u.name.startsWith("alice"))).toBe(false);
    expect(await bob.query(api.tools.list, {})).toHaveLength(0);
    const req = await t.run((ctx) => ctx.db.get(requestId));
    expect(req?.status).toBe("cancelled");
    expect(req).not.toHaveProperty("message");
    // The old Clerk session no longer maps to the erased row.
    expect(await alice.query(api.users.me, {})).toBeNull();
  });
});

describe("incoming badge", () => {
  test("counts only pending requests on your own tools", async () => {
    const { alice, bob, drill } = await setup();
    expect(await alice.query(api.requests.pendingIncomingCount, {})).toBe(0);
    const first = await bob.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(2) });
    expect(await alice.query(api.requests.pendingIncomingCount, {})).toBe(1);
    expect(await bob.query(api.requests.pendingIncomingCount, {})).toBe(0); // the borrower's own count is not affected
    await alice.mutation(api.requests.decline, { requestId: first });
    expect(await alice.query(api.requests.pendingIncomingCount, {})).toBe(0);
  });
});

describe("test data cleanup", () => {
  test("clearTestData deletes only what +clerk_test users made", async () => {
    const { t, alice, drill } = await setup();
    const tester = t.withIdentity({ tokenIdentifier: "test|e2e", name: "Test Neighbour", email: "lendloop+clerk_test@example.com" });
    await tester.mutation(api.users.ensure, {});
    const own = await tester.mutation(api.tools.create, { name: "E2E rake", category: "garden", condition: "good", description: "x" });
    const borrowed = await tester.mutation(api.requests.create, { toolId: drill, startDate: day(1), endDate: day(2) });
    const lent = await alice.mutation(api.requests.create, { toolId: own, startDate: day(1), endDate: day(2) });

    expect(await t.mutation(internal.seed.clearTestData, {})).toEqual({ tools: 1, requests: 2 });
    for (const id of [own, borrowed, lent]) expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
    // Alice's own listing is untouched.
    expect(await t.run((ctx) => ctx.db.get(drill))).not.toBeNull();
  });
});

describe("n8n HTTP endpoints", () => {
  async function signedPost(t: Awaited<ReturnType<typeof setup>>["t"], path: string, body: string, secret = SECRET) {
    const ts = Math.floor(Date.now() / 1000).toString();
    return t.fetch(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-lendloop-timestamp": ts,
        "x-lendloop-signature": await sign(secret, ts, body),
      },
      body,
    });
  }

  test("unsigned, wrongly signed and replayed calls are rejected", async () => {
    const { t } = await setup();
    expect((await t.fetch("/n8n/overdue", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await signedPost(t, "/n8n/overdue", "{}", "wrong")).status).toBe(401);
    const ts = Math.floor(Date.now() / 1000).toString();
    const init = {
      method: "POST",
      headers: { "x-lendloop-timestamp": ts, "x-lendloop-signature": await sign(SECRET, ts, "{}") },
      body: "{}",
    };
    expect((await t.fetch("/n8n/overdue", init)).status).toBe(200);
    expect((await t.fetch("/n8n/overdue", init)).status).toBe(401);
  });

  test("overdue loans are listed until a reminder is written back, and write-backs are idempotent", async () => {
    const { t, alice, bob, drill } = await setup();
    const requestId = await bob.mutation(api.requests.create, { toolId: drill, startDate: day(0), endDate: day(1) });
    await alice.mutation(api.requests.approve, { requestId });
    vi.setSystemTime(Date.now() + 3 * 86_400_000); // two days past due

    const res = await signedPost(t, "/n8n/overdue", JSON.stringify({ run: 1 }));
    const { loans } = await res.json();
    expect(loans).toHaveLength(1);
    expect(Object.keys(loans[0]).sort()).toEqual([
      "borrowerEmail",
      "borrowerName",
      "daysOverdue",
      "dueDate",
      "reminderKey",
      "requestId",
      "toolName",
    ]);

    const writeBack = JSON.stringify({
      idempotencyKey: loans[0].reminderKey,
      requestId,
      kind: "reminder",
      status: "sent",
    });
    expect(await (await signedPost(t, "/n8n/events", writeBack)).json()).toEqual({ created: true, updated: false });
    vi.advanceTimersByTime(1000); // new timestamp, so a new signature: a genuine n8n retry
    expect(await (await signedPost(t, "/n8n/events", writeBack)).json()).toEqual({ created: false, updated: false });

    const reminders = (await bob.query(api.requests.myRequests, {}))[0].activity.filter((a) => a.kind === "reminder");
    expect(reminders).toHaveLength(1);

    vi.advanceTimersByTime(1000);
    const again = await (await signedPost(t, "/n8n/overdue", JSON.stringify({ run: 2 }))).json();
    expect(again.loans).toHaveLength(0);
  });

  test("write-backs reject unknown request ids", async () => {
    const { t } = await setup();
    const body = JSON.stringify({ idempotencyKey: "k", requestId: "nope", kind: "reminder", status: "sent" });
    expect((await signedPost(t, "/n8n/events", body)).status).toBe(400);
  });
});
