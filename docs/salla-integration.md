# Salla integration setup (foundation)

The repository includes an initial Salla OAuth connection, encrypted
tenant-specific tokens, token refresh, signed webhook handling, and
paginated synchronization of products, customers, orders, shipments,
and abandoned carts. This is
not a marketplace-ready integration. No live merchant, partner
approval, or production connection has been verified.

## Configure a non-production partner app

1. Register a test app in the [Salla Partner Portal](https://salla.partners/).
2. Set its callback URL to the exact value
   `https://<test-host>/api/integrations/salla/callback`. Configure
   `APP_URL` to that same origin, without a trailing slash.
3. Configure only the scopes required by the enabled read operations:
   `offline_access`, `products.read`, `customers.read`, `orders.read`,
   `carts.read`, and `shipping.read`.
   Confirm the current scope names and dependencies in Salla's official
   documentation and partner portal before requesting merchant consent.
   Existing connections need authorization for the additional
   `shipping.read` scope before shipment sync can succeed.
4. Configure the OAuth client credentials and webhook signing secret
   privately in the deployment environment. Do not commit credentials:

   ```dotenv
   SALLA_CLIENT_ID=
   SALLA_CLIENT_SECRET=
   SALLA_OAUTH_SCOPES=offline_access products.read customers.read orders.read carts.read shipping.read
   SALLA_WEBHOOK_SECRET=
   APP_URL=https://<test-host>
   ```

5. Configure the partner app's webhook URL as
   `https://<test-host>/api/integrations/salla/webhook`. The handler
   currently expects `x-salla-signature` to be a hex HMAC-SHA256 of the
   exact raw request body, keyed with `SALLA_WEBHOOK_SECRET`. Verify this
   signature format, header names, required response behavior, and
   supported event names against the current Salla documentation before
   enabling webhooks.
6. Apply migrations 043-046 through the repository's normal
   forward-only migration process on a disposable test database first.
   The integration page is **Integrations → Salla**; only workspace
   owners and admins can connect or synchronize.

## Current behavior

- OAuth state is random, stored as a hash, expires after ten minutes,
  and is consumed once. The returned merchant ID is uniquely mapped to
  one WATSS account.
- Access and refresh tokens are encrypted with the existing
  `ENCRYPTION_KEY`. Refresh is serialized per connection and persists
  the rotated token pair.
- Webhook events are deduplicated and retryable. Installation events
  can update tenant-scoped synced records; uninstall revokes tokens and
  deletes synchronized payload records.
- Manual synchronization paginates through products, customers, orders,
  shipments and abandoned carts, stores each source object as tenant-scoped JSON,
  and records run history. The abandoned-cart endpoint is
  `GET /admin/v2/carts/abandoned` and requires `carts.read` per the
  [official Salla API documentation](https://docs.salla.dev/abandoned-carts).
  The `abandoned.cart` webhook event updates the synchronized cart
  record. [Shipments](https://docs.salla.dev/shipments/list) require
  `shipping.read`; `shipment.*` events update shipment records. Full
  synchronization does not mark missing records as deleted because a
  changing paginated collection is not a consistent snapshot; explicit
  deletion events remain necessary. This is not a normalized catalog
  or a complete incremental synchronization engine.

## Required verification before production

- Confirm actual granted scopes from the partner app and test that each
  API operation is authorized. The UI only displays scopes returned in
  the OAuth token response; if Salla does not return scope values, that
  list remains empty rather than claiming configured scopes are granted.
- Send synthetic signed webhook deliveries from a disposable store and
  confirm signature validation, event payload variants, duplicate
  handling, retry behavior, installation and uninstall semantics.
- Verify refresh-token rotation and revoked authorization without
  production credentials.
- Review retention obligations for webhook and sync-run metadata.
  Uninstall currently removes synchronized record payloads and tokens,
  but keeps connection identity and event/run history.
- Do not enable abandoned-cart recovery, order messaging, coupons,
  Salla subscription billing, or marketplace claims based on this
  foundation. Those features and their consent, billing, and data
  deletion requirements are not implemented.

