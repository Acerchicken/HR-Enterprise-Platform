# Báo cáo SLI/SLO, CloudWatch Dashboard và Phân tích Chi phí (N5b, P4)

> **Mã công việc:** N5b (Tuần 12 bổ sung – TV3 Bảo).  
> **Đáp ứng tiêu chí môn học:** P4 – Production Engineering (Observability dashboard, SLI/SLO, Capacity & cost analysis).  
> **Căn cứ tài liệu:** [SRS mục 6.13, 6.14](../requirements/SRS.md#613-mục-tiêu-dịch-vụ-sli-slo-sla), [ADR-12](../architecture/adr/ADR-12-cloud-provider.md), [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), [mapping.md](mapping.md#3-dự-toán-chi-phí-hàng-tháng-monthly-cost-breakdown), [budgets.tf](../../infra/staging/budgets.tf). *(Lưu ý: `dashboard.tf` được quản lý thống nhất trong PR #165).*

---

## 1. CloudWatch Observability Dashboard (`hr-platform-staging-slo-dashboard`)

Để đáp ứng tiêu chuẩn P4 (Production Engineering) và xóa bỏ điểm yếu "chưa có dashboard" trong bảng đánh giá môn học, hệ thống đã cấu hình tài nguyên `aws_cloudwatch_dashboard.main` trực tiếp bằng Terraform ([infra/staging/dashboard.tf](../../infra/staging/dashboard.tf) thuộc PR #165 `infra/ecs-alb-migration`).

Hạ tầng tính toán API trên Staging đã chuyển đổi từ AWS App Runner sang Amazon ECS Fargate sau Application Load Balancer (ALB) theo phương án dự phòng L7 ([ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), PR #165), do đó dashboard giám sát các metric chuẩn của ALB và ECS.

### 1.1 Cấu trúc các widget trên Dashboard

Dashboard được thiết kế theo 5 hàng widget chính (24 columns), bám sát 5 chỉ số SLI trong [SRS mục 6.13](../requirements/SRS.md#613-mục-tiêu-dịch-vụ-sli-slo-sla):

| Hàng | Widget | Loại | Metric nguồn | Mục đích & Ngưỡng quan sát |
|---|---|---|---|---|
| **Row 2** | **SLI 1: API Availability** | Line Chart + Metric Math | `AWS/ApplicationELB RequestCount`, `HTTPCode_Target_5XX_Count`, `HTTPCode_ELB_5XX_Count`, `HTTPCode_Target_4XX_Count` | Đo tỷ lệ sẵn sàng. Metric Math: `100 * (m_req - m_5xx) / m_req` hiển thị % sẵn sàng trực tiếp. SLO: `≥ 99.5%`. Alarm tại ≥ 5 lỗi 5xx trong 5 phút. |
| **Row 2** | **SLI 2: API Latency Percentiles** | Line Chart | `AWS/ApplicationELB TargetResponseTime` (p50, p95, p99) | Đo thời gian phản hồi từ API task. SLO: p95 đọc < 300 ms, ghi < 500 ms (NFR-1.1, NFR-1.2). Alarm tại ngưỡng 1.000 ms. |
| **Row 3** | **SLI 3: SQS Queue Depths** | Line Chart | `AWS/SQS ApproximateNumberOfMessagesVisible` trên 3 queue: `worker_queue`, `identity`, `assistant` | Theo dõi độ dài hàng đợi xử lý nền (thông báo email, đồng bộ Cognito, nạp tài liệu). |
| **Row 3** | **SLI 4: Dead-Letter Queues (DLQ)** | Line Chart | `AWS/SQS ApproximateNumberOfMessagesVisible` trên 3 DLQ: `worker_dlq`, `identity_dlq`, `assistant_dlq` | Báo động tức thời khi số message lỗi vượt quá 0 (`fill = above`). |
| **Row 4** | **Database Health** | Dual Axis | `AWS/RDS CPUUtilization` (%) và `DatabaseConnections` | Theo dõi tải PostgreSQL `db.t4g.micro`. Ngưỡng cảnh báo CPU > 80%, connections > 80. |
| **Row 4** | **ECS Compute Scaling** | Dual Axis | `AWS/ECS CPUUtilization` & `MemoryUtilization` của API và Worker | Giám sát tải container Fargate. Ngưỡng cảnh báo auto-scaling CPU > 70% (mở rộng 1–5 task theo [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md)). |
| **Row 5** | **Outbox Pending Backlog** | Line Chart | `HRHelper OutboxPending`, `OutboxOldestAgeSeconds` (Service `api`) | Theo dõi số lượng outbox event chưa xử lý và độ tuổi của event cũ nhất (SLA ngưỡng 900s). |
| **Row 5** | **SQS Processing Latency** | Line Chart | `AWS/SQS ApproximateAgeOfOldestMessage` | Giám sát độ trễ xử lý tin nhắn của worker (SLA target < 60s). |

### 1.2 Bổ sung Observability từ mã nguồn ứng dụng (N5a đã merge)
- **Structured JSON Logging (NFR-8.1):** Mọi log của backend API, Worker, Assistant và Notification đều xuất dạng JSON một dòng chuẩn gồm `timestamp`, `level`, `traceId`, `context`, `msg` để CloudWatch Logs Insights dễ dàng phân tích.
- **Trace Context xuyên suốt ([ADR-15](../architecture/adr/ADR-15-service-extraction.md) bước 4, PR #152, #157):** Mọi request HTTP và message SQS đều mang `traceparent` (`X-Trace-Id`) kết nối qua AWS X-Ray (sử dụng ADOT sidecar container).
- **Phiên bản tại health check (NFR-8.5):** Endpoint `GET /api/v1/health` trả về JSON chứa `version` (commit SHA build image) và trạng thái hệ thống.
- **Metric Outbox tồn (NFR-8.3):** Backend định kỳ kiểm tra bảng `leave.outbox` và phát custom metric `OutboxPending` cùng `OutboxOldestAgeSeconds` (namespace `HRHelper`) lên CloudWatch.

---

## 2. Mục tiêu 5 SLI theo SRS mục 6.13 và Kế hoạch Đo đạc

Dưới đây là bảng đối chiếu giữa mục tiêu SLO cam kết và phương pháp đo đạc trên môi trường Staging:

| SLI | Cách đo trên Staging | SLO cam kết | Trạng thái hiện tại (đo ngày 07/12/2026 trên `875cc87`) | Kế hoạch đo đạc thực tế (N4) |
|---|---|---|---|---|
| **1. Sẵn sàng (Availability)** | `100 * (RequestCount - 5xx) / RequestCount` tại ALB | **≥ 99,5%** mỗi tháng | **Đạt tại ALB (`100,0%` ALB / `99,996%` E2E)** trong lượt tải ổn định A2 (`23:14:54–23:31:27 GMT+7`, `16m30s` gồm 1m ramp-up + 15m steady 50 RPS + 30s ramp-down): `50.511` req tại ALB, **`0` lỗi 5xx ALB**; E2E qua CloudFront có `2` lỗi `502` (`0,004%`). *(Chi tiết lượt A1/B/C xem tại [PR #181](https://github.com/Acerchicken/HR-Enterprise-Platform/pull/181))* | Đã chạy k6 M5 trên staging (2 task `api` × `0,5 vCPU`, `db.t4g.micro`) và trích ảnh CloudWatch |
| **2. Độ trễ đọc (Read Latency)** | p95 `TargetResponseTime` API đọc (`GET`) & X-Ray `service("hr-api") AND http.method = "GET"` | **p95 < 300 ms** (tải 50 rps) | **Đạt phía server (`X-Ray GET p50 = 16,0 ms, p95 = 48,0 ms, p99 = 216,0 ms`** trên `n = 4.273` trace mẫu 10% trong lượt A2 `16:14:54–16:31:30 UTC`; tổng hợp `ALB TargetResponseTime` nguyên lượt steady 15m `16:16–16:31 UTC`: `p50 = 18,5 ms`, `p95 = 75,9 ms`, `p99 = 274,6 ms`). *(Lưu ý: đo E2E từ máy k6 ở VN qua CloudFront → Singapore chịu thêm ~360 ms RTT mạng nên `nfr_1_1_read_ms` phía client là `p95 = 435,4 ms`, `p99 = 591,8 ms`)* | Đã tách riêng `GET` qua AWS X-Ray kết hợp CloudWatch ALB (`Period=900s`) và client k6 (`nfr_1_1_read_ms`) |
| **3. Độ trễ ghi (Write Latency)** | p95 `TargetResponseTime` API ghi (`POST`) & X-Ray `service("hr-api") AND http.method = "POST"` | **p95 < 500 ms** (tải 50 rps) | **Đạt phía server (`X-Ray POST p50 = 45,0 ms, p95 = 164,0 ms, p99 = 477,0 ms`** trên `n = 816` trace mẫu 10% của lượt A2; riêng `2xx` `n = 633` đạt `p50 = 51,0 ms`, `p95 = 164,0 ms`, `p99 = 525,0 ms`). *(Đo E2E phía client k6 từ VN kèm RTT ~360 ms: `nfr_1_2_write_ms p95 = 554,2 ms`, `p99 = 841,9 ms`)* | Đã tách riêng `POST` qua AWS X-Ray và đối chiếu `nfr_1_2_write_ms` tại [PR #181](https://github.com/Acerchicken/HR-Enterprise-Platform/pull/181) |
| **4. Email & Đồng bộ kịp thời** | `ApproximateAgeOfOldestMessage` tại SQS (kèm theo dõi Outbox) | **≥ 95%** message xử lý < 60s | **Chưa đạt / chưa đo được trên SQS trong lượt tải** (`ApproximateAgeOfOldestMessage` tối đa đạt **`4.006 giây`** [~66,8 phút] trong cửa sổ `22:25–23:35`, Queue tăng lên ~`19.000` message vì k6 gửi email giả `@hr.local` chưa xác minh trong SES Sandbox). *(Riêng **Outbox đạt**: `OutboxPending ≤ 6`, `OutboxOldestAgeSeconds max = 1s` ở 50 RPS; spike 250 RPS lên `72` / `96s` rồi xả về `0`; email thật đã xác minh qua M4 Case 1 & F1 nhận đúng 1 lần không trùng)* | Theo dõi `SQS ApproximateAgeOfOldestMessage`, `HRHelper/OutboxPending` và `OutboxOldestAgeSeconds` |
| **5. Toàn vẹn đơn nghỉ (Data Integrity)** | Đối chiếu số request tạo đơn `201` với số bản ghi `leave.leave_request` | **0 đơn** thất thoát | **Chưa có số đối chiếu chính thức** *(dữ liệu đơn thử đã được dọn khỏi RDS sau khi đo để trả sạch môi trường trước khi xuất biên bản SQL đối chiếu độc lập)* | Chạy truy vấn đối chiếu số `201 Created` với `SELECT count(*) FROM leave.leave_request` trước khi dọn ở lần test tới |

### Bằng chứng CloudWatch Dashboard trong cửa sổ chạy tải M5 (`07/12/2026 22:25–23:35 GMT+7`)

- **SLI 1 — Sẵn sàng (ALB Availability & RequestCount):** ![SLI 1 Availability](evidence/slo-1-availability.png)
- **SLI 2 — Độ trễ (ALB TargetResponseTime p50/p95/p99):** ![SLI 2 Latency](evidence/slo-2-latency.png)
- **SLI 3 & 4 — Hàng đợi SQS & DLQ:** ![SQS & DLQ](evidence/slo-3-4-sqs-dlq.png)
- **Tài nguyên RDS & ECS Fargate:** ![RDS & ECS Compute](evidence/slo-5-rds-ecs.png)
- **Outbox Backlog & Độ tuổi Message (NFR-8.3):** ![Outbox & SQS Age](evidence/slo-6-outbox-sqs-age.png)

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
- **Tổng chi phí thực tế dự kiến:** **~$36.25 – $39.60 USD/tháng** *(khi tắt ngoài giờ và sau [PR #177](https://github.com/Acerchicken/HR-Enterprise-Platform/pull/177); ~900.000 – 1.000.000 VNĐ)*.

> [!TIP]
> Chi tiết bảng phân tích từng dòng dịch vụ, bảng đối chiếu Dự toán vs Thực tế theo ngày và biểu phí xem tại **[mapping.md mục 3](mapping.md#3-dự-toán-chi-phí-hàng-tháng-monthly-cost-breakdown)**.
>
> **Số liệu AWS Cost Explorer thực tế theo ngày ([`cost-explorer-daily.csv`](cost-explorer-daily.csv), cập nhật `07/12/2026`):**
> - **30/11/2026 (`Estimated=False`):** **`$3.85 USD`** *(hóa đơn tháng 11; X-Ray `$1.06`, ECS `$1.00`, RDS `$0.51`, ALB `$0.45`, Tax `$0.36`, VPC IPv4 `$0.25`, EC2 NAT `$0.13`, Secrets/KMS/khác `$0.08`)*.
> - **01/12/2026 (`Estimated=True`, 24h):** **`$7.44 USD`** (X-Ray `$1.48`, ECS `$1.48`, Tax `$2.06`, RDS `$0.69`, ALB `$0.60`, Route 53 `$0.50`, VPC IPv4 `$0.36`, EC2 NAT `$0.16`, Secrets/KMS/khác `$0.11`).
> - **02/12/2026 (`Estimated=True`, 24h, bật `assistant`):** **`$5.72 USD`** (X-Ray `$1.99`, ECS `$1.79`, RDS `$0.69`, ALB `$0.60`, VPC IPv4 `$0.36`, EC2 NAT `$0.17`, Secrets/KMS/khác `$0.12`).
> - **03/12/2026 (`Estimated=True`, trước & sau PR #177):** **`$4.48 USD`** (X-Ray giảm còn `$1.09` khi PR #177 lên live chiều `03/12`, ECS `$1.67`, RDS `$0.50`, ALB `$0.60`, VPC IPv4 `$0.30`).
> - **04/12 – 05/12/2026 (`Estimated=True`, tạm tắt toàn bộ staging):** **`$0.94 USD/ngày`** *(mỗi ngày cố định: ALB `$0.60`, VPC IPv4 `$0.12`, RDS gp3 `$0.09`, Secrets/KMS/ECR/khác `$0.13`; **X-Ray `$0.00`, ECS `$0.00`, EC2 NAT `$0.00`**)*.
> - **06/12/2026 (`Estimated=True`, bật lại từ ~22:00 GMT+7):** **`$2.56 USD`** (ECS `$0.91`, ALB `$0.61`, X-Ray `$0.32`, RDS `$0.31`, VPC `$0.21`).
> - **07/12/2026 (`Estimated=True`, chưa kết chuyển đủ):** `$0.50 USD` *(Cost Explorer trễ ~24h nên chi phí M4/M5 cuối ngày `07/12` chưa phản ánh hết)*.
> - **Hiệu quả cắt & lấy mẫu X-Ray:** Sau khi PR #177 (`94d282c`) giảm trace nền lúc rỗi xuống **`1 trace / 20 phút`** (`03/12`), TV3 đã cấu hình và áp dụng `OTEL_TRACES_SAMPLER=parentbased_traceidratio` + `OTEL_TRACES_SAMPLER_ARG=0.1` trong [`infra/staging/tracing.tf`](../../infra/staging/tracing.tf) (`07/12`). Đo trực tiếp `aws xray get-trace-summaries` trong lượt tải 50 RPS (`16:15–16:32 UTC` `07/12`, `50.511` ALB requests): chỉ ghi nhận **`5.086` traces (`10,07%`)**.

### 3.2 Thống nhất và Giải trình Ngân sách (Budget Reconciliation)
- **NFR-7.1 trong SRS**: Mức trần kiểm soát chi phí thực tế thống nhất **`≤ 50 USD/tháng`**, khớp hoàn toàn với cấu hình cảnh báo 3 ngưỡng (25 USD, 40 USD, 50 USD) trong AWS Budgets ([infra/staging/budgets.tf](../../infra/staging/budgets.tf)). Tính tới `07/12`, tổng chi tháng 12 trên AWS Budgets (`01/12–07/12`, không gồm `$3.85` của ngày `30/11`) là **`$22.58 / $50.00 USD`**. Dự kiến tới hết ngày bảo vệ `11/12`:
  `22,58 (01–07/12) + ~4,00 (phần còn lại 07/12 do chạy M4/M5/PITR trễ ~24h) + 3 × 0,94 (tạm tắt 08–10/12 = 2,82) + ~5,00 (bật toàn bộ ngày bảo vệ 11/12)` **`≈ $34,4 USD`** *(khoảng `~$33 – $36 USD`, an toàn dưới trần `$50.00`)*.
- **Hạn mức thẻ thanh toán (~60 USD ~ 1.500.000 VNĐ)**: Cao hơn ngân sách 50 USD nhằm tạo vùng đệm an toàn 20% cho thuế VAT dịch vụ xuyên biên giới (10%) và biến động tỷ giá USD/VND.
- **Biện pháp bảo vệ**:
  1. Đã bật `OTEL_TRACES_SAMPLER=parentbased_traceidratio` (`0.1`) trong [`infra/staging/tracing.tf`](../../infra/staging/tracing.tf) khi chạy tải M5 sau khi PR #177 loại bỏ root trace nền.
  2. Task AI Assistant (`desired_count = 0` khi không demo) giữ tối thiểu để tiết kiệm RAM/CPU 2 GB; sau khi hoàn tất M4/M5 ngày `07/12` đã hạ API về `1` task (`MinCapacity = 1`), xóa bản RDS PITR và dọn dữ liệu tải.
  3. Tạm tắt ngoài giờ (scale ECS về `0`, dừng RDS — nhớ mốc tự bật lại 7 ngày, dừng EC2 NAT instance) trước bảo vệ `11/12` và `terraform destroy` sau bảo vệ.
  4. Cảnh báo tự động gửi email tới nhóm trưởng khi vượt 50%, 80%, và 100% ngân sách 50 USD.

---

## 4. Kết luận nghiệm thu mục P4
- ✅ **Observability Dashboard:** Hoàn thành định nghĩa bằng IaC trong [infra/staging/dashboard.tf](../../infra/staging/dashboard.tf) (thuộc PR #165), giám sát toàn diện 5 SLI, ALB, ECS compute, RDS, queues, DLQs và Outbox backlog.
- ✅ **Hạ tầng Staging & Đo tải / Diễn tập (`07/12/2026`):** Bản chạy `dev` `875cc87` đạt **`100,0%` ALB availability (`50.511` req, `0` 5xx ALB)**, **`X-Ray GET p95 = 48,0 ms`**, **`X-Ray POST p95 = 164,0 ms`** (`ALB nguyên lượt 15m steady: p50 = 18,5 ms, p95 = 75,9 ms`), **`OutboxPending ≤ 6`**, tỷ lệ lấy mẫu X-Ray `10,07%`, đã thu đủ 5 biểu đồ CloudWatch (`docs/cloud/evidence/slo-*.png`) và cập nhật Cost Explorer tới `07/12/2026`; báo cáo chi tiết các lượt chạy k6 A/B/C được cập nhật đồng bộ tại [PR #181](https://github.com/Acerchicken/HR-Enterprise-Platform/pull/181).
