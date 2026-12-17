# SaaS hardening — staging checklist

Base: feat/multitenant-saas. This is a code-only change; no production database, Meta account, or Coolify deployment was changed.

## Before merge or deployment
- Run npm ci, lint, typecheck, unit tests, build on this branch; CI is expanded to the SaaS/fix branches.
- Back up database and Storage. Run migrations 038–040 **on a staging Supabase project first** with matching application version; old application code cannot use the new AI slot RPC or private files. Deploy migration/app together during a maintenance window.
- Verify anonymous role cannot execute billing, trial, AI claim, or quota mutations; use two genuine test workspaces and each role to check database/RPC, inbox attachments, and knowledge access. Test account signup and one-time trial expiry/cancellation; confirm an expired workspace cannot restart its trial. Verify AI human takeover/parallel inbound and quota exhaustion.
- Test images, audio, videos, documents, existing chat-media references, external media, and live Meta sends. Chat uploads use stable authenticated references and short-lived signed links; signed links from Supabase must be publicly reachable by Meta. Older attachments from a changed Storage origin may need manual URL migration. Clear any CDN/cache of old public customer files; existing cached copies cannot be revoked by a database policy alone.
- Flow-media remains public for deliberately shared reusable assets. Do not store customer documents there.
- Plans now advertise one WhatsApp number until the schema and UI genuinely support multiple. Prices were not changed.
- Billing is still disabled until a genuine provider adapter is implemented. The atomic RPC requires a pre-linked subscription and verified provider event time/period; the future adapter must verify amounts/currency/plan mapping, bind the provider subscription to the checkout/account securely, reconcile events and test renewals, expiry, cancellations, ordering, and refunds against provider sandbox. Do not enable payments before this work. Historical billing journals are not reconciled automatically.
- Salla OAuth, Embedded Signup, Coexistence, and broader live end-to-end integration remain separate work. No existing production data was touched.

## Rollback
Rollback code and database in coordination, using a tested backup in staging. Do not simply make customer media public again. Restrict external customer onboarding until the verified staging tests pass.
