# WATSS completion report

## Status

**Not production ready.** This is a hardening milestone and Salla
integration foundation, not completion of Phases 0-13. Draft PR #9
remains open; no production deployment, migration, payment, real
WhatsApp campaign, or live Salla authorization was performed. See
[WATSS-ROADMAP.md](./WATSS-ROADMAP.md) for the remaining work.

## Completed in this milestone

- Removed build-time Google Fonts network fetches and retained
  Arabic/English system-font fallback stacks.
- Added PostgreSQL-backed durable per-recipient campaign jobs, scheduled
  execution, atomic campaign/message quota reservation, job uniqueness,
  `SKIP LOCKED` claims, stale-lease recovery, exponential retries, and
  dead-letter handling. Dashboard and public API campaign flows now
  enqueue work for a cron worker; they do not depend on an open browser.
- Added worker-time subscription and marketing-consent/suppression checks.
  Exact STOP/START-style English and Arabic keywords update contact
  consent state; opt-outs stop subsequent automation processing.
- Added Salla OAuth state handling, tenant/merchant mapping, encrypted
  token persistence and refresh, HMAC webhook verification and
  duplicate-event tracking, initial paginated product/customer/order
  synchronization, and an Arabic/English integrations page.
- Added migrations 043-044 and setup/configuration documentation.

## Partial, missing, or externally blocked

- The campaign queue is PostgreSQL-backed, **not BullMQ/Redis**. Shared
  Redis rate limiting, a dedicated always-on worker service, queue
  dashboards/alerting, and backup/recovery drills remain unimplemented.
  Configure an external scheduler to call `/api/cron/broadcasts` using
  `BROADCAST_CRON_SECRET`.
- Delivery is at-least-once if Meta accepts a message but WATSS fails
  before saving the result; Meta send idempotency is not available here.
  Failed attempts are not refunded/reconciled.
- The payment adapter remains disabled. Subscription/entitlement checks
  are enforced, but provider checkout, verified payment lifecycle,
  reconciliation, and Salla subscription synchronization are not complete.
- Salla OAuth, scopes, signature format, webhook headers/event payloads,
  and uninstall semantics have not been verified against a registered
  partner app and disposable merchant. No external connection or approval
  is claimed. See [docs/salla-integration.md](./docs/salla-integration.md).
- Salla synchronization stores tenant-scoped raw JSON for products,
  customers and orders. Normalized variants/images/categories/stock,
  shipment and tracking data, incremental sync cursors, abandoned carts,
  recovery campaigns, coupons, and merchant billing data are not complete.
- Uninstall removes token values and synchronized record payloads but
  retains connection identity and event/sync history. Confirm retention
  requirements and provide deletion controls before marketplace review.
- Marketing consent currently relies on exact inbound keywords and
  stored contact state. A broader consent capture/audit UX, suppression
  exports, and end-to-end template/session policy validation remain open.
- Hosted Supabase RLS/service-role behavior, external provider
  integration, browser/mobile UX, Docker, backup/restore, and deployment
  rollback tests were not run.

## Verification

Tests used local fixtures and synthetic build configuration; no real
credentials were used.

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | Passed: 695 tests across 75 files. |
| `npm run lint` | Passed with 77 warnings and no errors. |
| `npm test --prefix tests/dbtest` | Passed in disposable PGlite; full migration chain including 043-044 applied and queue/RLS regression checks passed. Not hosted Supabase. |
| `npm audit --omit=dev --audit-level=high` | Passed; zero reported production dependency vulnerabilities. |
| `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=synthetic-anon-key SUPABASE_SERVICE_ROLE_KEY=synthetic-service-role-key ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000 APP_URL=https://example.test npm run build` | Passed. Build reported existing Next.js middleware and Edge Runtime deprecation warnings. |
| `git diff --check` | Passed. |

`npm ci` was not rerun in this continuation because dependency manifests
were unchanged. No dedicated secret-scanning, coordinated code-review,
or CodeQL tools were available. External Salla/Meta tests, integration
tests against hosted services, and browser/mobile E2E were not run.

## Key files

**Changed:** `.env.example`, `README.md`, `WATSS-ROADMAP.md`,
`docs/public-api.md`, `src/app/api/v1/broadcasts/route.ts`,
`src/app/api/whatsapp/broadcast/route.ts`,
`src/app/api/whatsapp/webhook/route.ts`, `src/app/globals.css`,
`src/app/layout.tsx`, `src/components/layout/sidebar.tsx`,
`src/hooks/use-broadcast-sending.ts`, English/Arabic translation
resources, `src/lib/usage/index.ts`,
`src/lib/whatsapp/broadcast-core.ts`, Salla client/callback handling,
`tests/dbtest/test.sql`, and this report.

**Added:** `docs/salla-integration.md`,
`src/app/api/whatsapp/broadcast/queue/route.ts`,
`src/app/api/cron/broadcasts/route.ts`, the Salla API routes and
integrations page, `src/lib/salla/` client/security/tests,
`src/lib/whatsapp/broadcast-worker.ts`,
`src/lib/whatsapp/marketing-consent.ts` and tests, and
`supabase/migrations/043_durable_broadcast_queue.sql` plus
`044_salla_integration_foundation.sql`.

## Required configuration and manual steps

- Apply migrations 043-044 to a **disposable/staging database first**;
  review the SQL and back up before any production migration.
- Set the server-only Supabase service-role key, `ENCRYPTION_KEY`,
  `APP_URL`, and `BROADCAST_CRON_SECRET` privately. Configure a scheduler
  to invoke the cron endpoint regularly.
- Salla test setup requires `SALLA_CLIENT_ID`, `SALLA_CLIENT_SECRET`,
  `SALLA_OAUTH_SCOPES`, and `SALLA_WEBHOOK_SECRET`; configure callback
  and webhook URLs in the Partner Portal and verify their exact current
  requirements. Do not copy production credentials into tests.
- Payment configuration alone does not activate billing: the provider
  adapter is intentionally unavailable until implemented and verified.
- Complete the privacy policy, terms, DPA, retention policy, and real
  support contact. They must be reviewed by the operator; no legal
  compliance or marketplace approval is claimed.
