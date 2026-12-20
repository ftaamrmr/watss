# WATSS roadmap and audit status

Status: continuation work on draft PR #9, based on
`fix/saas-security-hardening-20261217`. This is a preliminary risk-based
audit, not a complete security assessment. The repository now includes
migrations 043-044 for durable campaign delivery and Salla foundations;
the disposable migration harness applies the full chain, but each
migration and every service-role path have not been individually reviewed.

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
  API broadcasts now reserve campaign and recipient-message quotas
  atomically. Dashboard and public API campaign delivery is persisted
  per recipient in a PostgreSQL queue with scheduled jobs, leases,
  bounded retries and dead-letter handling. A cron worker sends without
  depending on an open browser. Failed sends are not refunded and
  delivery remains at-least-once across an ambiguous Meta timeout.
- Marketing STOP/START keywords update contact suppression/consent.
  Campaign sends check consent before enqueue and immediately before
  delivery. Consent evidence quality, broader unsubscribe UX, and
  campaign-wide operational reporting remain partial.
- Salla OAuth, encrypted tenant tokens with refresh, merchant mapping,
  webhook signature/idempotency handling, installation/uninstallation
  paths, paginated initial product/customer/order/shipment/abandoned-cart sync,
  and an integrations page are implemented as foundations. Provider scopes,
  exact webhook signatures/event payloads, and token behavior still
  require Salla Partner Portal and disposable-store validation. Synced
  entities remain tenant-scoped raw JSON rather than normalized CRM
  records; webhook updates are incremental but periodic sync is full.
- Inbound Meta message idempotency, billing-event journal and cron
  endpoints exist. Rate limits remain process-local, not distributed
  Redis limits. Coverage of all event/recovery scenarios is partial.
- A Dockerfile and health endpoint exist. Coolify worker/Redis setup,
  production backup, restoration and rollback procedures are incomplete.

## Production blockers, in order

1. Finish an independent tenant/RLS and service-role audit, including
   remaining cross-table relationships; verify two isolated merchants
   against hosted staging as described in `docs/saas-hardening-rollout.md`.
2. Verify consent source and suppression workflows; add refunds or
   reconciliation for reserved-but-failed message credits, and review
   Meta template, customer-service-window and unsubscribe requirements.
   The durable queue does not provide exactly-once Meta delivery.
3. Implement and verify a real payment adapter and billing reconciliation;
   decide Salla versus direct billing authority to prevent double charging.
4. Validate Salla scopes, OAuth responses, signatures, event names and
   payloads in the Partner Portal and a disposable store. Add connection
   revocation UX, explicit retention for audit metadata, and Salla billing
   lifecycle only after confirming current APIs.
5. Add normalized/incremental synchronization for variants, images,
   categories, stock, shipment tracking, coupons and merchant
   metadata. Abandoned-cart recovery, order notifications,
   consent-aware campaign management, grounded AI and verified analytics
   are still missing or partial.
6. Implement and verify Meta Embedded Signup, keep manual configuration,
   and complete merchant onboarding, integrations dashboard, localization
   and accessibility/mobile testing.
7. Prepare independently reviewed legal documents, support process,
   retention/deletion policy, Salla marketplace materials, and
   production runbooks. Obtain required partner/Meta approvals.

## Salla implementation gate

Code-level foundations exist; no live Salla connection or verified
partner approval is claimed. Implementation details and required test
steps are in [docs/salla-integration.md](./docs/salla-integration.md).
Official references: [Salla docs](https://docs.salla.dev/) and
[Partner Portal](https://salla.partners/). A registered partner app,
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
