import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { sign, verify } from "./lib/hmac";

const secret = "test-secret";
const body = JSON.stringify({ hello: "world" });
const now = 1_765_000_000;
const ts = String(now);

describe("hmac", () => {
  test("matches a plain Node HMAC, which is what the n8n Code nodes compute", async () => {
    const expected = "sha256=" + createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
    expect(await sign(secret, ts, body)).toBe(expected);
  });

  test("accepts a valid signature", async () => {
    const signature = await sign(secret, ts, body);
    expect(await verify({ secret, timestamp: ts, signature, body, nowSeconds: now })).toEqual({ ok: true });
  });

  test("rejects a tampered body", async () => {
    const signature = await sign(secret, ts, body);
    const r = await verify({ secret, timestamp: ts, signature, body: body + " ", nowSeconds: now });
    expect(r.ok).toBe(false);
  });

  test("rejects the wrong secret", async () => {
    const signature = await sign("other", ts, body);
    expect((await verify({ secret, timestamp: ts, signature, body, nowSeconds: now })).ok).toBe(false);
  });

  test("rejects a re-signed timestamp that does not match the signature", async () => {
    const signature = await sign(secret, ts, body);
    const r = await verify({ secret, timestamp: String(now + 1), signature, body, nowSeconds: now });
    expect(r.ok).toBe(false);
  });

  test("rejects old and future timestamps (replay window)", async () => {
    const old = String(now - 301);
    const future = String(now + 301);
    for (const t of [old, future]) {
      const signature = await sign(secret, t, body);
      expect(await verify({ secret, timestamp: t, signature, body, nowSeconds: now })).toEqual({
        ok: false,
        reason: "timestamp outside tolerance",
      });
    }
  });

  test("fails closed without a secret or headers", async () => {
    const signature = "sha256=00";
    expect((await verify({ secret: "", timestamp: ts, signature, body, nowSeconds: now })).ok).toBe(false);
    expect((await verify({ secret, timestamp: null, signature, body, nowSeconds: now })).ok).toBe(false);
    expect((await verify({ secret, timestamp: ts, signature: null, body, nowSeconds: now })).ok).toBe(false);
  });
});
