# Official references

## Consulted for this evaluation

Product behavior is documented against the source export. The following primary references support external platform and pricing descriptions. Checked 3 December 2026.

| Publisher / reference | Topic |
| --- | --- |
| [AWS Fargate for ECS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html) | Task compute and hosting model |
| [ECS deployment circuit breaker](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html) | Task stability and rollback |
| [AWS CodeDeploy with ECS](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-groups-create-load-balancer-for-ecs.html) | Target groups and traffic shifting |
| [CloudWatch Synthetics](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries.html) | Customer-journey canaries |
| [Amazon ECR](https://docs.aws.amazon.com/AmazonECR/latest/userguide/what-is-ecr.html) | Container image registry |
| [AWS Fargate pricing](https://aws.amazon.com/fargate/pricing/) | US East example used in the cost calculation |
| [Amazon VPC pricing](https://aws.amazon.com/vpc/pricing/) | NAT, data and addresses |
| [Elastic Load Balancing pricing](https://aws.amazon.com/elasticloadbalancing/pricing/) | ALB hours and units |
| [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html) | Operator cost alerts |
| [AWS Pricing Calculator](https://calculator.aws/) | Scenario pricing |
| [Firebase Web SDK](https://firebase.google.com/docs/web/setup) | Web app setup |
| [Firebase ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens) | Token validation and issuer/audience |
| [Firestore REST API](https://firebase.google.com/docs/firestore/use-rest-api) | Caller identity and rules on REST reads |
| [Firestore secure queries](https://firebase.google.com/docs/firestore/security/rules-query) | Membership query constraints |
| [Firestore rules reference](https://firebase.google.com/docs/reference/rules/rules.firestore) | Atomic document access |
| [Firebase privacy](https://firebase.google.com/support/privacy) | Provider data handling |
| [Gemini model catalog](https://aistudio.google.com/docs/models) | Model availability |
| [Gemini 3.6 Flash model](https://aistudio.google.com/docs/models/gemini-3.6-flash) | Default server model identifier. The account must have access to make a live call. |
| [Gemini pricing](https://aistudio.google.com/docs/pricing) | Optional model usage |
| [Google AI Studio Build](https://ai.google.dev/gemini-api/docs/aistudio-build-mode) | Hosted preview and server secrets |
| [GitHub Actions](https://docs.github.com/en/actions/get-started/understand-github-actions) | Workflows and jobs |
| [GitHub Actions OIDC for AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) | Deployment identity and environments |
| [Docker](https://docs.docker.com/build/building/multi-stage/) | Multi-stage images |
| [Terraform plan](https://developer.hashicorp.com/terraform/cli/commands/plan) | Reviewable infrastructure changes |
| [React](https://react.dev/reference/react) | Components and hooks |
| [Node.js](https://nodejs.org/api/test.html) | Native test runner |
| [Harness](https://developer.harness.io/docs/continuous-delivery/verify/verify-deployments-with-the-verify-step/) | Continuous Verification |
| [Datadog](https://docs.datadoghq.com/synthetics/browser_tests/) | Browser journey testing |
| [Grafana](https://grafana.com/docs/grafana-cloud/testing/synthetic-monitoring/) | Synthetic monitoring |
| [Argo Rollouts](https://argo-rollouts.readthedocs.io/en/stable/features/analysis/) | Progressive delivery analysis |
| [Vercel](https://vercel.com/docs/instant-rollback) | Platform rollback |

## Suggested follow-up

Before a hosted pilot, consult the selected region’s service quotas, your Firebase plan and the enabled model list in the actual operator account. Those account-specific settings were outside this review.
