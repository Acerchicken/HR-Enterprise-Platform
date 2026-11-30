# ==============================================================================
# Backend REST API Compute & Load Balancing (ECS Fargate + ALB)
# Replaces AWS App Runner per L7 Contingency Plan (App Runner EOL for new accounts)
# ==============================================================================

# IAM Role for API Task Runtime (Secrets Manager, KMS, SQS, S3)
resource "aws_iam_role" "api_task_role" {
  name = "${var.project_name}-${var.environment}-api-task-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ecs-tasks.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_policy" "api_task_policy" {
  name        = "${var.project_name}-${var.environment}-api-task-policy"
  description = "Permissions for API ECS container to read secrets, KMS, publish SQS, and access S3"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "ReadSecrets"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "secretsmanager:DescribeSecret"
        ]
        Resource = [
          aws_secretsmanager_secret.db_credentials.arn,
          aws_secretsmanager_secret.app_secrets.arn,
          aws_secretsmanager_secret.assistant.arn
        ]
      },
      {
        Sid    = "DecryptKMS"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = [
          aws_kms_key.main.arn
        ]
      },
      {
        Sid    = "SendSQSMessages"
        Effect = "Allow"
        Action = [
          "sqs:SendMessage",
          "sqs:GetQueueAttributes",
          "sqs:GetQueueUrl"
        ]
        Resource = [
          aws_sqs_queue.worker_queue.arn,
          aws_sqs_queue.assistant.arn,
          aws_sqs_queue.identity.arn
        ]
      },
      {
        Sid    = "DocumentStorageAccess"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject"
        ]
        Resource = [
          "${aws_s3_bucket.documents.arn}/*"
        ]
      },
      {
        Sid    = "DocumentBucketList"
        Effect = "Allow"
        Action = [
          "s3:ListBucket"
        ]
        Resource = [
          aws_s3_bucket.documents.arn
        ]
      },
      {
        Sid    = "ProfileFilesStorageAccess"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:PutObjectTagging"
        ]
        Resource = [
          "${aws_s3_bucket.profile_files.arn}/*"
        ]
      },
      {
        Sid    = "ProfileFilesBucketList"
        Effect = "Allow"
        Action = [
          "s3:ListBucket"
        ]
        Resource = [
          aws_s3_bucket.profile_files.arn
        ]
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "api_task_attach" {
  role       = aws_iam_role.api_task_role.name
  policy_arn = aws_iam_policy.api_task_policy.arn
}

# CloudWatch Log Group for API ECS Service
resource "aws_cloudwatch_log_group" "api" {
  name              = "/ecs/${var.project_name}-${var.environment}-api"
  retention_in_days = 14

  tags = {
    Name = "${var.project_name}-${var.environment}-api-logs"
  }
}

# Application Load Balancer (ALB) in Public Subnets
resource "aws_lb" "api" {
  name               = "${var.project_name}-${var.environment}-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = aws_subnet.public[*].id

  enable_deletion_protection = false

  tags = {
    Name = "${var.project_name}-${var.environment}-alb"
  }
}

# Target Group for API ECS Fargate (IP target type)
resource "aws_lb_target_group" "api" {
  name        = "${var.project_name}-${var.environment}-api-tg"
  port        = 3000
  protocol    = "HTTP"
  vpc_id      = aws_vpc.main.id
  target_type = "ip"

  health_check {
    enabled             = true
    path                = "/api/v1/health"
    port                = "3000"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-api-tg"
  }
}

# HTTP Listener forwarding to Target Group
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.api.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

# ECS Task Definition for Backend API
resource "aws_ecs_task_definition" "api" {
  family                   = "${var.project_name}-${var.environment}-api"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "512"  # 0.5 vCPU
  memory                   = "1024" # 1.0 GB RAM
  execution_role_arn       = aws_iam_role.ecs_execution_role.arn
  task_role_arn            = aws_iam_role.api_task_role.arn

  container_definitions = jsonencode(concat([
    {
      name      = "api"
      image     = "${aws_ecr_repository.api.repository_url}:latest"
      essential = true

      portMappings = [
        {
          containerPort = 3000
          hostPort      = 3000
          protocol      = "tcp"
        }
      ]

      environment = concat([
        { name = "NODE_ENV", value = "production" },
        { name = "PORT", value = "3000" },
        { name = "DB_HOST", value = aws_db_instance.postgres.address },
        { name = "DB_PORT", value = tostring(aws_db_instance.postgres.port) },
        { name = "DB_NAME", value = var.db_name },
        { name = "DB_USER", value = var.db_username },
        { name = "DB_SSL", value = "require" },
        { name = "TRUST_PROXY", value = "2" },
        { name = "AWS_REGION", value = var.aws_region },
        { name = "AUTH_MODE", value = "oidc" },
        { name = "OIDC_ISSUER", value = "https://cognito-idp.${var.aws_region}.amazonaws.com/${aws_cognito_user_pool.main.id}" },
        { name = "OIDC_JWKS_URI", value = "https://cognito-idp.${var.aws_region}.amazonaws.com/${aws_cognito_user_pool.main.id}/.well-known/jwks.json" },
        { name = "OIDC_ALLOWED_CLIENTS", value = aws_cognito_user_pool_client.web.id },
        { name = "OIDC_CLIENT_CLAIM", value = "client_id" },
        { name = "OIDC_USERINFO_URL", value = "https://${aws_cognito_user_pool_domain.main.domain}.auth.${var.aws_region}.amazoncognito.com/oauth2/userInfo" },
        { name = "CORS_ORIGIN", value = "https://${aws_cloudfront_distribution.web.domain_name}" },
        { name = "QUEUE_DRIVER", value = "sqs" },
        { name = "SQS_QUEUE_URL", value = aws_sqs_queue.worker_queue.url },
        { name = "SQS_IDENTITY_QUEUE_URL", value = aws_sqs_queue.identity.url },
        { name = "STORAGE_BUCKET", value = aws_s3_bucket.documents.id },
        { name = "STORAGE_REGION", value = var.aws_region },
        { name = "PROFILE_STORAGE_BUCKET", value = aws_s3_bucket.profile_files.id },
        { name = "ASSISTANT_URL", value = "http://${aws_service_discovery_service.assistant.name}.${aws_service_discovery_private_dns_namespace.internal.name}:3100" },
        { name = "SQS_ASSISTANT_QUEUE_URL", value = aws_sqs_queue.assistant.url }
      ], local.otel_ecs_env["api"])

      secrets = [
        {
          name      = "DB_PASSWORD"
          valueFrom = "${aws_secretsmanager_secret.db_credentials.arn}:password::"
        },
        {
          name      = "FIELD_ENCRYPTION_KEY"
          valueFrom = "${aws_secretsmanager_secret.app_secrets.arn}:FIELD_ENCRYPTION_KEY::"
        },
        {
          name      = "ASSISTANT_INTERNAL_TOKEN"
          valueFrom = "${aws_secretsmanager_secret.assistant.arn}:ASSISTANT_INTERNAL_TOKEN::"
        }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.api.name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "api"
        }
      }
    }
  ], local.adot_sidecar["api"]))

  tags = {
    Name = "${var.project_name}-${var.environment}-api-task"
  }
}

