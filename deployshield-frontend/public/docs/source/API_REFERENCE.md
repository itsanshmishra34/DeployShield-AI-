# API reference

## Calling conventions

JSON requests use `Content-Type: application/json`. For workspace endpoints send a Firebase ID token as `Authorization: Bearer <id-token>`, `X-Workspace-Id` and, for a project engine, `X-Project-Id`. The session endpoint accepts identity alone. Obtain tokens through an actual signed-in client. Roles are checked server-side. Workspace creation, invitations and project metadata use the Firebase SDK and Firestore rules directly.

The table lists route-relative parameters inline. GET inputs are query parameters; POST inputs are JSON fields unless a header is identified. Named types reference the shared TypeScript definitions in `src/types.ts`. Response examples are abbreviated illustrative shapes, and ellipses indicate omitted fields. `SystemState` is the root state object, for example `{"phase":"stable_only","traffic":{"stablePercent":100,"candidatePercent":0}}` (excerpt).

| Method and path | Purpose | Access | Inputs | Response excerpt | Additional errors |
| --- | --- | --- | --- | --- | --- |
| `GET /api/health`<br>Alias `/healthz`<br>Alias `/health` | Minimal process liveness | Public | None beyond path/headers | `{"ok":true,"service":"deployshield-ai"}` | See common errors |
| `GET /api/v1/health` | Execute public stable health handler | Verified workspace member | None beyond path/headers | `{"version":"v1","status":"ok"}` | See common errors |
| `GET /api/v2/health` | Execute public candidate health handler | Verified workspace member | None beyond path/headers | `{"version":"v2","status":"ok"}` | See common errors |
| `GET /api/metrics/prometheus`<br>Alias `/metrics` | Read text exposition | Verified workspace member | None beyond path/headers | `deployshield_active_workspace_engines 1` | See common errors |
| `GET /api/github/oauth/callback` | Finish a pending GitHub authorization | OAuth state and code | `code`, `state` | `HTML popup completion page` | 400 |
| `POST /api/github/webhook` | Accept a signed repository event | GitHub HMAC header | `event JSON`, `X-Hub-Signature-256`, `X-GitHub-Event`, `X-GitHub-Delivery`, `workspaceId (query)` | `{"ok":true,"webhook":{…}}` | 401, 409 |
| `GET /api/auth/session` | Inspect the verified identity and contextual role | Verified identity | None beyond path/headers | `{"authenticated":true,"identity":{…}}` | See common errors |
| `GET /api/security/command-center` | Read access and incident security overview | owner, admin, security_auditor | None beyond path/headers | `{"activeSessions":[…]}` | See common errors |
| `POST /api/security/sessions/:sessionId/revoke` | Revoke a workspace session | owner, admin | `reason` | `{"ok":true,"sessionId":"…"}` | 404 |
| `POST /api/security/sessions/revoke-all` | Revoke sessions of self or an authorized member | Self or workspace admin/owner | `targetUid`, `reason` | `{"ok":true,"revokedCount":1}` | 403 |
| `GET /api/security/audit-export` | Download the server audit ledger | owner, admin, security_auditor | `format` | `{"recordCount":0,"records":[]} or CSV` | See common errors |
| `GET /api/release/gate` | Evaluate deployment security checks | Member | `environment` | `{"allowed":true,"checks":[…]}` | See common errors |
| `POST /api/release/approvals/request` | Request approval for a candidate | owner, admin, developer | `environment`, `projectId`, `projectName`, `candidateVersion` | `{"approval":{…},"state":{…}}` | See common errors |
| `POST /api/release/approvals/:id/review` | Record an approval decision | owner, admin | `decision`, `comments`, `allowAdminSelfApprovalInSingleOwnerWorkspace` | `{"approval":{…},"state":{…}}` | 400, 409 |
| `POST /api/release/approvals/policy` | Update approval requirements | owner, admin | `Partial<ApprovalPolicyConfig>` | `SystemState` | See common errors |
| `POST /api/release/kill-switch` | Freeze new releases or release the freeze | owner, admin; recent sign-in | `active`, `reason` | `SystemState` | See common errors |
| `POST /api/release/circuit-breaker/reset` | Reset the circuit breaker | owner, admin, developer | None beyond path/headers | `SystemState` | See common errors |
| `POST /api/slo/config` | Change SLO targets and measurement window | owner, admin, developer | `Partial<SloConfig>` | `SystemState` | See common errors |
| `POST /api/resilience/run` | Run a controlled failure scenario | owner, admin, developer | `scenario`, `environment` | `{"experiment":{…},"state":{…}}` | 400, 403 |
| `POST /api/incidents/:id/escalation` | Update incident investigation | owner, admin, developer | `severity`, `assigneeEmail`, `acknowledge`, `investigationStatus`, `postIncidentReviewNotes` | `{"incident":{…},"state":{…}}` | 404 |
| `GET /api/dr/export-config` | Export release configuration snapshot | owner, admin, security_auditor | None beyond path/headers | `{"policy":{…}}` | See common errors |
| `POST /api/dr/restore-config` | Restore selected configuration fields | owner, admin | `snapshot fields from export-config` | `SystemState` | See common errors |
| `POST /api/dr/simulate-restart` | Simulate interrupted release state | owner, admin | None beyond path/headers | `SystemState` | See common errors |
| `POST /api/dr/reconcile` | Select a reconciliation action | owner, admin | `action` | `SystemState` | See common errors |
| `GET /api/state` | Read the selected engine | Member | None beyond path/headers | `SystemState` | See common errors |
| `GET /api/integrations/status` | Read evidence and configuration status | Member | None beyond path/headers | `{"items":[…],"counts":{…}}` | See common errors |
| `POST /api/integrations/gemini/probe` | Check configured Gemini connectivity | owner, admin, developer | None beyond path/headers | `{"ok":false,"model":"…","message":"…"}` | See common errors |
| `GET /api/orders/verify/:orderId` | Verify a recorded order | Member | None beyond path/headers | `{"found":true,"verified":true}` | 404 |
| `GET /api/incidents/:id/report.md`<br>Alias `/api/incidents/:id/report.json` | Download the incident report | Member | None beyond path/headers | `Markdown text or incident JSON (second path)` | 404 |
| `GET /api/github/status` | Inspect repository connection | Member | None beyond path/headers | `{"connected":false}` | See common errors |
| `GET /api/github/oauth/url` | Start OAuth from the repository explorer | Member | `redirectUri` | `{"url":"…","state":"…"}` | 400 |
| `POST /api/github/connect-token` | Connect a workspace token | owner, admin, developer | `token`, `webhookSecret` | `GitHubConnectionStatus` | 400 |
| `POST /api/github/webhook-secret` | Configure workspace webhook verification | owner, admin | `webhookSecret` | `GitHubConnectionStatus` | 400 |
| `POST /api/github/disconnect` | Remove workspace repository connection | owner, admin, developer | None beyond path/headers | `GitHubConnectionStatus` | See common errors |
| `GET /api/github/repos` | List accessible repositories | Member | `q`, `query` | `{"repos":[…]}` | 400 |
| `GET /api/github/repos/:owner/:repo/details` | Read selected repository metadata | Member | `branch` | `{"repository":{…},"status":{…}}` | 400 |
| `GET /api/transactions/journeys` | List journeys and built-in templates | Member | None beyond path/headers | `{"journeys":[…],"templates":[…]}` | See common errors |
| `POST /api/transactions/validate-url` | Validate an authorized target setting | owner, admin, developer | `url` | `{"valid":false,"reason":"…"}` | See common errors |
| `POST /api/transactions/journeys` | Store a journey configuration | owner, admin, developer | `name`, `steps`, `id?`, `description?`, `templateId?`, `targetMode?`, `stableBaseUrl?`, `candidateBaseUrl?`, `isolatedTestEnvironmentConfirmed?` | `{"journey":{…},"state":{…}}` | 400 |
| `DELETE /api/transactions/journeys/:id` | Delete a configured journey | owner, admin, developer | None beyond path/headers | `SystemState` | See common errors |
| `POST /api/transactions/journeys/:id/execute` | Execute selected journey | owner, admin, developer | `targetVersion` | `{"result":{…},"state":{…}}` | 400 |
| `GET /api/aws/environment` | Inspect AWS configuration and available probes | Member | None beyond path/headers | `{"deploymentControl":{…}}` | See common errors |
| `POST /api/aws/targets` | Store selected deployment target references | owner, admin | `ecsClusterArn`, `clusterArn`, `ecsServiceName`, `serviceArn`, `albListenerArn`, `stableTargetGroupArn`, `candidateTargetGroupArn` | `AwsDeploymentControlState` | See common errors |
| `POST /api/aws/approve` | Set local adapter approval | owner, admin | `approved`, `clusterArn`, `serviceArn`, `stableTargetGroupArn`, `candidateTargetGroupArn` | `{"deploymentControl":{…}}` | See common errors |
| `POST /api/aws/shift-traffic` | Stage local weights or reset the reference router | owner, admin | `candidateWeight`, `candidatePercent`, `actionType` | `{"control":{…},"adapter":{…},"state":{…}}` | 400 |
| `GET /api/logs` | Filter workspace-tagged structured records | Member | `level`, `search`, `correlationId`, `sinceIso`, `since`, `limit` | `{"logs":[]}` | See common errors |
| `POST /api/release/deploy-candidate` | Start a candidate canary | owner, admin, developer | `faultMode`, `environment`, `approvalId`, `enforceApprovalGate` | `SystemState` | 400, 409 |
| `POST /api/release/promote-stage` | Advance an eligible stage | owner, admin, developer | None beyond path/headers | `{"promotedToPercent":25,"state":{…}}` | 400, 409 |
| `POST /api/release/synthetic-tick` | Run an available canary probe | owner, admin, developer | None beyond path/headers | `{"executed":true,"result":{…},"state":{…}}` | See common errors |
| `POST /api/release/traffic` | Change candidate allocation | owner, admin, developer | `candidatePercent` | `SystemState` | 400, 409 |
| `POST /api/release/fault-mode` | Set candidate behavior | owner, admin, developer | `faultMode` | `SystemState` | 400 |
| `POST /api/release/policy` | Update release policy | owner, admin, developer | `initialCanaryPercent`, `consecutiveFailureThreshold`, `recoveryChecksRequired`, `autoRollbackEnabled`, `requireStableControlPass`, `autoVerifyRecovery`, `syntheticMonitoringEnabled`, `syntheticIntervalMs`, `autoPromoteEnabled`, `minSamplesPerStage`, `maxErrorRatePercent`, `maxP95LatencyMs`, `requestTimeoutMs`, `escalateOnDualFailure`, `simulateStableDegradation` | `SystemState` | See common errors |
| `POST /api/release/rollback` | Restore stable traffic | owner, admin, developer | `reason`, `idempotencyKey`, `simulateConcurrentLock` | `SystemState` | 400, 409 |
| `POST /api/release/verify-recovery` | Perform recovery checks | owner, admin, developer | None beyond path/headers | `{"recoveryCompleted":true,"executed":[…],"state":{…}}` | See common errors |
| `POST /api/release/reset` | Reset the selected engine | owner, admin, developer | None beyond path/headers | `SystemState` | See common errors |
| `POST /api/test/health` | Run a workspace-scoped health probe | owner, admin, developer | `version`, `source` | `{"metric":{…},"state":{…}}` | 400 |
| `POST /api/test/compare` | Run V1/V2 comparison | owner, admin, developer | `productId` | `{"v1Health":{…},"v2Health":{…}}` | 400 |
| `POST /api/test/batch` | Generate bounded test traffic | owner, admin, developer | `count` | `{"executed":[…],"state":{…}}` | 400 |
| `POST /api/test/guided-drill` | Run the deterministic release drill | owner, admin, developer | None beyond path/headers | `{"steps":[…],"incidentId":"…","state":{…}}` | See common errors |
| `POST /api/checkout` | Execute and verify a checkout | owner, admin, developer | `items`, `targetVersion`, `source`, `idempotencyKey`, `customerName`, `customerEmail`, `Idempotency-Key (optional header)` | `{"request":{…},"order":{…},"state":{…}}` | 400, 409 |
| `POST /api/incidents/:id/diagnose` | Generate incident diagnosis | owner, admin, developer | None beyond path/headers | `{"diagnosis":{…},"incident":{…},"state":{…}}` | 404 |
| `DELETE /api/workspaces/:workspaceId/projects/:projectId/engine` | Clear one project engine | owner, admin | None beyond path/headers | `{"ok":true,"removed":true}` | 403 |
| `DELETE /api/workspaces/:workspaceId/engines` | Clear registered workspace engines | owner | None beyond path/headers | `{"ok":true,"removedCount":1}` | 403 |

