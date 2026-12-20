# WATSS completion report

## Status

**Not production ready.** This is a first hardening milestone, not
completion of phases 0-13. The full audit, Salla integration and most
requested product and deployment work remain open; see
[WATSS-ROADMAP.md](./WATSS-ROADMAP.md). No deployment, production
migration, real payment or WhatsApp campaign was performed.

## Completed in this milestone

- Flow text, media, button and list messages, including AI auto-replies,
  and automation text/template sends now check subscription write
  access and reserve a monthly message credit before calling Meta.
- Public API single-message sends now reserve a monthly message credit
  and return the existing `quota_exceeded` response when exhausted.
- Added isolated regression tests for these paths. No new migration or
  dependency was introduced.

Reservations count attempted sends, including failures. There is no
refund/reconciliation and no atomic combined subscription-and-credit
transaction. The public API broadcast quota bypass, durable delivery,
consent and retry/idempotency work remain release blockers.

## Changed files

- `src/lib/flows/meta-send.ts`
- `src/lib/automations/meta-send.ts`
- `src/lib/flows/meta-send-quota.test.ts`
- `src/app/api/v1/messages/route.ts`
- `src/app/api/v1/messages/route.test.ts`
- `docs/public-api.md`, `README.md`, `WATSS-ROADMAP.md`, this report.

## Verification

All commands used local fixtures and synthetic configuration. The
available runtime was Node 26.13.1, outside the package's Node 24 engine.

| Command | Result |
| --- | --- |
| `npm ci --ignore-scripts` | Passed; lifecycle scripts skipped. |
| `npm ci --ignore-scripts --prefix tests/dbtest` | Passed. |
| `npm test` | Passed: 679 tests, 73 files. No coverage percentage collected. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed with 77 warnings. |
| `npm test --prefix tests/dbtest` | Passed; disposable PGlite harness applied 42 migrations. Not hosted Supabase. |
| `npm audit --omit=dev --audit-level=high` | Passed; zero reported vulnerabilities. |
| `npm run build` | Failed: Google Fonts unavailable from this environment; synthetic public configuration supplied. |

Docker build/health checks, live Meta/Salla sandboxes, browser/mobile
end-to-end testing and hosted Supabase integration were not run.
Dedicated secret-scanning, coordinated code-review and CodeQL validation
tools were unavailable in this session.

## Configuration and external blockers

No new environment variables were added. Existing examples and their
requirements are in `.env.example`; server-side Supabase service role,
encryption key, Meta app secret and cron secret must be supplied
privately, never committed. Configure real operator identity and support
contacts; current examples are placeholders. Payment provider variables
do not make an adapter functional. No Salla configuration exists yet.

Do not configure production or claim marketplace readiness from this
milestone. Validate existing manual Meta configuration and a future
Salla app against current official provider documentation with separate
test credentials; Embedded Signup and a Salla setup guide cannot yet be
truthfully provided. Production Coolify deployment, backups, restore
and rollback still require an audited, tested runbook.
