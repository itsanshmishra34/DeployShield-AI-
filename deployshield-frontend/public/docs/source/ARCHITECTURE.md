# Architecture and release lifecycle

## Implemented runtime

The primary entry point is `server.ts`. Express serves the API. Vite builds the separately hosted frontend. React’s workspace context listens to Firebase Auth and Firestore. The request carries a verified ID token and workspace/project identifiers. The server resolves the workspace role from its Firestore member document before access to that workspace’s engine.


```mermaid
flowchart TD
  U["Browser console"] --> A["Firebase Authentication"]
  U --> D["Cloud Firestore"]
  U --> H["Express API"]
  H --> D
  H --> R["Workspace and project registry"]
  R --> E["Release protection engine"]
  E --> V1["Stable V1 checkout"]
  E --> V2["Candidate V2 checkout"]
  H --> G["Optional Gemini diagnosis"]
```


## Components and persistence

| Component | Source | Responsibility |
| --- | --- | --- |
| Public and protected UI | `src/App.tsx`, `src/context/AuthWorkspaceContext.tsx` | Route visitors, verify account state, onboard and select a workspace. |
| API and identity | `server.ts`, `server/firebaseAuth.ts` | Validate requests, roles and scoped engine access. |
| Engine and executable versions | `server/engine.ts`, `server/versions.ts` | Select a version, validate orders, record requests, apply release/recovery policies. |
| Journey runner | `server/transactionBuilder.ts` | Execute configured assertions in the selected test environment. |
| Diagnosis and reporting | `server/diagnosis.ts` | Collect incident evidence, produce a labelled diagnosis and format a Markdown report. |
| Supporting state | `server/workspaceRegistry.ts`, `server/storage.ts` | In-process workspace/project engines, optional DynamoDB evidence adapter. |
| Monitoring | `server/logger.ts`, `deploy/monitoring/` | Structured logs, metrics and optional monitoring configuration. |

Firestore stores profile and workspace metadata. Release engines hold the live traffic decision in memory. DynamoDB is optional and has limited restoration coverage. A distinct workspace/project key selects an engine in the process. The registry evicts an inactive engine at the 200-engine limit and refuses a new slot if all are active. See [Database schema](DATABASE_SCHEMA.md).


```mermaid
flowchart TD
  HTTP["Express route"] --> ID["Verify identity and membership"]
  ID --> REG["Select workspace and project"]
  REG --> ENG["Run checkout or control"]
  ENG --> ORD["Verify line items and total"]
  ORD --> MET["Update request and incident evidence"]
  MET --> UI["Return results to the console"]
```


## Release state machine


```mermaid
stateDiagram-v2
  [*] --> stable_only
  stable_only --> canary_active : Deploy candidate
  canary_active --> canary_active : Promote an eligible stage
  canary_active --> verifying_recovery : Restore stable traffic
  canary_active --> incident_escalated : Shared failure
  verifying_recovery --> recovered : Recovery threshold met
  verifying_recovery --> incident_escalated : Escalate persistent failure
  recovered --> stable_only : Reset session
```


## Request sequence

A pinned probe goes through the same checkout implementation as the storefront. The API can return HTTP 200 with a failed checkout metric inside the response.


```mermaid
sequenceDiagram
  participant UI as Console
  participant E as Engine
  participant C as Candidate V2
  participant S as Stable V1
  UI->>E: Submit candidate checkout
  E->>C: Execute purchase
  C-->>E: Return settlement failure
  opt Threshold reached
    E->>S: Execute stable control
    S-->>E: Verified order
    E->>E: Restore stable routing
    loop Required recovery checks
      E->>S: Route and verify new purchase
      S-->>E: Record outcome
    end
  end
  E-->>UI: Return evidence and current state
```


## Canary routing


```mermaid
flowchart TD
  Input["Checkout request"] --> M{"Version selection"}
  M -->|Pinned| Probe["Specified version"]
  M -->|Automatic| W{"Current traffic weights"}
  W -->|Stable allocation| S["V1"]
  W -->|Canary allocation| C["V2"]
```


## Rollback and recovery


```mermaid
flowchart TD
  Fail["Candidate failure threshold"] --> Ctrl{"Stable control"}
  Ctrl -->|Pass| Shift["Set weights to 100 and 0"]
  Ctrl -->|Fail| Esc["Escalate incident"]
  Shift --> Record["Record rollback and start verification"]
```



```mermaid
flowchart TD
  Start["Recovery probe"] --> Valid{"Verified V1 order?"}
  Valid -->|No| Open["Keep recovery open or escalate"]
  Valid -->|Yes| Count{"Required count reached?"}
  Count -->|No| Start
  Count -->|Yes| Done["Mark incident recovered"]
```


## AWS hosting design

The Terraform stack contains a VPC, public ALB, private Fargate tasks, ECR, IAM roles, CloudWatch logging and optional DynamoDB. The ALB in this design targets the DeployShield service. The business canary runs inside the process. Replacing a real merchant’s deployment requires a separate, validated traffic-control adapter. [AWS integration](AWS_INTEGRATION.md)
