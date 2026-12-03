# AWS integration and verification boundary

**Deployment status:** configuration and application adapters were inspected locally. No AWS account resources were created or verified in this evaluation.

| Service | Role and configuration | What this package supplies | Boundary |
| --- | --- | --- | --- |
| Amazon ECS | Runs the app as a service with a task definition, health checks and a rolling-deployment circuit breaker. | `infra/terraform/ecs.tf`, post-build Actions deployment. | ECS task health and the internal business canary are separate decisions. |
| AWS Fargate | Supplies task compute, configured as 0.5 vCPU and 1 GiB per task. | Private-subnet task configuration and container port 3000. | Keep one task for a consistent in-memory demonstration. |
| Amazon ECR | Stores the app image used by the service. | Repository, lifecycle policy and CI image push. | Requires an initial image and permission to push. |
| Application Load Balancer | Exposes the service and probes `/healthz`. | Listener, service target group and optional TLS certificate variable. | The resource explorer stages business traffic weights locally. It does not call the ALB API to shift external traffic. |
| Amazon VPC | Connects public entry and private tasks with outbound access. | Subnets, routes, NAT gateway and security groups. | NAT, data transfer and public IPv4 can incur charges. |
| AWS IAM | Separates CI deployment, ECS image pull/logging and task runtime permissions. | OIDC trust and task roles. | Match the GitHub Environment name and restrict its permitted deployment branches. |
| Amazon CloudWatch | Receives task output through the awslogs driver. | Log group, filter for rollback events and dashboard template. | Dashboard JSON needs operator import. Verify delivery in the target region. |
| Amazon DynamoDB | Optional retention of selected evidence records. | On-demand table, SDK, `PERSISTENCE_BACKEND` and table settings. | Live IAM, restoration and tenant-aware persistence require validation. |
| Amazon SNS | A possible alert-delivery destination. | Status/configuration references only. | No verified publish or subscription path. |
| AWS Budgets | Operator-managed spending alerts. | Cost worksheet and setup guidance. | Configure thresholds and recipients in the owner account. |

## Provisioning sequence

1. Choose the AWS account, region, GitHub Environment and branch protections. Create the Firebase web app separately. Enter variables in a private copy of `infra/terraform/terraform.tfvars.example`. Set the desired task count to one for this prototype.
2. Inspect `terraform init` and `terraform plan` in `infra/terraform`. For a first deploy, the ECR repository must exist before the image can be pushed. An operator can bootstrap with `terraform apply -target=aws_ecr_repository.app`, push the chosen tag, then review and apply the full plan.
3. Build the root Docker image and push it to the ECR URL in the Terraform output. Set `container_image_tag` to that immutable tag. Configure optional TLS, Gemini secret ARN and public Firebase settings.
4. Obtain the cluster, service and deployment-role outputs. Set the corresponding GitHub Environment variables as described in [DevOps pipeline](DEVOPS_PIPELINE.md). Run post-deployment health checks and the signed-in purchase drill before recording a deployment as verified.
5. Stop demo resources using the cleanup procedure in [Cost estimation](COST_ESTIMATION.md). Review the plan before modifying a shared account.

[Amazon ECS on Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html) · [ECS deployment circuit breaker](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html) · [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)
