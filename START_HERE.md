# START HERE — DeployShield AI Evaluation Guide for Judges

> **"HEALTHY SERVERS. BROKEN BUSINESS?"**
> Know that your business works. Not just your servers.

Welcome, competition judges, technical evaluators, and AWS mentors! This guide provides the fastest path to evaluating **DeployShield AI V1.5**, an intelligent cloud-native software release protection platform designed to detect broken customer transactions, prevent unsafe software releases, automatically roll back faulty versions, and verify business recovery.

---

## 1. Project Summary in Three Words
**Detect. Rollback. Recover.**

## 2. One-Line Project Description
DeployShield AI is a business-aware release protection platform that monitors real-time customer transaction invariants (such as e-commerce checkout success, pricing accuracy, and database order persistence) during canary deployments, automatically reverting unsafe versions when business metrics regress even when infrastructure health probes report HTTP 200 OK.

## 3. Thirty-Second Elevator Pitch
Traditional CI/CD pipelines and load balancer health checks only verify that web server containers are running (`HTTP 200 OK`). They are completely blind to application-layer business failures—such as a broken payment gateway payload serialization bug or a pricing logic regression that creates $0.00 orders. DeployShield AI bridges this critical gap by executing synthetic business transaction journeys across canary deployments (10% → 25% → 50% → 100%), automatically rolling back faulty releases upon consecutive transaction failures, and rigorously verifying 3 consecutive successful recovery checkouts before declaring stabilization.

---

## 4. Three-Minute Evaluation Workflow

1. **Sign In**: Navigate to the live application preview, click **Sign In**, and authenticate securely using Firebase Google Sign-In or email/password.
2. **Explore the Workspace**: Upon signing in, you are placed in your isolated multi-tenant workspace with full role-based access control (RBAC).
3. **Run the Live Demo (Competition Presentation Mode)**:
   - Go to the **ShieldMart & Presentation Mode** page.
   - Click **Simulate V1 Stable Transaction**: Observe a successful $49.00 kettle checkout processed by V1.
   - Introduce Candidate V2 with a simulated fault mode (`Payment Gateway HTTP 502 Error` or `Pricing Order Mismatch`).
   - Start the canary release (10% traffic).
   - Observe infrastructure health remaining HTTP 200 OK while customer checkouts fail.
   - Watch the **Autonomous Release Guardian** detect the business regression and automatically trigger a rollback to Stable V1.
   - Observe 3 successful recovery verification checkouts restoring 100% stable traffic.
   - Inspect the AI Incident Diagnosis (with rule-based fallback) and downloadable postmortem report.
4. **Explore Advanced V1.5 Capabilities**:
   - **Visual CI/CD Pipeline Builder**: Configure stage ordering, dependency connections, and generate GitHub Actions workflow YAML.
   - **API Testing Studio**: Test endpoints with custom headers, JSON bodies, assertions, and latency budgets.
   - **Dependency Health Map**: Visualize architecture nodes (Application Server, Auth, Database, Payment API, Storage) and associated health states.
   - **Deployment Time Machine**: Inspect registered version history, commit SHAs, container images, and restore stable versions with confirmation.
   - **Live Deployment Terminal**: Stream sanitized, redacted operational logs with search and severity filtering.
   - **Security Command Center**: Review active sessions, RBAC permission matrix, and export audit compliance evidence in JSON/CSV.

---

## 5. Documentation Navigation Index

- [README.md](./README.md) — Comprehensive repository overview.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System, component, and state machine architecture.
- [DEMO_GUIDE.md](./DEMO_GUIDE.md) — Step-by-step judge demonstration guide.
- [PROPOSED_SOLUTION.md](./PROPOSED_SOLUTION.md) — Detailed technical workflow and release protection engine.
- [AWS_INTEGRATION.md](./AWS_INTEGRATION.md) — AWS ECS, Fargate, ECR, ALB, and CloudWatch integration details.
- [API_REFERENCE.md](./API_REFERENCE.md) — Complete REST API endpoint specification.
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) — Cloud Firestore collections, subcollections, and security rules.
- [SECURITY.md](./SECURITY.md) — Authentication, RBAC, session revocation, and Firestore rules.
- [JUDGES_FAQ.md](./JUDGES_FAQ.md) — 35+ technical questions and answers for evaluators.
- [KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md) — Transparent assessment of prototype boundaries.

---
*DeployShield AI V1.5 · AWS Re:Invent Fest 2026 Competition Prototype*
