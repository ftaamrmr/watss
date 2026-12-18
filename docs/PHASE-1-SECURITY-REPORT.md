# WATSS dependency and build review

Base commit bb346b202bd871402610b306a224a9181180a94a on fix/saas-security-hardening-20261217 matches the supplied Windows archive. Tested in Linux with Node 24.24.0 and npm 11.21.3 using dummy CI values. No production connections, credentials or migration changes.

## Changes

| Component | Before | After |
| --- | --- | --- |
| Next.js | 16.2.6 | 16.5.3 |
| React and React DOM | 19.2.4 | 19.3.1 |
| shadcn | 4.11.0 | 4.24.1 |
| sharp | 0.34.5 | 0.35.6 |
| PostCSS | 8.5.14 | 8.5.35 |
| cross-spawn | 7.0.6 | 7.1.2 |
| proxy-addr | 2.0.7 | removed transitively |
| Vitest | 4.1.9 | 4.1.12 |
| Docker stages and CI | Node 20 | Node 24 |

npm regenerated the lockfile with watss 0.7.0 metadata. No force or new overrides. CI checks production findings at high or critical severity. The shadcn CSS import stays intact.

The trial of eslint-config-next 16.5.3 pulled React Hooks 7.1.1 and identified 26 additional lint errors, mostly synchronous state updates inside effects. Retain the existing 16.2.6 lint preset and explicitly pin the previous Hooks plugin 7.0.1 for this dependency-only change. Track those findings for a separate component review before updating the preset. No rules disabled.

## Windows PowerShell after merge into the SaaS branch

Use a fresh checkout with Node 24. A downloaded ZIP does not receive Git updates.

```powershell
git clone --branch fix/saas-security-hardening-20261217 https://github.com/ftaamrmr/watss.git watss-phase1
Set-Location watss-phase1
node --version
npm.cmd ci
npm.cmd audit --omit=dev
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Configure local test settings privately before running npm.cmd run build and npm.cmd run dev -- --hostname 127.0.0.1. Never commit .env.local.

Rollback by reverting the merged PR on the target branch, then reinstall with npm ci. Keep the older dependency set isolated. No database rollback is involved.

## Verification on 2026-12-18

| Check | Base | Final |
| --- | --- | --- |
| npm audit | 37 (4 critical, 14 high, 19 moderate) | 0 |
| npm audit --omit=dev | 26 (3 critical, 14 high, 9 moderate) | 0 |
| npm ci | passed | passed |
| ESLint | 78 warnings, no errors | 78 warnings, no errors |
| TypeScript | passed | passed |
| Vitest | 643 passed across 68 files | 643 passed across 68 files |
| Next production build | passed | passed |

An intermediate standalone packaging attempt overlapped a reinstall and failed copying client-only. The subsequent build after a completed clean install passed. The standalone server returned HTTP 200 on /login. This verifies a page response only.

Existing tests cover tenant isolation, membership, conversations, messaging, automation, entitlements, subscriptions and AI logic using isolated fixtures. No live authentication, RLS, billing, WhatsApp delivery, Windows or Docker verification. npm reports an unreviewed unrs-resolver install script. Vite warns about future config loading. Plan migration of middleware and Edge runtime after dedicated authorization regression tests. Audit counts reflect known advisories at scan time.

Next, test sign-in, recovery and tenant isolation end to end with two test accounts in staging, then verify Windows and Docker builds before release.
