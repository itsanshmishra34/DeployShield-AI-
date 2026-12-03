# Competition submission · DeployShield AI

**Ship Without Fear.** Submission theme supplied by the team: Cloud-Native Engineering & DevOps on AWS, AWS Re:Invent Fest 2026.

**Three words:** Business transaction protection. **One sentence:** DeployShield tests a real checkout on a new release, restores stable routing when the candidate breaks it and produces evidence that purchases recover.

## Executive summary

A green health check answers a narrow question. A merchant needs to know whether a customer can actually buy something. This prototype makes the difference visible: a healthy candidate endpoint continues responding while its checkout fails. A deterministic release engine measures the consecutive failures, checks stable independently and verifies purchases after rollback. A reviewer can follow every decision from a request ID to a downloadable incident report.

## What the judges can evaluate

- A working reference shop with executable versions and order-total verification.
- A 10% default canary, progressive promotion, two-failure protection and a three-check recovery ledger.
- A signed-in workspace console with a repeatable live demonstration and an explicitly labelled AI fallback.
- A local test suite plus browser/emulator evidence in [Test results](TEST_RESULTS.md).
- A container and AWS hosting design spanning ECR, ECS/Fargate, ALB, VPC, IAM and CloudWatch. Deployment to a team AWS account remains unverified.

## Why give it technical consideration?

The interesting engineering choice is the stable control. If both versions fail, an automatic rollback alone may achieve nothing. The engine can escalate instead. If stable passes, the judge can still demand proof after routing returns to V1. That visible distinction between a routing action and customer recovery makes the prototype technically assessable in one session.

Potential users include small engineering teams operating critical purchase or subscription flows. Reduced failed transactions and faster recovery are hypotheses for a pilot. The next milestone is to replicate this trace on two separately deployed AWS targets. Start with [the judges’ guide](START_HERE.md), run [the live demonstration](DEMO_GUIDE.md), then inspect [what remains to validate](KNOWN_LIMITATIONS.md).
