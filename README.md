# LendLoop

**Borrow what you need. Lend what you don't.**

LendLoop is a tool-lending board for a neighbourhood. Neighbours list tools they are happy to lend, ask to borrow each other's tools for a date range, and get notifications and overdue reminders from n8n.

Stack: Next.js 16 (App Router, TypeScript), Clerk for sign-in, Convex for data and backend logic, n8n (self-hosted with Docker) for automation.

![LendLoop landing page: the hero, and a preview of the tool board with an approved loan](docs/landing.png)

- [Set up with an AI coding agent](#set-up-with-an-ai-coding-agent)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Architecture](#architecture)
- [Roles and access control](#roles-and-access-control)
- [The n8n integration](#the-n8n-integration)
- [Security and data minimisation](#security-and-data-minimisation)
- [Data protection: what is stored, encrypted and kept](#data-protection-what-is-stored-encrypted-and-kept)
- [Tests](#tests)
- [What I'd change for production](PRODUCTION.md)

## Set up with an AI coding agent

Paste this into Claude Code, Cursor, Codex or a similar agent, opened in a clone of this repository. It follows the steps below and stops whenever a person has to act.

```text
Set up this repository (LendLoop) so it runs locally, following README.md exactly.

Rules:
- Never create accounts, sign in, or type passwords or verification codes for me. When a step needs
  Clerk or Convex sign-in, stop, tell me exactly what to click, and wait for me to say it is done.
- Use Clerk development keys only (they start with pk_test_ and sk_test_). Never commit .env or
  .env.local; both are gitignored. Do not print secret values back to me.
- Run long-lived processes (convex dev, next dev) in the background and keep them running.

Steps:
1. Check Node.js 20 or newer, npm, and that Docker is running (`docker info`). If anything is
   missing, tell me what to install and stop.
2. Run `npm install` and `cp .env.example .env.local`.
3. Clerk: ask me to create a Clerk application with email sign-in, copy its publishable and secret
   keys into .env.local, activate the Convex integration at
   https://dashboard.clerk.com/apps/setup/convex, and give you the Frontend API URL. Then add the
   session token claims from README "2. Clerk" step 4 (ask me to run the clerk CLI command or do
   it in the dashboard).
4. Convex: start `npx convex dev --configure new --dev-deployment local` in the background (plain
   `npx convex dev` if a deployment is already configured). If it asks me to log in, hand over.
   Wait until .env.local contains NEXT_PUBLIC_CONVEX_URL.
5. Set the three Convex environment variables from README step 3, using the Frontend API URL.
6. Write .env and start n8n exactly as in README step 4. Confirm http://localhost:5678 responds.
7. Start `npm run dev` in the background and confirm http://localhost:3000 returns 200.
8. Ask me to open http://localhost:3000, sign in once with my email, and tell you that email.
   Then run the seed and setRole commands from README step 5 with it.
9. Run `npm test`, `npm run test:e2e`, `npm run lint` and `npx tsc --noEmit` and report the
   results. The end-to-end setup creates a `+clerk_test` user in my Clerk development app.
10. Report: the URLs, each step's result, and any error quoted exactly. For failures, check the
    README section "If something goes wrong" first.
```

## Local setup

Setup takes about 15 minutes. You need:

- [Node.js](https://nodejs.org) 20 or newer (npm comes with it)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), open and running
- a free [Clerk](https://clerk.com) account (sign-in) and a free [Convex](https://convex.dev) account (database and backend)

Run every command from the project folder.

### 1. Install

```bash
npm install
cp .env.example .env.local
```

`.env.local` holds the web app's settings. Step 4 writes `.env`, which holds n8n's.

### 2. Clerk

1. In the Clerk dashboard, create an application (email sign-in is enough).
2. Open **Configure > API keys** and copy the publishable key and secret key into `.env.local` as `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
3. Open the [Convex integration page](https://dashboard.clerk.com/apps/setup/convex), click **Activate Convex integration**, and copy the **Frontend API URL** (it looks like `https://verb-noun-00.clerk.accounts.dev`). You need it in step 3.
4. Put each user's name and email in the session token, so Convex knows who signed in. Open **Sessions > Customize session token** and set the claims to:

   ```json
   {
     "name": "{{user.full_name}}",
     "email": "{{user.primary_email_address}}",
     "email_verified": "{{user.email_verified}}"
   }
   ```

   Or from the terminal: `npx clerk@latest config patch --json '{"session":{"claims":{"name":"{{user.full_name}}","email":"{{user.primary_email_address}}","email_verified":"{{user.email_verified}}"}}}'`. Without this step everyone appears as "Neighbour", approved loans show no contact email, and `seed:run` / `users:setRole` cannot find you by email.

### 3. Convex

```bash
npx convex dev
```

This logs you in through the browser, asks for a project name (use `lendloop`) and writes `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CONVEX_SITE_URL` into `.env.local`. When it asks where the dev deployment should run, choose **local**: the backend then runs on your machine and can call n8n at `localhost` without a tunnel. (Non-interactive form: `npx convex dev --configure new --dev-deployment local`.)

Leave it running and set the deployment's environment variables in a second terminal:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://verb-noun-00.clerk.accounts.dev
npx convex env set LENDLOOP_WEBHOOK_SECRET "$(openssl rand -hex 32)"
npx convex env set N8N_NOTIFY_WEBHOOK_URL http://localhost:5678/webhook/lendloop/request-events
```

### 4. n8n

This writes `.env` with the same webhook secret Convex has, plus an encryption key for n8n's own credential store, then starts n8n:

```bash
cat > .env <<EOF
LENDLOOP_WEBHOOK_SECRET=$(npx convex env get LENDLOOP_WEBHOOK_SECRET)
N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)
CONVEX_SITE_URL=http://host.docker.internal:3211
GENERIC_TIMEZONE=UTC
EOF
docker compose up -d
```

On every start, a one-shot `n8n-import` container imports the three workflows from `n8n/workflows/` and publishes them, so the JSON in this repository is the source of truth. Open <http://localhost:5678> and create the local owner account to look at the workflows and their executions.

n8n saves its encryption key in the `n8n_data` volume on first start. If you change `N8N_ENCRYPTION_KEY` later, n8n refuses to start with "Mismatching encryption keys"; reset the volume with `docker compose down -v`.

`CONVEX_SITE_URL` in `.env` defaults to `http://host.docker.internal:3211`, which is where n8n reaches a local Convex backend from inside the container.

**If you chose a cloud Convex deployment instead**, Convex cannot reach `localhost`. Start the tunnel profile, which runs a Cloudflare quick tunnel and prints a public `https://….trycloudflare.com` URL:

```bash
docker compose --profile tunnel up -d
docker compose logs tunnel | grep trycloudflare
```

Then set `N8N_NOTIFY_WEBHOOK_URL` on Convex to `https://<tunnel>/webhook/lendloop/request-events`, `N8N_PUBLIC_URL` in `.env` to the tunnel URL, and `CONVEX_SITE_URL` in `.env` to your `https://<name>.convex.site` URL, then `docker compose up -d` again.

### 5. Run the app

```bash
npm run dev
```

Open <http://localhost:3000> and sign in once with your email (Clerk emails you a code). This creates your user in Convex. Then, in another terminal:

```bash
# demo neighbours, tools and loans, plus a pending request on your tools and an overdue loan you borrowed
npx convex run seed:run '{"email":"you@example.com"}'

# make yourself an admin
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

**What the demo data is.** The seed (`convex/seed.ts`) creates three made-up neighbours, Alice, Ben and Chloe (with `@example.com` emails), eight tools they lend, and four requests between them, so some tools show as on loan or booked. With your email it also gives you two listings (an extension ladder and a pressure washer), a pending request from Chloe on your ladder, and an overdue loan of Chloe's camping stove. Running it again is safe: it reuses existing seed users and tools. Everything on the board is real data in Convex; anything you list appears alongside it. The board on the landing page's hero is a static illustration; the "Tools on the board now" list below it is live.

Use the email you signed in with. Both are internal functions: they can be run from the CLI or the Convex dashboard, never from the browser.

### 6. Try it

- Signed out, the home page lists available tools by name and category only.
- **All tools**: filter by category, list a tool, request to borrow one. Check the n8n **Executions** tab: the request notification ran, and under **My requests** the request shows "Notification sent just now".
- **Incoming requests**: approve or decline the seeded request on your ladder; mark a loan as returned.
- **My requests**: the seeded camping stove loan is overdue. In n8n, open "LendLoop: daily overdue reminders" and click **Execute workflow** (the manual trigger runs the same path as the 09:00 schedule). The loan then shows "Overdue reminder sent just now". Run it again: no second reminder is sent the same day.
- **Admin**: mark a neighbour as a Trusted Lender (a badge appears on their tools), remove any listing, see every loan, and see automation failures.
- To see the failure path, `docker compose stop n8n` and make a request. Convex retries with backoff and, after the last attempt, the failure shows on the request and on the admin page. Errors inside n8n runs go to the error workflow, which also reports to the admin page.

### If something goes wrong

- **`docker compose up` fails to connect:** Docker Desktop is not running. Open it and try again.
- **n8n exits with "Mismatching encryption keys":** `N8N_ENCRYPTION_KEY` changed after the first start. Run `docker compose down -v`, then `docker compose up -d`.
- **Port 3000 is taken:** run `npm run dev -- -p 3100` and open <http://localhost:3100>.
- **Signed in, but the page loads forever or shows no data:** `CLERK_JWT_ISSUER_DOMAIN` on Convex does not match your Clerk Frontend API URL. Check it with `npx convex env get CLERK_JWT_ISSUER_DOMAIN`.
- **No notification in n8n after a request:** check `npx convex env get N8N_NOTIFY_WEBHOOK_URL`, and that the secret in `.env` equals `npx convex env get LENDLOOP_WEBHOOK_SECRET`. Restart n8n after editing `.env`.
- **Everyone shows as "Neighbour", or `setRole` says "No user with email":** the Clerk session token is missing the `name` and `email` claims (setup "2. Clerk", step 4). Add them, then sign out and in again.
- **Google sign-in says "Sign in to Clerk":** normal for a Clerk development app, which uses Clerk's shared Google login. Email sign-in avoids it.

### Running checks

```bash
npm test          # access rules, validation, HTTP endpoints, HMAC, erasure (vitest + convex-test)
npm run test:e2e  # the app in a real browser (Playwright); see Tests for the signed-in part
npm run lint
npx tsc --noEmit
```

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Clerk publishable key for the browser. |
| `CLERK_SECRET_KEY` | `.env.local` | Clerk secret key, used by the Next.js proxy (`proxy.ts`). |
| `CONVEX_DEPLOYMENT` | `.env.local` | Which Convex deployment the CLI targets. Written by `npx convex dev`. |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Convex client URL. Written by `npx convex dev`. |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | `.env.local` | Convex HTTP actions URL. Written by `npx convex dev`; informational. |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Clerk Frontend API URL. Convex validates session tokens against it. |
| `LENDLOOP_WEBHOOK_SECRET` | Convex env and `.env` | Shared HMAC secret for both directions. 32 random bytes, hex. |
| `N8N_NOTIFY_WEBHOOK_URL` | Convex env | The n8n webhook Convex calls when a request changes. |
| `N8N_ENCRYPTION_KEY` | `.env` | Encrypts n8n's credential store. Keep it stable across restarts. |
| `CONVEX_SITE_URL` | `.env` | Convex HTTP actions URL as seen from the n8n container. |
| `GENERIC_TIMEZONE` | `.env` | Timezone for the daily schedule. Default `UTC`. |
| `N8N_PUBLIC_URL` | `.env` | Only with the tunnel profile: the public URL n8n should advertise for webhooks. |

Real values live only in `.env.local`, `.env` and the Convex deployment, all outside git. The workflow JSON reads the secret and the Convex URL from n8n's environment (`$env.…`), so the exported files contain neither.

## Architecture

```
 Browser (Next.js, Clerk UI)
   │  Clerk session token (JWT, aud "convex")
   ▼
 Convex ─────────────────────────────────────────────────────────────┐
   queries / mutations          every call: verify token, load the  │
   (tools, requests, users)     user row, check role and ownership  │
   │                                                                  │
   │ scheduler.runAfter(0, notify.deliver) inside the mutation       │
   ▼                                                                  │
 notify.deliver (action) ── POST, HMAC signed ──►  n8n               │
   retries 5x with backoff,                         1. Request notification
   records failure if all fail                         verify ► 202 ► notify (mock) ► signed write-back
                                                    2. Daily overdue reminders
 HTTP actions (convex/http.ts) ◄── POST, HMAC signed ── schedule ► fetch overdue ► remind (mock) ► write-back
   /n8n/overdue  (signed response)                  3. Error handler
   /n8n/events   (idempotent write-back)               any failed run ► log ► signed report to /n8n/events
```

**Data model** (`convex/schema.ts`):

- `users`: Clerk token identifier, name, email, `role` (`admin` or `user`), `trustedLender`.
- `tools`: owner, name, category, condition, description. Removal is a soft delete (`removedAt`) so loan history still makes sense.
- `requests`: tool, lender, borrower, start and end date, status. A request moves `pending → approved → returned`, or ends as `declined` or `cancelled`. An approved request is the loan; it is overdue when its end date has passed and it is not yet returned. Availability is derived from approved requests rather than stored, so it cannot drift.
- `automationEvents`: everything the automation layer did (notification sent, reminder sent, webhook failed, n8n run failed), unique on `idempotencyKey`. The loan cards show the latest five, for example "Overdue reminder sent 2 days ago".
- `usedSignatures`: signatures the HTTP endpoints have already accepted, for replay protection. Pruned hourly by a cron.

**Code layout**:

```
app/page.tsx                public landing page
app/(app)/…                 signed-in pages: tools, listings, requests, incoming, admin
components/                 UI pieces shared by those pages, incl. the sign-in modal
lib/safe-next.ts            post-sign-in redirect check (same-site paths only)
proxy.ts                    Clerk route protection (UX only, see below)
convex/lib/auth.ts          getViewer / requireUser / requireAdmin
convex/lib/hmac.ts          sign / verify, shared by both directions
convex/tools.ts             listings
convex/requests.ts          borrow requests and loans
convex/users.ts             user sync, trusted lender, role bootstrap
convex/notify.ts            outbound webhook with retries
convex/http.ts              inbound endpoints for n8n
convex/automation.ts        idempotent write-backs, overdue query, replay store
convex/seed.ts              demo data
convex/*.test.ts, lib/*.test.ts   tests
n8n/workflows/*.json        exported workflows
docker-compose.yml          n8n, workflow import, optional tunnel
```

## Roles and access control

### Where the role lives

The role is a column on the Convex `users` table, not in Clerk public metadata.

- **The check happens where the data is.** Every rule is enforced in a Convex function, which already reads the database. Reading the role from the same database, in the same transaction, means the check and the data it protects can never disagree.
- **Changes take effect on the next call.** A role in Clerk metadata travels inside the session token, so a demoted admin keeps admin rights until the token refreshes, and the JWT template has to be edited to include it. Reading the row means a demotion applies immediately.
- **Nobody can grant themselves a role.** New users are always created as `user` by `users.ensure`, from the verified token only. The client never sends a role. Promotion is an internal mutation (`users:setRole`) that only the Convex CLI or dashboard can call.

The cost is one indexed read per call.

### Rules, enforced in Convex

Every public query and mutation starts with `requireUser` or `requireAdmin` (`convex/lib/auth.ts`), then checks ownership against the loaded document.

| Action | Who | Where |
| --- | --- | --- |
| See available tools (name and category only) | anyone | `tools.publicAvailable` |
| See all tools with availability, filter by category | signed in | `tools.list` |
| Create a listing | signed in | `tools.create` |
| Edit a listing | owner only (not admins) | `tools.update` |
| Remove a listing | owner or admin | `tools.remove` |
| Request to borrow | signed in, not your own tool, no overlap with an approved loan | `requests.create` |
| Approve, decline, mark returned | the lender of that tool only | `requests.approve`, `decline`, `markReturned` |
| Withdraw a pending request | the borrower only | `requests.cancel` |
| My requests / incoming requests | your own rows only, via indexes on borrower and lender | `requests.myRequests`, `requests.incoming` |
| See all loans, all listings, all users, automation failures | admin | `requests.allLoans`, `tools.listForAdmin`, `users.listForAdmin`, `automation.recentFailures` |
| Mark a Trusted Lender | admin | `users.setTrustedLender` |
| n8n endpoints | holder of the shared secret | `convex/http.ts` |

Some choices worth calling out:

- Admins can remove any listing but cannot edit someone else's text. Moderation is removal, not rewriting.
- Only the lender marks a loan as returned, because they are the one who knows it came back.
- A request that is missing and a request that is someone else's give the same error ("Request not found"), so ids cannot be probed.
- `proxy.ts` and the hidden Admin tab are convenience only. Calling any function directly with another user's ids fails in Convex; the tests do exactly that.

The HTTP endpoints for n8n have no Clerk user. They authenticate the caller as the automation service through the HMAC signature, and they can only do two narrow things: read the overdue list and record automation events.

## The n8n integration

Three workflows live in `n8n/workflows/`:

1. **Request notification** (`request-notification.json`). Convex posts to `/webhook/lendloop/request-events` when a request is created, approved, declined, withdrawn, returned, or cancelled because its listing was removed. The workflow verifies the signature, answers `202` straight away, composes a message for the right person (the lender for new and withdrawn requests, the borrower for decisions), and writes a signed `notification` event back to Convex. Invalid signatures get `401`.
2. **Daily overdue reminders** (`overdue-reminders.json`). At 09:00 it posts a signed request to Convex `/n8n/overdue`, verifies Convex's signed response, sends one reminder per overdue loan and writes a signed `reminder` event back for each.
3. **Error handler** (`error-handler.json`). Set as the error workflow of the other two. When any of their runs fails, it logs the failure and reports it to Convex as a `workflow_error`, which appears on the admin page.

The notification channel is a mock: the composed message (`to`, `subject`, `text`) is the output of the "Send … (mock)" Code node and is kept in every execution's data. Swapping it for real email means replacing that node with n8n's Send Email node and an SMTP credential stored in n8n.

### Signing

Both directions use the same scheme (`convex/lib/hmac.ts`, mirrored in the Code nodes):

```
X-LendLoop-Timestamp: <unix seconds>
X-LendLoop-Signature: sha256=<hex HMAC-SHA256(secret, "<timestamp>.<raw body>")>
```

- The receiver recomputes the HMAC over the **raw** body bytes (the n8n webhook uses the raw body option) and compares in constant time.
- Timestamps more than 5 minutes from the receiver's clock are rejected.
- Inside that window, each signature is accepted once: Convex stores accepted signatures in `usedSignatures`; n8n keeps recent ones in workflow static data. A captured request cannot be replayed.
- A missing secret fails closed.
- Convex also signs the bodies it returns to n8n, and n8n checks them before acting on the overdue list.
- Rejections return a bare `401` without saying which check failed; the reason is logged on the receiving side.

### Idempotency

- Every write-back carries an `idempotencyKey`. Convex stores one `automationEvents` row per key; a repeat is a no-op, and a `failed` row can only be upgraded to `sent`, never duplicated.
- Notification keys are `notification:<requestId>:<event>`. Each status change happens at most once per request, so the key is stable across every retry.
- Reminder keys are `reminder:<requestId>:<YYYY-MM-DD>`. The overdue endpoint leaves out loans that already have a sent reminder today, so running the workflow twice on the same day, or n8n retrying, does not remind anyone twice.
- The notification workflow also remembers event ids for 24 hours, so if Convex retries a delivery that n8n had in fact processed, the recipient is not notified twice.

### Retries and failure visibility

- **Convex to n8n**: `notify.deliver` is scheduled from inside the mutation, so a webhook goes out if and only if the state change commits. On a network error, 5xx, 408 or 429 it retries 4 more times (after 30 s, 2 min, 10 min, 30 min). Other 4xx responses, such as a signature mismatch, are not retried. When it gives up it records a `webhook` failure, visible on the loan and on the admin page.
- **n8n to Convex**: every HTTP Request node retries 4 times, 5 seconds apart. Anything that still fails, including a bad signature on a Convex response, fails the run, which triggers the error workflow.
- **n8n runs**: every execution, failed or successful, is saved (`EXECUTIONS_DATA_SAVE_ON_*`), and failures are also reported back to Convex. Nothing fails silently: a failure is either on the admin page, in n8n's execution list, or both.

## Security and data minimisation

- **Public page**: `tools.publicAvailable` returns tool name and category, and the document id React needs as a key. No owner, description or availability details.
- **Signed-in board**: shows the lender's first name and the Trusted Lender badge, never their email.
- **Contact details** are shared only between the two parties of an **approved** loan, while it is active, because that is when they need to arrange pickup. Pending, declined and finished requests show first names only.
- **Webhook payload to n8n** contains exactly what a notification needs: event, request id, recipient first name and email, the other party's first name, tool name and dates. No descriptions, roles or anyone else's data.
- **Overdue payload** contains the borrower's first name and email, tool name, due date and days overdue. Lenders' details never leave Convex.
- **Write-backs** store a masked address (`c***@example.com`) in the activity detail, not the full email.
- **Admin access**: every admin query and mutation checks the role inside Convex (`requireAdmin`), so the data is locked even if someone calls the API directly. The `/admin` page is only the front door: a non-admin who opens it is sent back to All tools with a "not authorised" toast, and never sees the Admin tab.
- **Avatars**: without an uploaded photo, a [DiceBear](https://www.dicebear.com) "Lorelei" face is drawn in the browser from the user's Clerk id. Nothing is sent to an avatar service, so no name or email leaves the app for it.
- **Input validation**: Convex validators on every argument, trimmed and length-limited text, date format and range checks, a 30-day maximum loan, a 16 KB cap on webhook bodies, and request ids from n8n checked with `normalizeId` and an existence lookup. A rejected field comes back as `{ field, message }` (`convex/lib/errors.ts`) and the form shows it in red under that field; other failures show as a red toast (Sonner), and successes as a green one.
- **Secrets** are only in environment variables (Convex deployment env, `.env` for compose). n8n reads them through `$env`, so the exported JSON has none. `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` is what allows that; [PRODUCTION.md](PRODUCTION.md) covers the trade-off.
- **n8n** listens on `127.0.0.1:5678` only.

## Data protection: what is stored, encrypted and kept

LendLoop holds ordinary personal data (names, email addresses, free-text notes). It holds no special-category or health data. The controls below are matched to that, and the production note says what changes if that stops being true.

### Data inventory

| Data | Where it lives | Who can read it | Kept for |
| --- | --- | --- | --- |
| Password, OAuth tokens, sessions | Clerk only. LendLoop never sees or stores them. | Clerk | Clerk's policy |
| Name, email, Clerk subject id | Convex `users` | Name: first name only, to signed-in users. Email: only the other party of an active approved loan, and admins. | Until erased (below) |
| Role, Trusted Lender flag | Convex `users` | The user themself; admins | Until erased |
| Tool listings | Convex `tools` | Name and category: everyone. The rest: signed-in users. | Soft-deleted on removal, so loan history stays readable |
| Requests, dates, optional note | Convex `requests` | The lender and borrower of that request; admins | Note cleared on erasure |
| Automation log | Convex `automationEvents` | The two parties; admins | Stores masked emails only (`c***@example.com`) |
| Accepted webhook signatures | Convex `usedSignatures` | Nobody (internal) | Pruned daily by a cron |
| Notification and reminder runs | n8n execution history (Docker volume) | Whoever runs n8n | Prune on a schedule in production (see PRODUCTION.md) |

### Encryption

- **In transit:** Clerk and Convex cloud endpoints are HTTPS and WSS only. Calls between Convex and n8n are signed with HMAC-SHA256 (see [Signing](#signing)); in production they also go over HTTPS. Locally everything runs on `localhost` over plain HTTP, which is normal for development and never used for real data.
- **At rest:** Convex [encrypts all data at rest](https://docs.convex.dev/production/state/) in its cloud. Clerk stores and hashes credentials. n8n encrypts its credential store with `N8N_ENCRYPTION_KEY`. A local Convex backend keeps its data in plain files on your disk: development only.
- **Deliberately not field-encrypted:** email addresses stay readable inside Convex, because the app looks users up by email and n8n needs the address to send mail. Encrypting the field with a key held by the same backend would add key handling without taking the data out of reach of anyone who can run code there. Minimisation does the protecting instead: emails never reach the browser except for the two parties of an active loan, are masked in logs, and only the fields each workflow needs are sent to n8n.
- **Secrets** live in environment variables only (Convex env, `.env`, `.env.local`). Git ignores all three. HMAC signatures are compared in constant time.

### Browser protections

Every response carries:

- a Content-Security-Policy: same-origin by default, plus the hosts Clerk's sign-in needs (built by `clerkMiddleware`) and the Convex URL; no plugins, no framing, forms post to the app only;
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and a `Permissions-Policy` that turns off camera, microphone, location and payment;
- no `X-Powered-By` header.

Check them with `curl -sI http://localhost:3000/`.

### Erasure (right to be forgotten)

```bash
npx convex run users:erase '{"email":"person@example.com"}'
```

This replaces the person's name with "Former neighbour", removes their email, takes their listings down, cancels their open requests and clears every free-text note they were part of. Loan records stay, without identifying the person, so the other party's history still makes sense. Delete the user in the Clerk dashboard as well. Like `setRole`, it is an internal function: the CLI or dashboard can run it, the browser cannot. A test covers it.

### Logging

Server logs carry event ids, attempt counts and error reasons. They never include names, emails or notes.

## Tests

There are two layers. Unit and access tests check every rule where it is enforced, in the Convex functions. End-to-end tests drive the running app in a browser the way a person would.

### Unit and access tests

`npm test` runs 33 tests with vitest and [convex-test](https://docs.convex.dev/testing/convex-test), against the real schema and functions:

- `convex/access.test.ts`: anonymous users get name and category only and cannot write; only owners edit; only owners or admins remove; only the lender approves, declines or marks returned; only the borrower withdraws; no self-borrowing or double-booking; users see only their own requests; admin-only queries and mutations reject users; contact email appears only on an approved loan; the HTTP endpoints reject unsigned, wrongly signed and replayed calls; reminder write-backs are idempotent and stop the loan being listed again that day; unknown request ids are rejected; dates must be real calendar days (`2026-02-31` is refused), start today or later, end on or after the start and span at most 30 days; one pending request per borrower and tool; notes over 300 characters are refused and blank notes dropped; listing text is trimmed, required and length-limited; status changes only go pending, approved, returned; a lender cannot approve overlapping loans; removed listings cannot be borrowed, edited or approved; erasure removes the person's name, email, listings, open requests and notes, and their old session no longer maps to an account.
- `convex/hmac.test.ts`: the signature matches a plain Node `crypto` HMAC (what the n8n Code nodes compute); tampered bodies, wrong secrets, mismatched and stale timestamps, and missing secrets or headers all fail.
- `lib/safe-next.test.ts`: the `?next=` redirect after sign-in keeps same-site paths and refuses anything a browser would treat as another site (`https://…`, `//host`, `/\host`).

Inputs are validated on the server by Convex's argument validators (types, ids, enums) and then by each function's own checks (dates, lengths, ownership, status). The forms repeat the simple limits (`required`, `maxLength`, `min` dates) only so people see mistakes before sending.

### End-to-end tests

`npm run test:e2e` runs Playwright against the app. It starts `npm run dev` itself, or reuses one already running (set `E2E_BASE_URL` if it is not on port 3000).

- `e2e/public.spec.ts`, always: the landing page shows live tools by name and category only; the sign-in modal opens from the URL, switches to sign-up and closes with Escape; every app page sends signed-out visitors to the modal with the right `next`; the security headers are present.
- `e2e/signed-in.spec.ts`: the header nav reaches every page; the category filter shows only that category; the borrow dialog closes with Escape and the browser blocks an end date before the start; a request is sent, shows as pending under My requests and is withdrawn; a tool is listed, edited and removed; a name the server rejects shows its message under the Name field and clears on edit.
- `e2e/roles.spec.ts`, with a lender, a borrower and an admin in separate browser sessions: the lender approves a request, after which both sides see the loan with each other's email (and not before), then marks it returned; the lender declines a request and the borrower sees it declined with no contact details; a lender cannot borrow their own tool; the admin marks a Trusted Lender and the badge appears on their tools; the admin removes another neighbour's listing and it disappears for its owner; the admin sees every section and other neighbours' loans; a regular user has no Admin tab and is sent back from `/admin` with a "not authorised" toast.

Each test creates its own data with a unique name. Before and after every run, `seed:clearTestData` deletes everything the two test users made (their listings, every request they lent or borrowed, and those requests' automation events). It only touches `+clerk_test` accounts, so the admin page and loan lists show only real and demo data, and the suite can run again and again.

Nothing has to be prepared by hand. Before the signed-in tests, `e2e/auth.setup.ts`:

1. creates two test users in **your** Clerk development app if they are not there yet: `lendloop+clerk_test@example.com` (a regular user) and `lendloop-admin+clerk_test@example.com` (made admin). Clerk never sends real email to `+clerk_test` addresses; `E2E_CLERK_USER_EMAIL` and `E2E_CLERK_ADMIN_EMAIL` override them,
2. loads the demo data with `npx convex run seed:run` (safe to repeat),
3. signs each user in through Clerk's Backend API with [`@clerk/testing`](https://clerk.com/docs/guides/development/testing/playwright/overview), so no email code is needed, and sets their roles with `users:setRole`.

It uses `CLERK_SECRET_KEY` from `.env.local` and stops if that is not a development key (`sk_test_`), so it can never touch a production Clerk instance. The test users can be deleted from the Clerk dashboard at any time; the next run recreates them. The signed-in tests need the session token claims from setup "2. Clerk", step 4.

### Manual integration run

Both workflows were also run against n8n 3.6.0 in Docker with a local Convex backend: signed notification delivery and write-back, the overdue run and its same-day re-run, the error workflow reporting a failed run, and Convex's retry and give-up path with n8n stopped.
