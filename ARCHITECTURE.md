# DeployShield AI — Architecture Documentation

## 1. High-Level Architecture
DeployShield AI is a full-stack cloud-native software release protection platform featuring a decoupled React frontend and an Express Node.js backend. It integrates with Firebase Authentication for cryptographically verified JWT identity tokens and Cloud Firestore for multi-tenant workspace persistence.

```mermaid
graph TD
    Client[React Frontend / Browser] -->|HTTPS / Bearer Token| Gateway[Express API Gateway /server.ts]
    Gateway --> Auth[Firebase Auth JWT Verification]
    Gateway --> Engine[Release Protection Engine]
    Engine --> ShieldMart[ShieldMart Sandbox App]
    Engine --> Firestore[(Cloud Firestore)]
    Engine --> Gemini[Google Gemini API]
    Engine --> AWS[AWS ECS / ALB / CloudWatch]
```

---

## 2. Low-Level Component Architecture

### Frontend Architecture (`src/`)
- **`App.tsx`**: Central application container managing authentication state, workspace context, and active navigation views.
- **`context/AuthWorkspaceContext.tsx`**: React Context providing real-time Firebase Auth state and active multi-tenant workspace records.
- **`lib/api.ts`**: Centralized API client automatically attaching `Authorization: Bearer <idToken>` and workspace headers to all requests.
- **`pages/`**: Modular domain views including Overview, Projects, Releases, Pipeline Builder, API Testing Studio, Dependency Health Map, Smart Release Comparison, Time Machine, Terminal, and Public Legal pages.

### Backend Architecture (`server/`)
- **`server.ts`**: Express application entry point mounting rate limiters, CORS middleware, security headers, unauthenticated health probes, and protected `/api/*` routers.
- **`server/engine.ts`**: Core `ReleaseProtectionEngine` state machine managing canary traffic splits, failure thresholds, automatic rollbacks, and recovery verification.
- **`server/firebaseAuth.ts`**: Cryptographic RS256 JWT verification using Google public X.509 certs with session revocation tracking.
- **`server/storage.ts`**: Pluggable persistence abstraction supporting in-memory storage and optional Amazon DynamoDB synchronization.
- **`server/diagnosis.ts`**: Gemini AI integration with deterministic rule-based fallback and prompt sanitization.

---

## 3. Release State Machine & Canary Lifecycle

```mermaid
stateDiagram-v2
    [*] --> stable_only
    stable_only --> canary_active: Deploy Candidate V2 (10% Canary)
    canary_active --> canary_active: Progressive Stage Promotion (25% -> 50% -> 100%)
    canary_active --> verifying_recovery: 3x Consecutive Business Failures (Auto Rollback)
    canary_active --> incident_escalated: Both Stable & Candidate Fail
    verifying_recovery --> recovered: 3x Passing Recovery Checkouts on Stable V1
    verifying_recovery --> incident_escalated: Recovery Probes Fail
    recovered --> stable_only: Reset / New Release Cycle
    incident_escalated --> stable_only: Manual Operator Intervention
```

---

## 4. Automatic Rollback & Recovery Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Operator
    participant Client as Frontend SPA
    participant API as Express API Server
    participant Engine as Release Guardian Engine
    participant V2 as Candidate V2 (Fault Mode)
    participant V1 as Stable V1

    Operator->>Client: Deploy Candidate V2 (Canary 10%)
    Client->>API: POST /api/release/deploy-candidate
    API->>Engine: deployCandidate(faultMode)
    Engine->>V2: Execute Synthetic Checkout
    V2-->>Engine: HTTP 502 / Payment Error
    Engine->>Engine: Increment Consecutive Failure Counter (>= 3)
    Engine->>Engine: Trigger Automatic Rollback (100% V1)
    Engine->>API: Log Incident & Evidence Snapshot
    API-->>Client: Return Updated SystemState (Rollback Complete)
    loop 3x Recovery Probes
        Engine->>V1: Execute Recovery Checkout Probe
        V1-->>Engine: HTTP 201 Created & Verified
    end
    Engine->>Engine: Mark Recovery Verified & Resolve Incident
```

---
*DeployShield AI V1.5 Architecture Documentation*
