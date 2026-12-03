# DeployShield AI — Judges Frequently Asked Questions (FAQ)

## 1. Why is this project needed?
Traditional CI/CD pipelines and load balancer health checks only verify container liveness (`HTTP 200 OK`). They are blind to business-level transaction regressions—such as broken payment gateway JSON payloads or pricing bugs that produce $0.00 orders. DeployShield AI bridges this gap by validating real customer transactions during canary rollouts.

## 2. What is the real innovation?
DeployShield AI introduces **business-aware release protection** combined with **rigorous recovery verification** (requiring 3 consecutive successful stable checkouts after a rollback) for smaller engineering teams on AWS, bridging the gap between infrastructure monitoring and business ledger accuracy.

## 3. How is it different from AWS CodeDeploy?
While AWS CodeDeploy provides basic canary traffic shifting and CloudWatch alarm rollbacks, DeployShield AI executes **synthetic end-to-end business transaction journeys** with custom assertions, multi-step e-commerce workflows, AI-assisted root-cause diagnosis, and a developer-friendly management console.

## 4. Why is HTTP 200 alone insufficient?
An application can return HTTP 200 OK while its payment gateway client fails with HTTP 502 or while business order calculations result in zero-dollar totals due to a serialization regression. Liveness pings test web server uptime, not business correctness.

## 5. How does the automated rollback engine work?
The Release Guardian monitors progressive canary stages (10% → 25% → 50% → 100%). When consecutive business transaction failures exceed the configured threshold, the engine immediately reverts traffic to Stable V1, records an incident evidence snapshot, and initiates recovery verification probes.

## 6. Can the system work without AI?
Yes. Google Gemini AI is used solely for optional advisory postmortem diagnosis. If Gemini is unconfigured or unavailable, DeployShield AI falls back instantly to a comprehensive, deterministic rule-based diagnosis.

## 7. What happens if both stable and candidate applications fail?
The system detects a dual-version failure, halts automated rollbacks to prevent oscillation, triggers an incident escalation (`SEV-1`), and alerts operators that an upstream shared dependency (such as a database or payment gateway outage) requires intervention.

---
*DeployShield AI V1.5 Judges FAQ*