## Checkout example

In a signed-in staging workspace, send this body to `POST /api/checkout`.

```json
{"items":[{"productId":"prod-kettle-01","quantity":1}],"targetVersion":"v1","source":"transaction_lab"}
```

The API wrapper returns HTTP 200 for an executed experiment. Inspect `request.success`, `request.httpStatus`, `order.verified` when an order exists, and `autoRollbackTriggered`. A candidate settlement failure can have a nested HTTP 502 while the enclosing experiment request succeeded.

## Common errors

A missing or invalid token yields 401. Unverified email, missing membership or insufficient role can yield 403. Missing workspace context or invalid inputs can yield 400. Temporary membership-service failure yields 503. Known protected paths are rate-limited and can return 429. Unmatched API routes return JSON 404 after applicable authentication. A checkout replay with a conflicting payload returns 409. Configure GitHub and AWS individually before expecting provider data.

## RC additions

GET /ready and /readyz return 503 for missing Firebase project configuration or an unavailable configured DynamoDB adapter. This readiness check does not authenticate a live user. POST /api/experiments/compare requires owner, admin or developer membership and returns methodology and two arms with timestamped request outcomes, counts and incident times. The default healthy promotion gate requires 50 routed candidate checkouts per stage with zero observed failures, a passing p95 gate and a 120-second deadline.
