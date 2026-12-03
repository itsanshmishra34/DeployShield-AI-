# DeployShield AI — API Reference

All protected API endpoints require an authenticated Firebase ID token passed via the `Authorization: Bearer <idToken>` header, along with workspace context headers (`X-Workspace-Id`, `X-Project-Id`, `X-Workspace-Role`).

---

## Unauthenticated Endpoints

### GET /api/health
- **Purpose**: Container liveness probe and system health check.
- **Response Example**:
  ```json
  {
    "ok": true,
    "service": "deployshield-ai",
    "version": "1.5.0",
    "phase": "stable_only",
    "traffic": { "stablePercent": 100, "candidatePercent": 0 },
    "persistenceMode": "in_memory",
    "checkedAt": "2026-12-03T06:00:00.000Z"
  }
  ```

---

## Protected Endpoints

### GET /api/state
- **Purpose**: Retrieve current system state, traffic split, release policy, version stats, and recent incidents.
- **Authentication**: Required (`Bearer <token>`).

### POST /api/release/deploy-candidate
- **Purpose**: Deploy Candidate V2 with optional fault mode and verify deployment gates.
- **Request Body**:
  ```json
  {
    "faultMode": "payment_error",
    "environment": "production",
    "enforceApprovalGate": true
  }
  ```

### POST /api/release/kill-switch
- **Purpose**: Activate or deactivate the emergency kill switch to freeze canary promotions and new releases.
- **Request Body**:
  ```json
  {
    "active": true,
    "reason": "Suspected upstream payment gateway degradation."
  }
  ```

### GET /api/security/command-center
- **Purpose**: Retrieve security command center snapshot, active sessions, RBAC permission matrix, and compliance finding records.

---
*DeployShield AI V1.5 API Reference*
