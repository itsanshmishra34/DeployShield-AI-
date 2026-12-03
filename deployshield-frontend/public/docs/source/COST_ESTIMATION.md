# Cost worksheet and cleanup

## Local and competition use

The combined app and its engine tests run on a developer machine. npm needs network access for a clean dependency install. The hosted-account demonstration needs Firebase Authentication and Firestore. Their costs depend on the selected plan, database usage and traffic. Gemini is optional. Running the Docker monitoring profile also consumes local memory and storage.

## Illustrative AWS compute estimate

**Estimate, USD, US East (N. Virginia), Linux/x86, 730 hours, one on-demand Fargate task, 0.5 vCPU, 1 GiB memory.** AWS’s example unit prices are $0.000011244 per vCPU-second and $0.000001235 per GB-second. The compute subtotal is `730 × 3,600 × (0.5 × 0.000011244 + 1 × 0.000001235) ≈ $18.02/month`. Two tasks would be approximately $36.04 for compute alone. This is a scenario calculation. No AWS bill was observed. [Fargate pricing examples](https://aws.amazon.com/fargate/pricing/)

Add one ALB plus LCU-hours, NAT gateway hours and processed data, public IPv4, Internet transfer, ECR storage, CloudWatch ingestion/retention and optional DynamoDB storage/read/write requests. A one-day demo can still incur recurring hourly charges if resources are left running. AI cost depends on the exact Gemini model and input/output tokens. Add tax and currency conversion separately. [ALB pricing](https://aws.amazon.com/elasticloadbalancing/pricing/) · [VPC pricing](https://aws.amazon.com/vpc/pricing/) · [Gemini pricing](https://aistudio.google.com/docs/pricing)

## Recalculate or close an account experiment

In AWS Pricing Calculator, select the intended region and create line items for Fargate, ALB, VPC NAT/IPv4, CloudWatch, ECR and optional DynamoDB. Enter task size/count and lifetime, expected bytes, retention, request rates and traffic. Save the assumptions with the estimate. Set a budget and a real alert recipient in the target account. [AWS Pricing Calculator](https://calculator.aws/)

Use `docker compose --profile monitoring down` to stop local services. For an AWS experiment, export any evidence you need, identify the correct state and workspace, and review `terraform plan -destroy` in `infra/terraform`. An authorized owner can then run `terraform destroy`. A nonempty ECR repository may block deletion; retain or explicitly remove its images according to the owner’s policy. Verify NAT, Elastic IPs, ALB, tasks, log groups, manually created secrets and other resources in the target account afterwards.
