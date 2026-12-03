# CloudWatch Logs & Custom Metric Filter for Automatic Rollback Alerting
resource "aws_cloudwatch_log_group" "app" {
  name              = "/ecs/${var.project_name}-${var.environment}"
  retention_in_days = var.log_retention_days

  tags = {
    Name = "${var.project_name}-${var.environment}-logs"
  }
}

resource "aws_cloudwatch_log_metric_filter" "auto_rollback" {
  name           = "${var.project_name}-${var.environment}-auto-rollback-count"
  pattern        = "{ $.event = \"auto_rollback\" }"
  log_group_name = aws_cloudwatch_log_group.app.name

  metric_transformation {
    name          = "AutoRollbackCount"
    namespace     = "DeployShield/ReleaseProtection"
    value         = "1"
    default_value = "0"
  }
}

# ECS Fargate Cluster with Container Insights
resource "aws_ecs_cluster" "main" {
  name = "${var.project_name}-${var.environment}-cluster"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-cluster"
  }
}

locals {
  base_container_env = [
    { name = "NODE_ENV", value = "production" },
    { name = "FRONTEND_ORIGINS", value = var.frontend_origin },
    { name = "PORT", value = "3000" },
    { name = "LOG_FORMAT", value = "json" },
    { name = "AWS_REGION", value = var.aws_region },
    { name = "CLOUDWATCH_LOG_GROUP", value = aws_cloudwatch_log_group.app.name },
    { name = "PERSISTENCE_BACKEND", value = var.enable_dynamodb ? "dynamodb" : "in_memory" },
  ]

  dynamodb_container_env = var.enable_dynamodb ? [
    { name = "DYNAMODB_TABLE_NAME", value = aws_dynamodb_table.state[0].name }
  ] : []

  container_secrets = var.gemini_secret_arn != "" ? [
    {
      name      = "GEMINI_API_KEY"
      valueFrom = var.gemini_secret_arn
    }
  ] : []
}

# ECS Fargate Task Definition
resource "aws_ecs_task_definition" "app" {
  family                   = "${var.project_name}-${var.environment}"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([
    {
      name                   = "deployshield-ai"
      image                  = "${aws_ecr_repository.app.repository_url}:${var.container_image_tag}"
      essential              = true
      readonlyRootFilesystem = false
      portMappings = [
        {
          containerPort = 3000
          hostPort      = 3000
          protocol      = "tcp"
        }
      ]
      environment = concat(local.base_container_env, local.dynamodb_container_env, [for key, value in var.supabase_config : { name = key, value = value }])
      secrets     = local.container_secrets
      healthCheck = {
        command     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 15
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.app.name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "ecs"
        }
      }
    }
  ])

  tags = {
    Name = "${var.project_name}-${var.environment}-task"
  }
}

# ECS Fargate Service running inside private subnets behind the ALB
resource "aws_ecs_service" "app" {
  name                               = "${var.project_name}-${var.environment}-service"
  cluster                            = aws_ecs_cluster.main.id
  task_definition                    = aws_ecs_task_definition.app.arn
  desired_count                      = var.desired_count
  launch_type                        = "FARGATE"
  deployment_maximum_percent         = 100
  deployment_minimum_healthy_percent = 0
  health_check_grace_period_seconds  = 30

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.ecs_tasks.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.app.arn
    container_name   = "deployshield-ai"
    container_port   = 3000
  }

  depends_on = [aws_lb_listener.http, aws_lb_listener.https]

  lifecycle {
    ignore_changes = [task_definition]
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-service"
  }
}
