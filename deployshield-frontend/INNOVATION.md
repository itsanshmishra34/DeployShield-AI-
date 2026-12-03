# What the integration contributes

## One decision, with its receipts

DeployShield’s contribution is the ordering of several familiar practices around a concrete customer journey. A reviewer can trace a payment failure, the passing stable control, the routing decision and each recovery purchase inside one incident. An explanation generated later refers back to the same evidence. The product gives small engineering teams a compact reference implementation they can inspect and challenge.

| Design choice | Practical effect | Trade-off |
| --- | --- | --- |
| Verify the order as part of the release gate | Catches the built-in incorrect-total fault even when a response looks successful. | Every additional journey needs its own invariant and safe test data. |
| Compare with the previous version | Helps distinguish a release-specific defect from a shared outage. | A single passing control can miss an intermittent dependency problem. |
| Require new purchases after restoring traffic | Provides evidence for a recovery claim. | Adds verification time and synthetic requests. |
| Keep model output outside the router | A missing API key cannot prevent the deterministic release decision. | Root-cause text remains advisory and needs human interpretation. |

Existing products already implement gradual delivery, synthetic monitoring and automated rollback. ECS and CodeDeploy provide deployment controls. CloudWatch Synthetics executes customer journeys. Argo Rollouts can use analysis results during rollout. The prototype demonstrates their concepts at application level and makes the decision visible in a single session. [Competitor analysis](COMPETITOR_ANALYSIS.md)
