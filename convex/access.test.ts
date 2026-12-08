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
    const edit = { toolId: drill, name: "Hacked", category: "garden" as const, condition: "worn" as const, description: "x" };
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
    await expect(bob.mutation(api.users.setTrustedLender, { userId: aliceId, trusted: true })).rejects.toThrow("Admins only");
    await expect(bob.query(api.users.listForAdmin, {})).rejects.toThrow("Admins only");
    await admin.mutation(api.users.setTrustedLender, { userId: aliceId, trusted: true });
    const list = await bob.query(api.tools.list, {});
    expect(list[0].ownerTrusted).toBe(true);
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
    expect(Object.keys(loans[0]).sort()).toEqual(
      ["borrowerEmail", "borrowerName", "daysOverdue", "dueDate", "reminderKey", "requestId", "toolName"],
    );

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
