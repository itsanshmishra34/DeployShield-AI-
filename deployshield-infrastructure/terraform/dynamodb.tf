# Optional Amazon DynamoDB Table for persistent release events, incidents, and orders
resource "aws_dynamodb_table" "state" {
  count        = var.enable_dynamodb ? 1 : 0
  name         = "${var.project_name}-${var.environment}-state"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-dynamodb"
  }
}
