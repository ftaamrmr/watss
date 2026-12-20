# WATSS roadmap and audit status

Snapshot: 2026-12-20, based on `fix/saas-security-hardening-20261217`
at `72633cf`. This is a preliminary risk-based audit, not a complete
security assessment. The repository has 42 migration files (001-042);
the disposable migration harness applied them, but each migration and
every service-role path have not yet been individually reviewed.

## Existing or partial

- Shared inbox, contacts, pipelines, broadcasts, flows, automations, AI
  knowledge and manual WhatsApp configuration exist. Arabic and English
  resources exist; full UI and responsive parity are unverified.
- Accounts, membership, RLS, plans, subscriptions, quota RPCs, platform
  admin, private chat media and billing-event journaling exist. The
  two-tenant database harness is not a substitute for hosted Supabase
  authorization, Storage or service-role integration tests.
- Trial and period expiration are evaluated by subscription entitlement
  functions; cancellation and reconciliation need real-provider testing.
  The payment provider is **disabled**, not a working gateway.
- Dashboard sends, API single sends, flow and automation messages use
  monthly message metering; AI auto-replies use the flow sender. Public
  API broadcasts still bypass both broadcast and message quotas. The
  dashboard broadcast path reserves both counters separately. Metering
  reserves before sending and does not refund failed attempts.
- Inbound Meta message idempotency, billing-event journal and cron
  endpoints exist. Coverage of all event and retry scenarios is partial.
  Rate limits are process-local. Public broadcasts use `after()`;
  dashboard delivery depends on the client. Neither is durable.
- A Dockerfile and health endpoint exist. Coolify worker/Redis setup,
  production backup, restoration and rollback procedures are incomplete.

## Production blockers, in order

1. Finish an independent tenant/RLS and service-role audit, including
   remaining cross-table relationships; verify two isolated merchants
   against hosted staging as described in `docs/saas-hardening-rollout.md`.
2. Unify all message and broadcast metering, reconcile failed sends,
   enforce consent/suppression and WhatsApp template/session rules.
   Introduce durable, idempotent jobs, leases, retries, dead letters,
   scheduling, recovery and shared rate limits before running campaigns.
3. Implement and verify a real payment adapter and billing reconciliation;
   decide Salla versus direct billing authority to prevent double charging.
4. Build Salla authorization, merchant/workspace binding, encrypted
   tenant credentials, refresh, verified webhooks, idempotent processing,
   uninstall/deletion and least-privilege scopes against the current
   official partner documentation and a disposable test store.
5. Add paginated and incremental commerce synchronization, then
   abandoned-cart recovery, order updates, consent-aware campaigns,
   grounded AI and auditable attribution/analytics.
6. Implement and verify Meta Embedded Signup, keep manual configuration,
   and complete merchant onboarding, integrations dashboard, localization
   and accessibility/mobile testing.
7. Prepare independently reviewed legal documents, support process,
   retention/deletion policy, Salla marketplace materials, and
   production runbooks. Obtain required partner/Meta approvals.

## Salla implementation gate

No Salla endpoints, scopes, signatures or connection success are claimed
as implemented. Official references: [authorization](https://docs.salla.dev/authorization),
[webhooks](https://docs.salla.dev/webhooks), and
[partner portal](https://salla.partners/). Direct retrieval of the first
two failed in this environment; verify current details and supported
events directly before implementation. A real Salla partner app,
authorized test merchant and non-production credentials are required
for end-to-end verification.

## Marketplace submission checklist

- [ ] Verify installation, reconnect, uninstall and deletion with a demo store.
- [ ] Document and justify each approved scope and subscription event.
- [ ] Establish a single billing authority and trial policy.
- [ ] Publish verified privacy policy, terms, DPA, retention policy and
      actual support contact; do not use placeholder legal identity.
- [ ] Complete Arabic/English onboarding, usability and security testing.
- [ ] Provide Salla with truthful review materials and obtain approval.

No marketplace approval, legal compliance or production readiness is asserted.
