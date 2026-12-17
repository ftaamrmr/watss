# SaaS security hardening — staging and release gate

## Verification performed 2026-12-17

On the previous hardening commit `68e20b3`, a clean dependency install, TypeScript check, Vitest (643 passing tests in 68 files), lint (zero errors, 78 warnings) and production build passed locally using Node 24 and dummy environment values. GitHub-hosted CI did not start because of an account billing lock; these are local results, not a successful Actions run.

A disposable PGlite 0.3.14 database (PostgreSQL WASM with vector and uuid-ossp) applied all 41 migrations. The regression harness emulates Supabase roles, auth.uid(), storage metadata and default grants; it does not emulate the HTTP Auth, PostgREST, Storage or Realtime services. It reproduced direct membership reassignment before migration 041. After 041, 25 labeled security and compatibility checks passed, including ordinary profile updates, authorized membership RPCs, cross-account link constraints, private chat-media metadata visibility, quota permissions and atomic billing retry behavior.

To reproduce on a disposable checkout with Node and npm:
```sh
npm ci
npm install --no-save --package-lock=false @electric-sql/pglite@0.3.14
node scripts/test-tenant-isolation.mjs
```
No real secrets or external database are required. The script only creates an in-memory database. Do not use it as a replacement for a full Supabase staging test.

## Before merge or production deployment

- Resolve the GitHub Actions billing lock and re-run CI.
- Back up a production-like staging database. Confirm migration 041's composite foreign keys do not encounter any preexisting cross-account records; stop and manually investigate if they do. Do not silently delete or reassign customer data.
- Apply 038–041 in order on staging and deploy matching application code. Verify real PostgREST grants, owner/agent invitations, account transfers, normal profile updates, two-tenant contacts, messages and storage signed URLs. Check any old public attachment links and storage/CDN caching.
- Audit remaining cross-table relationships (deals, broadcast recipients, tag assignments, custom values, automation and flow links), all service-role routes and all SECURITY DEFINER routines. This is not a complete penetration test.
- Validate real Meta API webhook signatures, message sends, templates, and AI handoff using test credentials; verify delivery retries and number onboarding. Do not enable billing until provider signature, price/plan mapping, retry and period handling are tested.
- Verify the applicable repository/upstream license and distribution obligations before selling. Complete Salla partner app OAuth, signed webhooks, scoped order/product APIs, and tenant-specific encrypted secrets. These integrations are separate from this security patch.
- Retain an explicit rollback plan and staging test evidence; production has not been changed by this pull request.

## Additional rollout requirements carried forward

- Deploy migrations and matching application together in a maintenance window: the old app cannot use the new AI slot RPC or private attachments. Back up both database and Storage.
- Test expired trial restart, cancellation, AI human takeover, simultaneous inbound messages, quota exhaustion and every workspace role on real staging.
- Test images, audio, videos, documents and external media; signed links must be reachable by Meta. Old attachment references from changed Storage origins may need migration; cached public copies cannot be revoked by RLS alone. Flow-media remains public for deliberately shared reusable assets only. Do not make customer chat media public as a rollback.
- A single WhatsApp number per account is advertised until multi-number schema and UI support exist; no prices changed. Meta Embedded Signup and Coexistence remain separate work.
- Future billing adapter must verify amounts/currency and securely bind provider subscriptions to checkout/account, test renewals, expiry, refunds, ordering and reconciliation. Historical journals are not reconciled automatically.

## Hosted Supabase extension compatibility (follow-up)

A real CLI push stopped at migration 001 with SQLSTATE 42883 (`uuid_generate_v4` not found). Fresh-install SQL now uses the built-in `pg_catalog.gen_random_uuid()` instead of relying on the uuid-ossp extension search path. Migration 030 installs vector in `extensions` when absent, supports existing vector in public or extensions, and migration 042 fixes the semantic RPC search path for already migrated databases. Existing UUID defaults in previously migrated databases remain unchanged. Do not repair historical migration records or reset a database merely to retry this change.

The revised disposable PGlite harness preinstalls uuid-ossp and vector in `extensions`, resets the migration search path to public, and creates two auth users before applying the schema. All 42 migrations and 26 security/compatibility checks passed, including semantic vector retrieval and tenant isolation. Real hosted CLI retry still needs verification. For previously applied migrations Supabase tracks migration versions, not these changed SQL definitions; 042 is additive.
