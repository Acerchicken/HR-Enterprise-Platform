# ==============================================================================
# AWS CloudWatch Dashboard for Observability & SLI/SLO Tracking (N5b, P4)
# Configured for ECS Fargate + ALB Compute Architecture (L7 Contingency)
# ==============================================================================
# Trực quan hóa 5 SLI theo SRS mục 6.13 và theo dõi hạ tầng Staging:
# 1. SLI Sẵn sàng: Tỉ lệ lỗi 5xx vs Tổng số request tại ALB (SLO >= 99.5%) kèm Metric Math % sẵn sàng
# 2. SLI Độ trễ: p50, p95 & p99 TargetResponseTime tại ALB (SLO đọc < 300ms, ghi < 500ms)
# 3. Thông lượng & Tải: Số lượng Requests & Active Connections tại ALB
# 4. Độ dài hàng đợi SQS & Hàng đợi chết (DLQ) cho worker, identity-sync, assistant
# 5. Tài nguyên cơ sở dữ liệu: CPU Utilization & Database Connections của RDS
# 6. ECS Compute: CPU Utilization & Memory Utilization của API & Worker
# 7. Outbox Backlog & Độ trễ xử lý sự kiện bất đồng bộ (N5a, N5b)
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
          markdown = "## 📊 HRHelper Staging - SLI / SLO & Health Dashboard (P4 Observability)\nTheo dõi 5 SLI theo SRS 6.13: Sẵn sàng (SLO ≥ 99.5%), p95 Latency (< 500ms), Queue/DLQ health, RDS CPU (< 80%), ECS Fargate API/Worker CPU & Outbox backlog (N5a)."
        }
      },

      # ------------------------------------------------------------------------
      # Row 2: SLI 1 - Availability (5xx Error Rate) & Metric Math % Sẵn sàng
      # ------------------------------------------------------------------------
      {
        type   = "metric"
        x      = 0
        y      = 2
        width  = 12
        height = 6
        properties = {
          title   = "SLI 1: API Availability (5xx vs Total Requests - ALB)"
          region  = var.aws_region
          period  = 60
          stat    = "Sum"
          view    = "timeSeries"
          stacked = false
          metrics = [
            ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", aws_lb.api.arn_suffix, { id = "m_req", label = "Total Requests", color = "#1f77b4" }],
            [".", "HTTPCode_Target_4XX_Count", ".", ".", { label = "4xx Client Errors", color = "#ff7f0e" }],
            [".", "HTTPCode_Target_5XX_Count", ".", ".", { id = "m_5xx", label = "5xx Target Errors", color = "#d62728" }],
            [".", "HTTPCode_ELB_5XX_Count", ".", ".", { label = "5xx ELB Errors", color = "#e377c2" }],
            [{ expression = "100 * (m_req - m_5xx) / m_req", label = "SLI: Availability % (SLO ≥ 99.5%)", id = "e1", yAxis = "right", color = "#2ca02c" }]
          ]
          yAxis = {
            left  = { min = 0 },
            right = { min = 90, max = 100 }
          }
          annotations = {
            horizontal = [
              { label = "SLO Availability (99.5%)", value = 99.5, yAxis = "right", color = "#2ca02c" }
            ]
          }
        }
      },

      # ------------------------------------------------------------------------
      # Row 2: SLI 2 - Request Latency (p50, p95, p99 TargetResponseTime in seconds)
      # ------------------------------------------------------------------------
      {
        type   = "metric"
        x      = 12
        y      = 2
        width  = 12
        height = 6
        properties = {
          title  = "SLI 2: API Latency Percentiles (TargetResponseTime)"
          region = var.aws_region
          period = 60
          view   = "timeSeries"
          metrics = [
            ["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", aws_lb.api.arn_suffix, { stat = "p50", label = "p50 Latency (s)", color = "#2ca02c" }],
            ["...", { stat = "p95", label = "p95 Latency (s)", color = "#1f77b4" }],
            ["...", { stat = "p99", label = "p99 Latency (s)", color = "#9467bd" }]
          ]
          yAxis = {
            left = { min = 0 }
          }
          annotations = {
            horizontal = [
              { label = "SLO Read Target (0.3s)", value = 0.3, color = "#2ca02c" },
              { label = "SLO Write Target (0.5s)", value = 0.5, color = "#ff7f0e" },
              { label = "Alarm Threshold (1.0s)", value = 1.0, color = "#d62728" }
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
          title  = "SLI 3: SQS Queue Depths (Visible Messages)"
          region = var.aws_region
          period = 60
          stat   = "Maximum"
          view   = "timeSeries"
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
          title  = "SLI 4: Dead-Letter Queues (DLQ - Must be 0)"
          region = var.aws_region
          period = 60
          stat   = "Maximum"
          view   = "timeSeries"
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
      # Row 4: Database Health (CPU, Connections) & ECS Compute Utilization
      # ------------------------------------------------------------------------
      {
        type   = "metric"
        x      = 0
        y      = 14
        width  = 12
        height = 6
        properties = {
          title  = "RDS PostgreSQL: CPU & Connections"
          region = var.aws_region
          period = 60
          view   = "timeSeries"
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
          title  = "ECS Fargate Compute: API & Worker CPU/Memory"
          region = var.aws_region
          period = 60
          stat   = "Average"
          view   = "timeSeries"
          metrics = [
            ["AWS/ECS", "CPUUtilization", "ClusterName", aws_ecs_cluster.staging.name, "ServiceName", aws_ecs_service.api.name, { label = "API CPU (%)", color = "#1f77b4" }],
            [".", "MemoryUtilization", ".", ".", ".", ".", { label = "API Memory (%)", color = "#aec7e8" }],
            [".", "CPUUtilization", "ClusterName", aws_ecs_cluster.staging.name, "ServiceName", aws_ecs_service.worker.name, { label = "Worker CPU (%)", color = "#ff7f0e" }],
            [".", "MemoryUtilization", ".", ".", ".", ".", { label = "Worker Memory (%)", color = "#ffbb78" }]
          ]
          yAxis = {
            left = { min = 0, max = 100 }
          }
          annotations = {
            horizontal = [
              { label = "Auto-scaling Target (70%)", value = 70, color = "#ff7f0e" }
            ]
          }
        }
      },

      # ------------------------------------------------------------------------
      # Row 5: Outbox Backlog & Asynchronous Message Age (N5a, N5b)
      # ------------------------------------------------------------------------
      {
        type   = "metric"
        x      = 0
        y      = 20
        width  = 12
        height = 6
        properties = {
          title  = "Outbox Pending Backlog & Age (Custom Metric HRHelper)"
          region = var.aws_region
          period = 60
          stat   = "Maximum"
          view   = "timeSeries"
          metrics = [
            ["HRHelper", "OutboxPending", "Service", "api", { label = "Pending Outbox Events", color = "#ff7f0e" }],
            [".", "OutboxOldestAgeSeconds", ".", ".", { label = "Oldest Event Age (s)", yAxis = "right", color = "#d62728" }]
          ]
          yAxis = {
            left  = { min = 0 },
            right = { min = 0 }
          }
          annotations = {
            horizontal = [
              { label = "Outbox Congestion (> 50 events)", value = 50, color = "#ff7f0e" },
              { label = "Age SLA Alarm (> 900s, NFR-8.3)", value = 900, yAxis = "right", color = "#d62728" }
            ]
          }
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 20
        width  = 12
        height = 6
        properties = {
          title  = "SQS Message Age (Processing Latency)"
          region = var.aws_region
          period = 60
          stat   = "Maximum"
          view   = "timeSeries"
          metrics = [
            ["AWS/SQS", "ApproximateAgeOfOldestMessage", "QueueName", aws_sqs_queue.worker_queue.name, { label = "Worker Queue Oldest Message Age (s)", color = "#1f77b4" }],
            ["...", aws_sqs_queue.identity.name, { label = "Identity Sync Oldest Message Age (s)", color = "#2ca02c" }],
            ["...", aws_sqs_queue.assistant.name, { label = "Assistant Oldest Message Age (s)", color = "#17becf" }]
          ]
          yAxis = {
            left = { min = 0 }
          }
          annotations = {
            horizontal = [
              { label = "Latency SLA Target (60s)", value = 60, color = "#ff7f0e" }
            ]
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
