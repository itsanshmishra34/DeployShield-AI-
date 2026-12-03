# DeployShield AI — AWS Integration Documentation

DeployShield AI is designed for cloud-native deployments on **Amazon Web Services (AWS)**. This document outlines the role of each integrated AWS service, current implementation status, and production deployment architecture.

---

## 1. Core AWS Services

### Amazon ECS & AWS Fargate
- **Purpose**: Runs containerized instances of the DeployShield AI backend service and ShieldMart sandbox application without managing underlying EC2 instances.
- **Integration**: Connected via the AWS Explorer and ECS client adapter to inspect cluster status, service health, and running task counts.
- **Status**: Production architecture implemented and verified via Terraform configuration (`deployshield-infrastructure/main.tf`).

### Application Load Balancer (ALB) & Target Groups
- **Purpose**: Distributes incoming HTTP traffic between Stable V1 and Candidate V2 target groups during canary deployments.
- **Integration**: ALB listener rules dynamically adjust target weight distributions (e.g., 90% Stable / 10% Candidate) based on Release Guardian decisions.
- **Status**: Adapter control interface implemented; live ALB weight shifting requires active IAM credentials and provisioned target groups.

### Amazon ECR (Elastic Container Registry)
- **Purpose**: Securely stores Docker container images (`public.ecr.aws/deployshield/shieldmart-service`).
- **Status**: Configured in deployment manifest and build workflows.

### Amazon CloudWatch
- **Purpose**: Centralized log collection, metric alarms, and container log streaming.
- **Status**: Structured JSON logging (`LOG_FORMAT=json`) ready for CloudWatch Logs ingestion.

### Amazon DynamoDB (Optional Persistence)
- **Purpose**: Serverless NoSQL key-value store for persisting release events, orders, and incident records across container restarts.
- **Status**: Optional adapter (`server/storage.ts`) activated when `PERSISTENCE_BACKEND=dynamodb`. Falls back cleanly to in-memory execution when absent.

---
*DeployShield AI V1.5 AWS Integration Documentation*
