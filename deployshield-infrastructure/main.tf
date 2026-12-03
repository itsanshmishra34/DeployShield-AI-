terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "environment" {
  type    = string
  default = "production"
}

resource "aws_vpc" "deployshield_vpc" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name        = "deployshield-vpc-${var.environment}"
    Environment = var.environment
  }
}

resource "aws_ecs_cluster" "deployshield_cluster" {
  name = "deployshield-cluster-${var.environment}"
}

resource "aws_ecr_repository" "backend_repo" {
  name                 = "deployshield-backend"
  image_tag_mutability = "MUTABLE"
  image_scanning_configuration {
    scan_on_push = true
  }
}

output "ecs_cluster_name" {
  value = aws_ecs_cluster.deployshield_cluster.name
}

output "ecr_repository_url" {
  value = aws_ecr_repository.backend_repo.repository_url
}
