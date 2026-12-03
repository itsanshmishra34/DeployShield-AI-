# Judges’ questions and answers

## 1. Why protect a business transaction?

The application can answer a probe while a customer cannot complete a purchase. Checking the final order observes the outcome that matters to this example.

## 2. What is the original contribution?

One inspectable loop connects a verified purchase, a control on the previous version, a traffic decision, fresh recovery checks and its incident report.

## 3. How does it differ from CodeDeploy?

CodeDeploy can move real traffic between replacement task sets. DeployShield’s reference flow uses an in-process router and supplies its own e-commerce assertions.

## 4. Why is HTTP 200 insufficient?

The health route exercises a different path from settlement. Even a successful response to an API call can contain a failing business metric.

## 5. What is a synthetic transaction?

A controlled request that follows a defined journey using test data, with assertions on the resulting business state.

## 6. What is a canary deployment?

It exposes a candidate to a limited share of traffic while evidence is collected before expanding or reversing exposure.

## 7. Why start at 10%?

It is the default policy for demonstration. The right initial exposure for a production service depends on volume, consequence and detection time.

## 8. Does ten requests guarantee one candidate purchase?

No. The router samples weights randomly. A version-pinned probe is used when the evaluator needs repeatable candidate coverage.

## 9. What exactly triggers default rollback?

Two consecutive failing candidate checkouts followed by a passing stable control under the default automatic policy.

## 10. What if a candidate succeeds between failures?

The candidate failure streak resets. The engine then needs a new consecutive streak.

## 11. What if stable and candidate both fail?

With shared-failure escalation enabled the engine records an escalated incident. It lacks evidence that restoring V1 would recover the purchase.

## 12. What if rollback fails to restore checkout?

The recovery ledger stays incomplete or escalates. Routing weights alone cannot certify a working purchase.

## 13. How is recovery verified?

The default policy requires three successive passing purchases routed to V1 after rollback.

## 14. Can a healthy candidate progress?

Successful candidate samples, error-rate and latency gates control progression through 10, 25, 50 and 100 percent.

## 15. Which faults can a judge reproduce?

Use payment_error for a failed settlement or order_mismatch for an incorrect order total. healthy supplies the comparison.

## 16. Why is AI used?

To turn captured request, control and recovery evidence into a readable incident explanation and suggested investigation.

## 17. Can the system run without AI?

Yes. Release decisions still run and a labelled rule-based fallback can explain the incident.

## 18. Can the model independently deploy or roll back?

No. Deterministic engine code owns those actions.

## 19. What AWS services were verified live?

None in this evaluation. Infrastructure templates and SDK paths exist; no account deployment receipt was supplied.

## 20. Is the application static?

The evaluation centre is static content. The protected application executes server-side purchases, checks, routing changes and incident queries.

## 21. Why include independent components?

The UI, API and infrastructure can have separate delivery cycles. Frontend and backend have separate entry points and lockfiles.

## 22. How does Firebase integrate with AWS?

A container can use the Firebase project’s public settings, validate Firebase ID tokens and look up workspace permissions while running on Fargate.

## 23. How is workspace data isolated?

Firestore member records authorize workspace requests, rules restrict document reads/writes, and the process selects an engine by workspace plus project.

## 24. How is this different from Grafana?

Grafana provides visualization and monitoring workflows. This implementation supplies the checkout contract, traffic policy and evidence-producing engine.

## 25. How are false rollbacks reduced?

A consecutive threshold and stable control reduce sensitivity to isolated failures. Intermittent dependencies and unrepresentative test data still require calibration.

## 26. Can one workspace protect several applications?

It can store multiple project configurations with separate engine keys. The built-in ShieldMart functions are the fully controlled reference target.

## 27. Can a failed purchase be retried safely?

An idempotency key permits replay of a matching checkout. A different payload using the same key yields a conflict. Residency and expiry limit that guarantee.

## 28. What does the Markdown report contain?

Incident metadata, failing request evidence, stable control, recovery ledger and the diagnosis when available.

## 29. Where is the data stored?

Firestore holds workspace metadata. The in-memory engine holds active releases and orders. Optional DynamoDB persists selected evidence.

## 30. What happens after restart?

Process-local state and timers disappear. Configuration export/reconciliation and optional evidence persistence address only parts of recovery.

## 31. Who can mutate a release?

A verified workspace owner, admin or developer. Higher-risk operations can also require a narrower role, recent authentication or approval.

## 32. How does a judge reproduce the result without hosted credentials?

Run npm ci and npm test. The default suite runs core and HTTP checks with test-only identity fixtures. The public evidence page reports separate browser coverage.

## 33. What is the business model?

No pricing or customer contracts have been validated. A future pilot could evaluate per-protected-application pricing against engineering time and verified incident outcomes.

## 34. Is it production-ready?

It is a competition prototype. A production decision requires independently validated traffic control, distributed state, security review and operational evidence.

## 35. How might it scale?

Make decisions durable per release and assign a single worker or lease per tenant/project before adding more API replicas.

## 36. Which claims remain unverified?

Live cloud deployment, hosted OAuth, paid Gemini calls, production-scale performance and commercial impact remain outside the local evidence.

## 37. What is the next milestone?

Run one authorized external test application on two real targets, capture the load-balancer change and demonstrate business recovery from outside the control plane.
