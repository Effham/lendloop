# What I'd change for production

LendLoop is built to run locally and be easy to review. These are the changes I would make before real neighbours used it, roughly in priority order.

## Secrets and the n8n boundary

- **Move the HMAC secret into an n8n credential.** Today the Code nodes read `LENDLOOP_WEBHOOK_SECRET` through `$env`, which needs `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`. That keeps the secret out of the exported JSON, but it also lets any Code node in the instance read any environment variable. In production I would turn that block back on and store the secret as a Crypto credential or a custom credential type, so only the nodes that sign or verify can use it. On n8n Enterprise, an external secrets store (Vault, AWS Secrets Manager) would hold it instead.
- **Separate secrets per direction and per environment**, with a rotation plan: accept a current and a previous secret for a short overlap so rotation does not drop events.
- **Run n8n with PostgreSQL, queue mode and external task runners** instead of SQLite and internal runners, behind HTTPS on its own domain. The webhook would sit behind a reverse proxy with rate limiting and a body size limit.
- **Put n8n's replay and duplicate store somewhere durable.** Workflow static data is per workflow and only saved after a run, so two concurrent deliveries of the same event could both pass. Redis with `SET NX` and a TTL, or a check-and-claim call to Convex, would close that.

## Delivery guarantees

- **Close the remind-then-record gap.** If a reminder is sent but the write-back fails every retry, the next day's run can remind again. A two-step claim (n8n reserves the reminder key in Convex before sending, then confirms) makes "at most one reminder per loan per day" strict rather than very likely.
- **A real outbox table** for Convex to n8n events instead of scheduled actions per event, so pending and failed deliveries can be listed, replayed from the admin page and alerted on.
- **Alerting**: the error workflow writes to Convex and n8n's log today. In production it would also page someone (Slack, PagerDuty) and the admin page would show failure counts over time.
- **Real channels**: replace the mock nodes with an email provider (Postmark, SES) through an n8n credential, with per-user notification preferences and an unsubscribe link.

## Auth and access

- **Keep the role in Convex, but audit changes.** Add an `auditLog` table recording who changed roles, trusted-lender status and removed listings, and expose promotion in the admin UI (admins only, with confirmation) instead of only the CLI.
- **Sync users from Clerk webhooks** (`user.updated`, `user.deleted`) so a deleted Clerk account is removed or anonymised in Convex, rather than relying on the client calling `users.ensure`.
- **Verified email only** for anything that sends mail: check `emailVerified` from the token before storing an address.
- **Abuse limits**: rate limits on creating listings and requests per user (the Convex rate-limiter component), and a cap on open requests per borrower.

## Data and privacy

- **Retention**: delete or anonymise finished loans and automation events after a fixed period, and prune n8n execution data on the same schedule, since executions contain names and emails.
- **Erasure on account deletion**: call `users:erase` from a signed Clerk `user.deleted` webhook instead of by hand, and add a data export (a JSON of the person's rows).
- **If the data became sensitive** (for example health information): field-level encryption with keys in a managed KMS, separate from the database, audit logging of every read, signed data-processing agreements with Clerk, Convex and the email provider, and region pinning.
- **Neighbourhoods**: today everyone sees every listing. A real deployment would scope listings to a neighbourhood or radius, which also limits who can see first names.

## Product and scale

- **Pagination** on the admin lists and the tool board, and a denormalised "current loan" on each tool instead of computing availability per tool on every read.
- **Time zones**: due dates are compared in UTC. Store each neighbourhood's time zone and compute "overdue" and the reminder day in it.
- **Pickup and return flow**: borrower-confirmed handover, photos of condition, and a dispute path, rather than the lender's word alone.
- **CI**: run `npm test`, lint and type checks on every pull request, plus an n8n smoke test that imports the workflow JSON into a throwaway container and runs the overdue path against a preview Convex deployment.
