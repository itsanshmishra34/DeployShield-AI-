# DeployShield AI

[![Status](https://img.shields.io/badge/status-functional%20prototype-success)]() [![AWS](https://img.shields.io/badge/aws-ecs%20%7C%20fargate%20%7C%20alb-orange)]() [![React](https://img.shields.io/badge/react-19-blue)]() [![TypeScript](https://img.shields.io/badge/typescript-5.6-blue)]()

> **"HEALTHY SERVERS. BROKEN BUSINESS?"**
> Know that your business works. Not just your servers.

---

## 📌 Start Here for Judges
👉 **[Read START_HERE.md](./START_HERE.md) for the 3-minute evaluator walkthrough.**

---

## 1. Project Overview & Mission
DeployShield AI is an intelligent, business-aware cloud-native release protection platform designed for AWS-hosted applications. While standard CI/CD pipelines and infrastructure load balancers check container liveness (`HTTP 200 OK`), they cannot detect application-layer business failures—such as a broken payment gateway serialization bug or a pricing regression that produces $0.00 orders. 

DeployShield AI detects these transaction failures during canary rollouts, automatically rolls back unsafe software versions, and rigorously verifies business recovery.

## 2. Competition Domain
- **Event**: AWS Re:Invent Fest 2026
- **Category**: Intelligent Deployment Protection & Cloud-Native DevOps on AWS
- **Target Architecture**: Amazon ECS, AWS Fargate, Amazon ECR, Application Load Balancer (ALB), CloudWatch, and Cloud Firestore.

## 3. Key Innovations
1. **Business-Aware Release Protection**: Validates end-to-end customer transactions (e-commerce checkout, tax calculation, database order persistence) instead of relying solely on infrastructure HTTP pings.
2. **Autonomous Canary & Rollback Engine**: Advances progressive traffic stages (10% → 25% → 50% → 100%) based on transaction success criteria, triggering automatic rollback on consecutive failures.
3. **Verified Recovery**: Requires 3 consecutive successful business checkouts on Stable V1 before declaring recovery.
4. **AI-Assisted Incident Diagnosis**: Uses Google Gemini (with deterministic rule-based fallback) to analyze sanitized telemetry and generate evidence-based postmortems.
5. **Multi-Tenant Workspace & RBAC**: Secure Firebase Auth integration with server-enforced workspace roles (Owner, Admin, Developer, Security Auditor, Viewer).

---

## 4. Core V1.5 Features
- **Visual CI/CD Pipeline Builder**: Drag-and-drop stage configuration, dependency connections, and GitHub Actions workflow YAML generation.
- **API Testing Studio**: Postman-style interface for testing authorized endpoints with headers, JSON bodies, assertions, and latency budgets.
- **Dependency Health Map**: Real-time architecture visualization of Application Servers, Authentication, Databases, Payment APIs, and Storage.
- **Deployment Time Machine**: Version management and rollback interface with container image details and instant stable restoration.
- **Live Deployment Terminal**: Sanitized log streaming with severity filters, copy, and download capabilities.
- **Security Command Center & Audit Export**: Active session revocation, RBAC permission matrix, and compliance evidence export (JSON/CSV).

---

## 5. Architecture & Tech Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, Firebase Client SDK.
- **Backend**: Node.js, Express, REST APIs, TypeScript (`tsx`), Firebase Admin verification, custom release protection engine.
- **Persistence**: Multi-tenant Cloud Firestore with hardened security rules and optional DynamoDB support.
- **Design System**: Premium sage-green editorial design (`#E5E8CE`, `#354D36`, `#151A16`).

---

## 6. Repository Structure
Maintains independent, modular directory exports:
- `deployshield-frontend/` — React SPA, Vite, Tailwind CSS, Firebase client.
- `deployshield-backend/` — Express REST API, Release Guardian engine, storage adapters.
- `deployshield-infrastructure/` — Terraform AWS ECS/Fargate infrastructure templates and Prometheus monitoring configs.

---

## 7. Installation & Local Execution

### Prerequisites
- Node.js 20+ / 22+
- npm

### Quick Start
```bash
# Install dependencies
npm install

# Start local development server (Frontend + Backend proxy)
npm run dev
```

The application will be available at `http://localhost:3000`.

### Testing & Verification
```bash
# Run type-checking / linting
npm run lint

# Build production assets
npm run build
```

---

## 8. Documentation Index
- [START_HERE.md](./START_HERE.md)
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [DEMO_GUIDE.md](./DEMO_GUIDE.md)
- [PROPOSED_SOLUTION.md](./PROPOSED_SOLUTION.md)
- [AWS_INTEGRATION.md](./AWS_INTEGRATION.md)
- [API_REFERENCE.md](./API_REFERENCE.md)
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)
- [SECURITY.md](./SECURITY.md)
- [JUDGES_FAQ.md](./JUDGES_FAQ.md)
- [KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md)
- [COMPETITION_SUBMISSION.md](./COMPETITION_SUBMISSION.md)

---
*DeployShield AI V1.5 · AWS Re:Invent Fest 2026*
