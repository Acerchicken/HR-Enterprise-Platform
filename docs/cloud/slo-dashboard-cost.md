# Báo cáo SLI/SLO, CloudWatch Dashboard và Phân tích Chi phí (N5b, P4)

> **Mã công việc:** N5b (Tuần 12 bổ sung – TV3 Bảo).  
> **Đáp ứng tiêu chí môn học:** P4 – Production Engineering (Observability dashboard, SLI/SLO, Capacity & cost analysis).  
> **Căn cứ tài liệu:** [SRS mục 6.13, 6.14](../requirements/SRS.md#613-mục-tiêu-dịch-vụ-sli-slo-sla), [ADR-12](../architecture/adr/ADR-12-cloud-provider.md), [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), [mapping.md](mapping.md#3-dự-toán-chi-phí-hàng-tháng-monthly-cost-breakdown), [budgets.tf](../../infra/staging/budgets.tf). *(Lưu ý: `dashboard.tf` được quản lý thống nhất trong PR #165).*

---

## 1. CloudWatch Observability Dashboard (`hr-platform-staging-slo-dashboard`)

Để đáp ứng tiêu chuẩn P4 (Production Engineering) và xóa bỏ điểm yếu "chưa có dashboard" trong bảng đánh giá môn học, hệ thống đã cấu hình tài nguyên `aws_cloudwatch_dashboard.main` trực tiếp bằng Terraform ([infra/staging/dashboard.tf](../../infra/staging/dashboard.tf) thuộc PR #165 `infra/ecs-alb-migration`).

Hạ tầng tính toán API trên Staging đã chuyển đổi từ AWS App Runner sang Amazon ECS Fargate sau Application Load Balancer (ALB) theo phương án dự phòng L7 ([ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), PR #165), do đó dashboard giám sát các metric chuẩn của ALB và ECS.

### 1.1 Cấu trúc các widget trên Dashboard

Dashboard được thiết kế theo 5 hàng widget chính (24 columns), bám sát 5 chỉ số SLI trong SRS mục 6.13:

| Hàng | Widget | Loại | Metric nguồn | Mục đích & Ngưỡng quan sát |
|---|---|---|---|---|
| **Row 2** | **SLI 1: API Availability** | Line Chart + Metric Math | `AWS/ApplicationELB RequestCount`, `HTTPCode_Target_5XX_Count`, `HTTPCode_ELB_5XX_Count`, `HTTPCode_Target_4XX_Count` | Đo tỷ lệ sẵn sàng. Metric Math: `100 * (m_req - m_5xx) / m_req` hiển thị % sẵn sàng trực tiếp. SLO: `≥ 99.5%`. Alarm tại ≥ 5 lỗi 5xx trong 5 phút. |
| **Row 2** | **SLI 2: API Latency Percentiles** | Line Chart | `AWS/ApplicationELB TargetResponseTime` (p50, p95, p99) | Đo thời gian phản hồi từ API task. SLO: p95 đọc < 300 ms, ghi < 500 ms (NFR-1.1, NFR-1.2). Alarm tại ngưỡng 1.000 ms. |
| **Row 3** | **SLI 3: SQS Queue Depths** | Line Chart | `AWS/SQS ApproximateNumberOfMessagesVisible` trên 3 queue: `worker_queue`, `identity`, `assistant` | Theo dõi độ dài hàng đợi xử lý nền (thông báo email, đồng bộ Cognito, nạp tài liệu). |
| **Row 3** | **SLI 4: Dead-Letter Queues (DLQ)** | Line Chart | `AWS/SQS ApproximateNumberOfMessagesVisible` trên 3 DLQ: `worker_dlq`, `identity_dlq`, `assistant_dlq` | Báo động tức thời khi số message lỗi vượt quá 0 (`fill = above`). |
| **Row 4** | **Database Health** | Dual Axis | `AWS/RDS CPUUtilization` (%) và `DatabaseConnections` | Theo dõi tải PostgreSQL `db.t4g.micro`. Ngưỡng cảnh báo CPU > 80%, connections > 80. |
| **Row 4** | **ECS Compute Scaling** | Dual Axis | `AWS/ECS CPUUtilization` & `MemoryUtilization` của API và Worker | Giám sát tải container Fargate. Ngưỡng cảnh báo auto-scaling CPU > 70% (mở rộng 1–5 task theo ADR-19). |
| **Row 5** | **Outbox Pending Backlog** | Line Chart | `HRHelper OutboxPending`, `OutboxOldestAgeSeconds` (Service `api`) | Theo dõi số lượng outbox event chưa xử lý và độ tuổi của event cũ nhất (SLA ngưỡng 900s). |
| **Row 5** | **SQS Processing Latency** | Line Chart | `AWS/SQS ApproximateAgeOfOldestMessage` | Giám sát độ trễ xử lý tin nhắn của worker (SLA target < 60s). |

### 1.2 Bổ sung Observability từ mã nguồn ứng dụng (N5a đã merge)
- **Structured JSON Logging (NFR-8.1):** Mọi log của backend API, Worker, Assistant và Notification đều xuất dạng JSON một dòng chuẩn gồm `timestamp`, `level`, `traceId`, `context`, `msg` để CloudWatch Logs Insights dễ dàng phân tích.
- **Trace Context xuyên suốt (ADR-15 bước 4, PR #152, #157):** Mọi request HTTP và message SQS đều mang `traceparent` (`X-Trace-Id`) kết nối qua AWS X-Ray (sử dụng ADOT sidecar container).
- **Phiên bản tại health check (NFR-8.5):** Endpoint `GET /api/v1/health` trả về JSON chứa `version` (commit SHA build image) và trạng thái hệ thống.
- **Metric Outbox tồn (NFR-8.3):** Backend định kỳ kiểm tra bảng `leave.outbox` và phát custom metric `OutboxPending` cùng `OutboxOldestAgeSeconds` (namespace `HRHelper`) lên CloudWatch.

---

## 2. Mục tiêu 5 SLI theo SRS mục 6.13 và Kế hoạch Đo đạc

Dưới đây là bảng đối chiếu giữa mục tiêu SLO cam kết và phương pháp đo đạc trên môi trường Staging:

| SLI | Cách đo trên Staging | SLO cam kết | Trạng thái hiện tại | Kế hoạch đo đạc thực tế (N4) |
|---|---|---|---|---|
| **1. Sẵn sàng (Availability)** | `100 * (RequestCount - 5xx) / RequestCount` tại ALB | **≥ 99,5%** mỗi tháng | **Chờ chạy tải** (Hạ tầng Staging đã deploy từ `dev` qua run [#46892439562](https://github.com/Acerchicken/HR-Enterprise-Platform/actions/runs/46892439562), endpoint `/api/v1/health` trả về `200 OK` với SHA `fd9e8d7`) | TV4 thực hiện k6 load test trên staging (M5), ghi nhận % qua dashboard CloudWatch |
| **2. Độ trễ đọc (Read Latency)** | p95 `TargetResponseTime` API đọc (`GET /employees`, `/leave/requests`) | **p95 < 300 ms** (tải 50 rps) | **Ước tính thiết kế** (Local: p95 = 39 ms ở PR #121) | Chạy k6 kịch bản đọc với 50 VU trên staging để ghi nhận số liệu p95 chính thức |
| **3. Độ trễ ghi (Write Latency)** | p95 `TargetResponseTime` API ghi (`POST /leave/requests`, `/auth`) | **p95 < 500 ms** (tải 50 rps) | **Ước tính thiết kế** (Local: p95 = 124 ms ở PR #121) | Chạy k6 kịch bản ghi đơn nghỉ phép trên staging để ghi nhận số liệu p95 chính thức |
| **4. Email & Đồng bộ kịp thời** | `ApproximateAgeOfOldestMessage` tại SQS | **≥ 95%** message xử lý < 60s | **Chờ chạy tải** | Đo thời gian từ lúc tạo đơn tới lúc Mailpit/SES nhận được email trong kịch bản tải |
| **5. Toàn vẹn đơn nghỉ (Data Integrity)** | Đối chiếu số request tạo đơn 201 với số bản ghi DB | **0 đơn** thất thoát | **0 đơn** thất thoát | Kiểm tra tính nhất quán dữ liệu sau bài test tải 50 rps |

### Quản lý Ngân sách Lỗi (Error Budget)
- Với SLO sẵn sàng **99,5%**, hệ thống được phép có tối đa **0,5%** request lỗi, tương đương khoảng **216 phút (3,6 giờ)** downtime mỗi tháng.
- Quy tắc điều hành: Nếu trong tháng error budget bị tiêu thụ quá 50% trước ngày 15, nhóm sẽ phong tỏa tính năng mới và tập trung giải quyết độ ổn định hạ tầng.

---

## 3. Phân tích Năng lực và Chi phí (Capacity & Cost Analysis)

Bảng chi tiết dự toán chi phí hàng tháng được duy trì tập trung tại tài liệu kiến trúc **[mapping.md mục 3](mapping.md#3-dự-toán-chi-phí-hàng-tháng-monthly-cost-breakdown)** như nguồn chân lý duy nhất (Single Source of Truth) để tránh sai lệch số liệu.

### 3.1 Tóm tắt đối soát chi phí (Cost Summary)

Căn cứ kiến trúc ECS Fargate + ALB ([ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md)) và cập nhật biểu phí AWS Singapore (`ap-southeast-1`):

- **Chi phí danh định (nếu bật 24/7 toàn bộ):** **~94.02 USD/tháng** (vượt ngưỡng Budgets 50 USD và hạn mức thẻ 60 USD).
- **Chi phí cố định không thể tắt (Base cost):** **~$32.90 USD/tháng**, bao gồm:
  - Application Load Balancer ($16.20) và 2 Public IPv4 cho ALB ($7.30).
  - Dung lượng lưu trữ RDS gp3 20 GB ($2.30/tháng). *(Lưu ý: AWS RDS sẽ **tự động khởi động lại sau tối đa 7 ngày bị stop**; nếu ngưng dài ngày cần dừng lại định kỳ hoặc chạy `terraform destroy` sau bảo vệ để tránh phát sinh phí compute ngoài dự toán).*
  - AWS Secrets Manager (4 secrets) và 1 KMS Key ($2.60/tháng).
  - CloudWatch Dashboard và Logs ($3.50/tháng), S3 assets ($0.50/tháng).
  - Route 53 private hosted zone (namespace Cloud Map của assistant) ($0.50/tháng).
- **Chi phí biến đổi (Compute & NAT) khi tối ưu theo giờ demo (~40–80 giờ test):** **~$3.35 – $6.70 USD**.
- **Tổng chi phí thực tế dự kiến:** **~$36.25 – $39.60 USD/tháng** (~900.000 – 1.000.000 VNĐ).

> [!TIP]
> Chi tiết bảng phân tích từng dòng dịch vụ, bảng đối chiếu Dự toán vs Thực tế theo ngày và biểu phí xem tại **[mapping.md mục 3](mapping.md#3-dự-toán-chi-phí-hàng-tháng-monthly-cost-breakdown)**.
>
> **Số liệu AWS Cost Explorer thực tế theo ngày ([`cost-explorer-daily.csv`](cost-explorer-daily.csv), cập nhật `03/12/2026`):**
> - **30/11/2026 (`Estimated=False`):** **`$3.85 USD`** (X-Ray `$1.06`, ECS `$1.00`, RDS `$0.51`, ALB `$0.45`, Tax `$0.36`, VPC IPv4 `$0.25`, EC2 NAT `$0.13`, Secrets/KMS/khác `$0.08`).
> - **01/12/2026 (`Estimated=True`, đủ 24h):** **`$6.54 USD`** (X-Ray `$1.48`, ECS `$1.48`, Tax `$1.16`, RDS `$0.69`, ALB `$0.60`, Route 53 `$0.50`, VPC IPv4 `$0.36`, EC2 NAT `$0.16`, Secrets/KMS/khác `$0.11`). Nếu giữ nguyên mức 24/7 này cả tháng sẽ tốn `~$167–$196/tháng` (vượt xa dự toán `94,02 USD`).
> - **02/12/2026 (`Estimated=True`, đủ 24h, bật `assistant`):** **`$5.57 USD`** (X-Ray `$1.84`, ECS `$1.79`, RDS `$0.69`, ALB `$0.60`, VPC IPv4 `$0.36`, EC2 NAT `$0.17`, Secrets/KMS/khác `$0.12`; chưa kết chuyển dòng Tax).
> - **03/12/2026 (`Estimated=True`, chưa đầy đủ):** `$0.50 USD` *(Cost Explorer trễ ~24 giờ nên chưa có X-Ray và phần lớn compute cuối ngày; sẽ cập nhật khi chốt ở M7)*.
> - **Nguyên nhân & xử lý X-Ray:** Kiểm tra trực tiếp trên AWS X-Ray khung `10:24–10:39 UTC` (`03/12`, trước PR #177) cho thấy **0 trace `/api/v1/health`** (vì `ignoreIncomingRequestHook` đã loại sẵn); nguồn phát sinh là `2.570 traces / 15 phút` (~`246.000/ngày`) từ `pg-pool.connect` (`641`), `pg.query:COMMIT/SELECT/START` (`594–624` do `OutboxPublisher` poll 1 giây/lần) và `POST sqs` (`92` do long-poll 20s). TV1 đã sửa ở [PR #177](https://github.com/Acerchicken/HR-Enterprise-Platform/pull/177) (`94d282c`, đã deploy live `20cb89c`): đo lại khung `15:19–15:39 UTC` (`03/12`) giảm còn **`1 trace / 20 phút`**. Trước khi chạy load test M5 (`T6 4/12`), TV3 sẽ đặt `OTEL_TRACES_SAMPLER=parentbased_traceidratio`, `OTEL_TRACES_SAMPLER_ARG=0.1` trong Terraform và kiểm tra số ngày kế tiếp trong M7.

### 3.2 Thống nhất và Giải trình Ngân sách (Budget Reconciliation)
- **NFR-7.1 trong SRS**: Mức trần kiểm soát chi phí thực tế thống nhất **`≤ 50 USD/tháng`**, khớp hoàn toàn với cấu hình cảnh báo 3 ngưỡng (25 USD, 40 USD, 50 USD) trong AWS Budgets ([infra/staging/budgets.tf](../../infra/staging/budgets.tf)). Tính tới `03/12`, AWS Budgets ghi nhận đã chi **`$12.61 USD`**; sau khi cắt X-Ray nền và tắt staging vào tối `07/12` (M12), tổng chi dự kiến tới hết bảo vệ khoảng **`$30–$34 USD`** (an toàn dưới trần `$50.00`).
- **Hạn mức thẻ thanh toán (~60 USD ~ 1.500.000 VNĐ)**: Cao hơn ngân sách 50 USD nhằm tạo vùng đệm an toàn 20% cho thuế VAT dịch vụ xuyên biên giới (10%) và biến động tỷ giá USD/VND.
- **Biện pháp bảo vệ**:
  1. Giữ `OTEL_TRACES_SAMPLER=parentbased_traceidratio` (`0.1`) khi chạy load test M5 (`TV3`, `T6 4/12`) sau khi đã loại bỏ root trace nền ở PR #177 (`TV1`, `03/12`).
  2. Task AI Assistant (2 GB RAM) chỉ bật trong đợt verify/M6, sau đó đưa về `desired_count = 0` (`TV3`, ngay sau khi M6/M4 xong).
  3. Dừng EC2 NAT instance, RDS (trước mốc tự bật lại 7 ngày) và các ECS service ở M12 tối `07/12`.
  4. Cảnh báo tự động gửi email tới nhóm trưởng khi vượt 50%, 80%, và 100% ngân sách 50 USD.

---

## 4. Kết luận nghiệm thu mục P4
- ✅ **Observability Dashboard:** Hoàn thành định nghĩa bằng IaC trong [infra/staging/dashboard.tf](../../infra/staging/dashboard.tf) (thuộc PR #165), giám sát toàn diện 5 SLI, ALB, ECS compute, RDS, queues, DLQs và Outbox backlog.
- ✅ **Hạ tầng Staging Sẵn sàng:** Đã deploy và verify thành công trên AWS ECS Fargate + ALB từ `dev` qua GitHub Actions run [#46892439562](https://github.com/Acerchicken/HR-Enterprise-Platform/actions/runs/46892439562) (PR #165, #170 đã merge) và cập nhật bản chạy hiện tại `#47138996519` (`20cb89c`).
- ⏳ **Kế hoạch tiếp theo:** TV4 thực hiện k6 load test trên staging (M5) để trích xuất số liệu đo đạc thực tế kèm ảnh chụp dashboard và cập nhật Cost Explorer tới `06/12` ở M7.
