output "alb_dns_name" {
  description = "Public DNS name of the DeployShield Application Load Balancer."
  value       = aws_lb.main.dns_name
}

output "alb_url" {
  description = "Public base URL for DeployShield AI."
  value       = var.acm_certificate_arn != "" ? "https://${aws_lb.main.dns_name}" : "http://${aws_lb.main.dns_name}"
}

output "ecr_repository_url" {
  description = "Amazon ECR repository URL for pushing container images."
  value       = aws_ecr_repository.app.repository_url
}

output "ecs_cluster_name" {
  description = "ECS Fargate cluster name."
  value       = aws_ecs_cluster.main.name
}

output "ecs_service_name" {
  description = "ECS Fargate service name."
  value       = aws_ecs_service.app.name
}

output "github_deploy_role_arn" {
  description = "Scoped IAM Role ARN for GitHub Actions OIDC (set as AWS_DEPLOY_ROLE_ARN repo variable)."
  value       = aws_iam_role.github_deploy.arn
}

output "cloudwatch_log_group" {
  description = "CloudWatch Logs group receiving structured JSON logs."
  value       = aws_cloudwatch_log_group.app.name
}

output "dynamodb_table_name" {
  description = "Optional DynamoDB table name (empty when enable_dynamodb = false)."
  value       = var.enable_dynamodb ? aws_dynamodb_table.state[0].name : ""
}