# ECS Fargate Service for Backend API
resource "aws_ecs_service" "api" {
  name                              = "${var.project_name}-${var.environment}-api"
  cluster                           = aws_ecs_cluster.staging.id
  task_definition                   = aws_ecs_task_definition.api.arn
  desired_count                     = var.api_min_tasks
  launch_type                       = "FARGATE"
  health_check_grace_period_seconds = 60

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  lifecycle {
    ignore_changes = [desired_count]
  }

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.api.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = 3000
  }

  depends_on = [
    aws_lb_listener.http,
    aws_iam_role_policy_attachment.api_task_attach
  ]

  tags = {
    Name = "${var.project_name}-${var.environment}-api-service"
  }
}

# Auto Scaling for API ECS Service (ADR-06, NFR-3.2)
resource "aws_appautoscaling_target" "api" {
  max_capacity       = var.api_max_tasks
  min_capacity       = var.api_min_tasks
  resource_id        = "service/${aws_ecs_cluster.staging.name}/${aws_ecs_service.api.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "api_cpu" {
  name               = "${var.project_name}-${var.environment}-api-cpu-scaling"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.api.resource_id
  scalable_dimension = aws_appautoscaling_target.api.scalable_dimension
  service_namespace  = aws_appautoscaling_target.api.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
    target_value       = 70.0
    scale_in_cooldown  = 300
    scale_out_cooldown = 60
  }
}
