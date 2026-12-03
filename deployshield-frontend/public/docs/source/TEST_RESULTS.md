# Actual regression report · 3 December 2026

Linux x86-64, Node 24.22.3, npm 11.19.1, Java 21, Firebase Auth and Firestore emulators, headless Chromium. All accounts were generated per run in demo-deployshield. No credentials or emulator email action links are included. This report supersedes the historical combined-project test claims.

The source archive first passed its existing 19-test baseline. The revised backend test suite was executed after repairs. The exported verification report records the final count. The backend npm test suite includes isolated engine tests, static rule checks and HTTP fixtures. The separately executed browser harness uses the Firebase Web SDK, Admin token verifier, real Firestore rules, two origins and two separate browser contexts. The emulator supplies local identity and action links.

## Reproduce

Run npm ci, npm run lint and npm run build in each application. Run npm test in the backend. For the multi-repository browser regression follow qa/README.md in infrastructure. The standalone public smoke script in qa/ checks a production frontend preview. Use the commands in [Installation](INSTALLATION.md) and [Deployment](DEPLOYMENT.md) for host-specific gates.

| ID | Check | Status | Actual evidence or limitation |
| --- | --- | --- | --- |
| 01 | Clean npm installs | PASS | npm ci in each independent application root. |
| 02 | Type checking | PASS | npm run lint in both roots. The configured lint command is TypeScript checking. |
| 03 | Frontend production build | PASS | npm run build emitted dist assets. |
| 04 | Backend compilation/start | PASS | npm run build emitted dist/server.js; compiled service returned HTTP 200 for /health. |
| 05 | Module resolution | PASS | Typecheck, Vite build and compiled backend import all completed. |
| 06 | Public landing/docs | PASS | Production browser smoke; local static hosting. |
| 07 | Protected deep links | PASS | Production browser checks each AppPageId; a fresh browser is redirected to sign-in. |
| 08 | Anonymous API access | PASS | HTTP tests deny /api/state and /metrics. Monitoring uses authenticated polling; no SSE route is exposed. |
| 09 | Account registration and login | PARTIAL | Browser and Auth emulator: email/password registration and sign-in. Hosted Google provider not run. |
| 10 | Password reset and verification | PASS (emulator) | UI initiates each flow. Emulator-issued code is redeemed through its action API. |
| 11 | Logout/back/refresh | PASS (emulator) | Playwright checks sign-out, history and refresh. |
| 12 | Two-user tenant isolation | PASS (emulator) | Verified outsider denied API and Firestore read/write. |
| 13 | Spoofed role header | PASS | Invited viewer receives HTTP 403 on deployment with an owner header. |
| 14 | Invitation/member rules | PASS (emulator) | Browser reads recipient-scoped invitation and accepts; role checked again at the API. |
| 15 | Workspace/project operations | PARTIAL | Workspace and initial project created via onboarding. Additional project create/update/delete exercised using UI service and actual emulator rules. All destructive workspace paths not exercised. |
| 16 | Stable checkout and order | PASS | Engine tests assert stable health, checkout, correct total, verified order. |
| 17 | Candidate green health and failed checkout | PASS | Full presentation + engine tests. |
| 18 | Wrong amount and missing order | PASS | Candidate invariant tests, including success-status response with absent order. |
| 19 | Weighted traffic | PASS | Router tests + matched experiment count returned candidate assignments. |
| 20 | Automatic rollback | PASS | Two failed candidate checkouts with passing stable control change routing. |
| 21 | Stable recovery | PASS | Three routed passing checkouts and recorded order IDs. |
| 22 | Shared failure | PASS | Engine tests escalate the dual failure. |
| 23 | Failed recovery | PASS | Recovery probe with simulated stable failure cannot close incident as recovered. |
| 24 | Healthy promotion | PASS | Fifty routed candidate transactions per stage; test advances 10→25→50→100. |
| 25 | No evidence | PASS | Fifty pinned synthetic passes cannot promote a candidate. |
| 26 | Idempotency and replay | PASS | Replayed matching checkout, conflicting payload, duplicate webhook delivery. |
| 27 | Concurrent releases/monitor | PASS (single process) | Active release rejects replacement. Backend interval completes missing-order drill without a browser. |
| 28 | Restart behavior | PARTIAL | Restart reconciliation simulation exercised. Durable, multi-process recovery not implemented. |
| 29 | AI fallback | PARTIAL | Absent-key fallback exercised including browser presentation. External timeout/malformed live response not tested. |
| 30 | Integration status | PARTIAL | Local tests check unconfigured and measured states. Hosted providers not contacted. |
| 31 | Webhook signatures | PASS (local) | HMAC, invalid signature, accepted bound delivery and duplicate denial exercised. |
| 32 | Outbound restrictions | PARTIAL | Runtime restricts destinations and sizes. Controlled external TLS target and timeout not exercised end-to-end. |
| 33 | Log redaction | PASS (covered fields) | Suite asserts redaction of sensitive metadata. Secret scan is separate. |
| 34 | Incident report/replay | PARTIAL | Authenticated HTTP tests download matching JSON/Markdown with recovery evidence. Reading a report uses GET. Interactive replay not exhaustively tested. |
| 35 | Protected/unprotected experiment | PASS | 100 routed checkouts per arm; experiment results and browser JSON/CSV downloads verified. |
| 36 | Mobile/keyboard/navigation | PARTIAL | Production public landing and keyboard focus exercised at mobile viewport. Full private accessibility audit pending. |
| 37 | Presentation | PASS (emulator) | Authenticated local UI completes actual backend drill and displays diagnosis and incident link. |
| 38 | Container build/health | BLOCKED | Docker engine unavailable. Compiled host process tested separately. |
| 39 | Terraform validate/plan | BLOCKED | fmt -check and init -backend=false passed. Provider startup refused its local Unix socket. No account plan. |
| 40 | Remote CI and live HTTPS | BLOCKED | No published repositories, configured approved hosts, real tenant credentials or remote CI run. |
