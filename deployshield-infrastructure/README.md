# DeployShield AI Infrastructure

Independent Terraform and Docker Compose infrastructure repository for DeployShield AI V1.3.

## Features
- AWS ECS Fargate, ECR, VPC, and ALB configuration.
- Docker Compose local multi-container stack.
- Prometheus monitoring scraper configuration for `/api/metrics/prometheus`.

## Usage
```bash
terraform init
terraform plan
docker compose up -d
```
