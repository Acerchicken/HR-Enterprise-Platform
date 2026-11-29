# ==============================================================================
# AWS CloudWatch Dashboard for Observability & SLI/SLO Tracking (N5b, P4)
# ==============================================================================
# Trực quan hóa 5 SLI theo SRS mục 6.13 và theo dõi hạ tầng Staging:
# 1. SLI Sẵn sàng: Tỉ lệ lỗi 5xx vs Tổng số request tại App Runner (SLO >= 99.5%)
# 2. SLI Độ trễ: p95 & p99 Latency App Runner (SLO đọc < 300ms, ghi < 500ms)
# 3. Thông lượng & Tải: Số lượng Requests & Active Connections
# 4. Độ dài hàng đợi SQS & Hàng đợi chết (DLQ) cho worker, identity-sync, assistant
# 5. Tài nguyên cơ sở dữ liệu: CPU Utilization & Database Connections của RDS
# 6. Metric outbox tồn & X-Ray trace context (N5a)
# ==============================================================================

resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = "${var.project_name}-${var.environment}-slo-dashboard"

  dashboard_body = jsonencode({
    widgets = [
      # ------------------------------------------------------------------------
      # Row 1: Header / SLO Overview
      # ------------------------------------------------------------------------
      {
        type   = "text"
        x      = 0
        y      = 0
        width  = 24
        height = 2
        properties = {
          markdown = "## 📊 HRHelper Staging - SLI / SLO & Health Dashboard (P4 Observability)\nTheo dõi 5 SLI theo SRS 6.13: Sẵn sàng (SLO ≥ 99.5%), p95 Latency (< 500ms), Queue/DLQ health, RDS CPU (< 80%) và Outbox backlog."
        }
      },

      # ------------------------------------------------------------------------
      # Row 2: SLI 1 - Availability (5xx Error Rate) & Total Requests
      # ------------------------------------------------------------------------
      {
        type   = "metric"
        x      = 0
        y      = 2
        width  = 12
        height = 6
        properties = {
          title   = "SLI 1: API Availability (5xx vs Total Requests)"
          region  = var.aws_region
          period  = 300
          stat    = "Sum"
          view    = "timeSeries"
          stacked = false
          metrics = [
            ["AWS/AppRunner", "Requests", "ServiceName", aws_apprunner_service.api.service_name, "ServiceID", aws_apprunner_service.api.service_id, { label = "Total Requests", color = "#1f77b4" }],
            [".", "4xxStatusResponses", ".", ".", ".", ".", { label = "4xx Client Errors", color = "#ff7f0e" }],
            [".", "5xxStatusResponses", ".", ".", ".", ".", { label = "5xx Server Errors (SLO Breaches)", color = "#d62728" }]
          ]
          yAxis = {
            left = { min = 0 }
          }
          annotations = {
            horizontal = [
              { label = "SLO Threshold (Max 5 err/5min)", value = 5, fill = "above", color = "#d62728" }
            ]
          }
        }
      },

      # ------------------------------------------------------------------------
      # Row 2: SLI 2 - Request Latency (p50, p95, p99)
      # ------------------------------------------------------------------------
      {
        type   = "metric"
        x      = 12
        y      = 2
        width  = 12
        height = 6
        properties = {
          title   = "SLI 2: API Latency Percentiles (p50, p95, p99)"
          region  = var.aws_region
          period  = 300
          view    = "timeSeries"
          metrics = [
            ["AWS/AppRunner", "RequestLatency", "ServiceName", aws_apprunner_service.api.service_name, "ServiceID", aws_apprunner_service.api.service_id, { stat = "p50", label = "p50 Latency (ms)", color = "#2ca02c" }],
            ["...", { stat = "p95", label = "p95 Latency (ms)", color = "#1f77b4" }],
            ["...", { stat = "p99", label = "p99 Latency (ms)", color = "#9467bd" }]
          ]
          yAxis = {
            left = { min = 0 }
          }
          annotations = {
            horizontal = [
              { label = "SLO Read Target (300ms)", value = 300, color = "#2ca02c" },
              { label = "SLO Write Target (500ms)", value = 500, color = "#ff7f0e" },
              { label = "Alarm Threshold (1000ms)", value = 1000, color = "#d62728" }
            ]
          }
        }
      },

      # ------------------------------------------------------------------------
      # Row 3: SQS Queue Depth & DLQ (Worker, Identity Sync, Notification)
      # ------------------------------------------------------------------------
      {
        type   = "metric"
        x      = 0
        y      = 8
        width  = 12
        height = 6
        properties = {
          title   = "SLI 3: SQS Queue Depths (Visible Messages)"
          region  = var.aws_region
          period  = 60
          stat    = "Maximum"
          view    = "timeSeries"
          metrics = [
            ["AWS/SQS", "ApproximateNumberOfMessagesVisible", "QueueName", aws_sqs_queue.worker_queue.name, { label = "Worker Queue (Notifications)", color = "#1f77b4" }],
            ["...", aws_sqs_queue.identity.name, { label = "Identity Sync Queue", color = "#2ca02c" }],
            ["...", aws_sqs_queue.assistant.name, { label = "Assistant Document Queue", color = "#17becf" }]
          ]
          yAxis = {
            left = { min = 0 }
          }
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 8
        width  = 12
        height = 6
        properties = {
          title   = "SLI 4: Dead-Letter Queues (DLQ - Must be 0)"
          region  = var.aws_region
          period  = 60
          stat    = "Maximum"
          view    = "timeSeries"
          metrics = [
            ["AWS/SQS", "ApproximateNumberOfMessagesVisible", "QueueName", aws_sqs_queue.worker_dlq.name, { label = "Worker DLQ", color = "#d62728" }],
            ["...", aws_sqs_queue.identity_dlq.name, { label = "Identity Sync DLQ", color = "#ff7f0e" }],
            ["...", aws_sqs_queue.assistant_dlq.name, { label = "Assistant DLQ", color = "#8c564b" }]
          ]
          yAxis = {
            left = { min = 0 }
          }
          annotations = {
            horizontal = [
              { label = "DLQ Alert Threshold (> 0)", value = 1, fill = "above", color = "#d62728" }
            ]
          }
        }
      },

      # ------------------------------------------------------------------------
      # Row 4: Database Health (CPU, Connections) & App Runner Instances
      # ------------------------------------------------------------------------
      {
        type   = "metric"
        x      = 0
        y      = 14
        width  = 12
        height = 6
        properties = {
          title   = "RDS PostgreSQL: CPU & Connections"
          region  = var.aws_region
          period  = 300
          view    = "timeSeries"
          metrics = [
            ["AWS/RDS", "CPUUtilization", "DBInstanceIdentifier", aws_db_instance.postgres.identifier, { stat = "Average", label = "CPU Utilization (%)", color = "#1f77b4" }],
            [".", "DatabaseConnections", ".", ".", { stat = "Average", label = "Active Connections", yAxis = "right", color = "#2ca02c" }]
          ]
          yAxis = {
            left  = { min = 0, max = 100 },
            right = { min = 0 }
          }
          annotations = {
            horizontal = [
              { label = "High CPU Alarm (80%)", value = 80, color = "#d62728" }
            ]
          }
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 14
        width  = 12
        height = 6
        properties = {
          title   = "App Runner: Active Instances & Concurrency"
          region  = var.aws_region
          period  = 300
          stat    = "Average"
          view    = "timeSeries"
          metrics = [
            ["AWS/AppRunner", "ActiveInstances", "ServiceName", aws_apprunner_service.api.service_name, "ServiceID", aws_apprunner_service.api.service_id, { label = "Active Instances", color = "#1f77b4" }],
            [".", "Concurrency", ".", ".", ".", ".", { label = "Concurrency per Instance", yAxis = "right", color = "#ff7f0e" }]
          ]
          yAxis = {
            left  = { min = 0 },
            right = { min = 0 }
          }
        }
      }
    ]
  })
}

output "cloudwatch_dashboard_name" {
  description = "Name of the CloudWatch dashboard for staging monitoring"
  value       = aws_cloudwatch_dashboard.main.dashboard_name
}
