# ==============================================================================
# Amazon Simple Email Service (SES) & CloudWatch Alarms (Tuần 10 - IaC)
# ==============================================================================

# SES Email Identity for Notification Sender (Sandbox requires verified email)
resource "aws_ses_email_identity" "sender" {
  email = var.sender_email
}

# IAM Policy allowing the notification service to send emails via SES (attached in notification.tf).
# Tên resource giữ "worker_ses_policy" để không tạo lại policy; từ 26/11 chỉ task notification dùng.
resource "aws_iam_policy" "worker_ses_policy" {
  name        = "${var.project_name}-${var.environment}-worker-ses-policy"
  description = "Permissions for notification service to send leave notification emails via SES"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SendEmailSES"
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail"
        ]
        # In SES Sandbox, AWS checks IAM against both sender and verified recipient identities;
        # scope strictly by ses:FromAddress so only the verified staging sender can be used.
        Resource = "arn:aws:ses:${var.aws_region}:${data.aws_caller_identity.current.account_id}:identity/*"
        Condition = {
          StringEquals = {
            "ses:FromAddress" = var.sender_email
          }
        }
      }
    ]
  })
}

# ------------------------------------------------------------------------------
# SNS Topic for System & Infrastructure Alarms
# ------------------------------------------------------------------------------
resource "aws_sns_topic" "system_alerts" {
  name              = "${var.project_name}-${var.environment}-system-alerts"
  kms_master_key_id = aws_kms_key.main.arn

  tags = {
    Name = "${var.project_name}-${var.environment}-system-alerts"
  }
}

resource "aws_sns_topic_subscription" "alert_subscribers" {
  for_each  = toset(var.alert_emails)
  topic_arn = aws_sns_topic.system_alerts.arn
  protocol  = "email"
  endpoint  = each.value
}

# ------------------------------------------------------------------------------
# CloudWatch Metric Alarms (5 core operational alarms)
# ------------------------------------------------------------------------------

# 1. API 5xx Error Spike Alarm
resource "aws_cloudwatch_metric_alarm" "api_5xx" {
  alarm_name          = "${var.project_name}-${var.environment}-api-5xx-errors"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "HTTPCode_Target_5XX_Count"
  namespace           = "AWS/ApplicationELB"
  period              = 300
  statistic           = "Sum"
  threshold           = 5
  alarm_description   = "API Target Group returned 5 or more 5xx errors in a 5-minute period"
  alarm_actions       = [aws_sns_topic.system_alerts.arn]
  ok_actions          = [aws_sns_topic.system_alerts.arn]

  dimensions = {
    TargetGroup  = aws_lb_target_group.api.arn_suffix
    LoadBalancer = aws_lb.api.arn_suffix
  }
}

# 2. API p95 High Latency Alarm (> 1000ms)
resource "aws_cloudwatch_metric_alarm" "api_latency_p95" {
  alarm_name          = "${var.project_name}-${var.environment}-api-p95-latency"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 2
  metric_name         = "TargetResponseTime"
  namespace           = "AWS/ApplicationELB"
  period              = 300
  extended_statistic  = "p95"
  threshold           = 1000
  alarm_description   = "API Target Group p95 response time exceeded 1000ms across two consecutive 5-minute periods"
  alarm_actions       = [aws_sns_topic.system_alerts.arn]

  dimensions = {
    TargetGroup  = aws_lb_target_group.api.arn_suffix
    LoadBalancer = aws_lb.api.arn_suffix
  }
}

# 3. RDS High CPU Utilization Alarm (> 80%)
resource "aws_cloudwatch_metric_alarm" "rds_cpu" {
  alarm_name          = "${var.project_name}-${var.environment}-rds-cpu-high"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = 80
  alarm_description   = "RDS PostgreSQL CPU utilization exceeded 80% for 10 minutes"
  alarm_actions       = [aws_sns_topic.system_alerts.arn]
  ok_actions          = [aws_sns_topic.system_alerts.arn]

  dimensions = {
    DBInstanceIdentifier = aws_db_instance.postgres.identifier
  }
}

# 4. RDS High Database Connections Alarm (> 80)
resource "aws_cloudwatch_metric_alarm" "rds_connections" {
  alarm_name          = "${var.project_name}-${var.environment}-rds-connections-high"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "DatabaseConnections"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = 80
  alarm_description   = "RDS PostgreSQL active connections exceeded 80"
  alarm_actions       = [aws_sns_topic.system_alerts.arn]

  dimensions = {
    DBInstanceIdentifier = aws_db_instance.postgres.identifier
  }
}

# 5. SQS Dead-Letter Queue (DLQ) Message Alarm (> 0)
resource "aws_cloudwatch_metric_alarm" "sqs_dlq" {
  alarm_name          = "${var.project_name}-${var.environment}-sqs-dlq-messages"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "ApproximateNumberOfMessagesVisible"
  namespace           = "AWS/SQS"
  period              = 300
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "One or more failed notification messages arrived in the SQS Dead-Letter Queue"
  alarm_actions       = [aws_sns_topic.system_alerts.arn]

  dimensions = {
    QueueName = aws_sqs_queue.worker_dlq.name
  }
}

# DLQ của queue identity-sync (UC8): đồng bộ tài khoản sang Cognito hỏng sau 5 lượt nhận (staging-readiness F6).
resource "aws_cloudwatch_metric_alarm" "identity_dlq" {
  alarm_name          = "${var.project_name}-${var.environment}-identity-dlq-messages"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "ApproximateNumberOfMessagesVisible"
  namespace           = "AWS/SQS"
  period              = 300
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "One or more account sync events (identity-sync) arrived in the Dead-Letter Queue"
  alarm_actions       = [aws_sns_topic.system_alerts.arn]

  dimensions = {
    QueueName = aws_sqs_queue.identity_dlq.name
  }
}
