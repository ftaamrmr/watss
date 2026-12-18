# WATSS recovery and admin checks

## Staging setup

Use a dedicated non-production Supabase project and an isolated test inbox. Set the app's public Supabase URL and anon key, canonical URL, and a persistent server-only ENCRYPTION_KEY (64 hex characters). Keep the existing key on an established installation. The platform admin backend also requires the service role key on the server.

Allow the exact staging origin plus /auth/callback?next=/reset-password in Supabase Auth redirect settings. For local development use http://localhost:3000/auth/callback?next=/reset-password with npm run dev. Use HTTPS for deployed builds.

The recovery email should use the Supabase confirmation link ({{ .ConfirmationURL }}). For manual entry, include {{ .Token }} in the recovery template. The code input is only for password recovery. No email template or tenant settings are modified by this commit.

1. Request a reset at /forgot-password. Open the email link in the same browser profile, or enter the recovery code on the request screen.
2. Check the account email on /reset-password, set a new password of at least ten characters, sign out, then verify that the new password works.
3. Repeat with an expired link, an invalid OTP and a mismatched password. Confirm no update is accepted. The app marker expires in 15 minutes or when the session token changes.
4. Verify a regular tenant owner has no platform admin access. With a test operator, verify suspended status and failed updates using disposable subscriptions. Resuming a suspended subscription sets it to active under the existing policy. Review prior plan and billing eligibility before doing so.

## Local verification

Run npm ci, npm run typecheck, npm run lint, npm test and npm run build. Run npm ci --prefix tests/dbtest and npm test --prefix tests/dbtest separately. The SDK integration test simulates HTTP responses. No real email, hosted login, subscription change or external payment is performed.
