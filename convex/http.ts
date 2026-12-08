import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER, verify } from "./lib/hmac";

// Machine-to-machine endpoints for n8n. They carry no Clerk session; the
// caller proves itself with an HMAC signature over timestamp + raw body, and
// each signature is accepted once. Responses are signed too, so n8n can check
// that what it received came from this deployment.

const http = httpRouter();

function json(status: number, data: unknown) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function signedJson(data: unknown) {
  const body = JSON.stringify(data);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/json",
      [TIMESTAMP_HEADER]: timestamp,
      [SIGNATURE_HEADER]: await sign(process.env.LENDLOOP_WEBHOOK_SECRET!, timestamp, body),
    },
  });
}

// Returns the parsed body, or a Response to send back as-is.
async function authenticate(ctx: ActionCtx, req: Request): Promise<{ body: unknown } | Response> {
  const raw = await req.text();
  if (raw.length > 16_384) return json(413, { error: "payload too large" });
  const signature = req.headers.get(SIGNATURE_HEADER);
  const result = await verify({
    secret: process.env.LENDLOOP_WEBHOOK_SECRET,
    timestamp: req.headers.get(TIMESTAMP_HEADER),
    signature,
    body: raw,
  });
  if (!result.ok) {
    console.warn(`rejected n8n call: ${result.reason}`);
    // Do not tell the caller which check failed.
    return json(401, { error: "unauthorized" });
  }
  if (!(await ctx.runMutation(internal.automation.consumeSignature, { signature: signature! }))) {
    console.warn("rejected n8n call: replayed signature");
    return json(401, { error: "unauthorized" });
  }
  try {
    return { body: JSON.parse(raw) };
  } catch {
    return json(400, { error: "invalid JSON" });
  }
}

http.route({
  path: "/n8n/overdue",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const auth = await authenticate(ctx, req);
    if (auth instanceof Response) return auth;
    const loans = await ctx.runQuery(internal.automation.overdueLoans, {});
    return signedJson({ loans });
  }),
});

const KINDS = new Set(["notification", "reminder", "workflow_error"]);
const STATUSES = new Set(["sent", "failed"]);

http.route({
  path: "/n8n/events",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const auth = await authenticate(ctx, req);
    if (auth instanceof Response) return auth;
    const b = auth.body as Record<string, unknown>;

    if (typeof b?.idempotencyKey !== "string" || !b.idempotencyKey || b.idempotencyKey.length > 200) {
      return json(400, { error: "idempotencyKey required" });
    }
    if (!KINDS.has(b.kind as string)) return json(400, { error: "bad kind" });
    if (!STATUSES.has(b.status as string)) return json(400, { error: "bad status" });
    let requestId = undefined;
    if (b.requestId !== undefined && b.requestId !== null) {
      requestId =
        typeof b.requestId === "string"
          ? await ctx.runQuery(internal.automation.findRequest, { id: b.requestId })
          : null;
      if (!requestId) return json(400, { error: "unknown requestId" });
    }
    const detail = typeof b.detail === "string" ? b.detail.slice(0, 500) : undefined;

    const result = await ctx.runMutation(internal.automation.recordEvent, {
      idempotencyKey: b.idempotencyKey,
      requestId,
      kind: b.kind as "notification" | "reminder" | "workflow_error",
      status: b.status as "sent" | "failed",
      detail,
    });
    return signedJson(result);
  }),
});

export default http;
