variable "project_name" {
  description = "Base name prefix for AWS resources."
  type        = string
  default     = "deployshield"
}

variable "environment" {
  description = "Deployment environment label (e.g. staging, production)."
  type        = string
  default     = "production"
}

variable "aws_region" {
  description = "AWS region for provisioning DeployShield infrastructure."
  type        = string
  default     = "us-east-1"
}

variable "vpc_cidr" {
  description = "CIDR block for the DeployShield VPC."
  type        = string
  default     = "10.42.0.0/16"
}

variable "github_repository" {
  description = "GitHub repository allowed to assume the OIDC deploy role (format: org/repo)."
  type        = string
}

variable "github_branch" {
  description = "GitHub branch allowed to assume the OIDC deploy role."
  type        = string
  default     = "main"
}

variable "container_image_tag" {
  description = "Initial container image tag deployed to ECS Fargate."
  type        = string
  default     = "latest"
}

variable "desired_count" {
  description = "Desired number of ECS Fargate tasks."
  type        = number
  default     = 1
  validation {
    condition     = var.desired_count == 1
    error_message = "The in-process router requires one task."
  }
}

variable "enable_dynamodb" {
  description = "Provision optional Amazon DynamoDB table for persistent incidents, orders, and release events."
  type        = bool
  default     = false
}

variable "acm_certificate_arn" {
  description = "Optional ACM TLS certificate ARN to enable HTTPS listener on the ALB."
  type        = string
  default     = ""
}

variable "gemini_secret_arn" {
  description = "Optional AWS Secrets Manager ARN holding GEMINI_API_KEY for server-side incident diagnosis."
  type        = string
  default     = ""
}

variable "log_retention_days" {
  description = "CloudWatch Logs retention period in days."
  type        = number
  default     = 30
}

variable "supabase_config" {
  description = "Supabase settings keyed by SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY."
  type        = map(string)
  default     = {}
}

variable "frontend_origin" {
  type        = string
  description = "Exact HTTPS origin serving the frontend."
}
