# ADR-19 – Chuyển đổi tầng tính toán API từ AWS App Runner sang Amazon ECS Fargate + ALB

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** (Thay thế phần App Runner trong [ADR-06](ADR-06-availability-50-rps.md) và [ADR-12](ADR-12-cloud-provider.md)) |
| Ngày quyết định | 30/11/2026 (PR #165) |
| Thời điểm | Tuần 12 – 13 (Giai đoạn Deploy AWS Staging & Đánh giá P4/P5) |
| Người viết | TV3 (Bảo) |
| Người duyệt | TV1 (Dương) |
| Góc nhìn | Hệ thống, Hạ tầng & Bảo mật |
| ADR liên quan | [ADR-00](ADR-00-managed-services.md), [ADR-06](ADR-06-availability-50-rps.md), [ADR-12](ADR-12-cloud-provider.md), [ADR-15](ADR-15-service-extraction.md) |
| Nguồn gốc | Kích hoạt phương án dự phòng **L7** trong [staging-readiness.md](../../cloud/staging-readiness.md) |

---

## 1. Bối cảnh & Vấn đề

1. **Chính sách phát hành dịch vụ của AWS:** 
   - Kể từ ngày 30/04/2026, AWS chính thức ngừng cung cấp dịch vụ AWS App Runner cho các tài khoản AWS mới tạo (*"AWS App Runner is no longer available to new customers"*).
   - Tài khoản AWS triển khai Staging của nhóm (`253879331763`) là tài khoản mới đăng ký, do đó việc khởi tạo `aws_apprunner_service` bị AWS từ chối cấp phát.
2. **Kế hoạch dự phòng đã chuẩn bị:**
   - Trong tài liệu [staging-readiness.md mục 7](../../cloud/staging-readiness.md) và `doi-chieu-yeu-cau-mon-hoc.md`, nhóm đã xác định phương án dự phòng kiến trúc **L7**: *"Nếu xuất hiện thanh thông báo đỏ/vàng về App Runner ➔ chuyển đổi cấu hình API sang Amazon ECS Fargate + ALB"*.
3. **Yêu cầu bảo mật và trải nghiệm người dùng (Mixed Content):**
   - Web Frontend SPA chạy trên AWS CloudFront với giao thức HTTPS (`https://d2lu1u91xvflv5.cloudfront.net`).
   - Nếu ALB chỉ lắng nghe HTTP cổng 80 qua địa chỉ DNS công khai mà không có tên miền riêng để cấp chứng chỉ ACM, trình duyệt sẽ chặn toàn bộ lệnh gọi API do vi phạm chính sách **Mixed Content** (HTTPS gọi HTTP), đồng thời token xác thực Cognito OIDC bị truyền tải dưới dạng văn bản thuần qua Internet.

---

## 2. Các phương án xem xét

| Tiêu chí | Phương án A: EC2 VM tự quản (Nginx + PM2) | Phương án B: ECS Fargate + ALB độc lập | Phương án C (Được chọn): ECS Fargate + ALB đứng sau CloudFront |
|---|---|---|---|
| **Mô hình tính toán** | IaaS tự quản, phải tự vá lỗi OS | CaaS Serverless, containerized | CaaS Serverless, đa tầng bảo mật |
| **Bảo vệ mạng** | Public IP, rủi ro tấn công trực tiếp | ALB public, container private | ALB chỉ nhận từ CloudFront IP (`pl-31a34658`), container hoàn toàn ở private subnet |
| **Giao thức & Chứng chỉ** | Cần tự tạo Let's Encrypt / domain | Cần mua domain riêng để gắn ACM vào ALB | Dùng chứng chỉ miễn phí mặc định của CloudFront, ALB chỉ nhận HTTP nội bộ từ CloudFront |
| **Vấn đề Mixed Content** | Phải cấu hình domain HTTPS | Rất phức tạp nếu không có custom domain | **Giải quyết triệt để** (cùng origin `https://<cloudfront>`, zero CORS) |
| **Khả năng tự co giãn** | Thủ công qua ASG + AMI | Auto Scaling TargetTracking (CPU 70%) | Auto Scaling TargetTracking (CPU 70%) |
| **Chi phí cố định** | ~$10/tháng (1 node t4g.small) | ~$34/tháng (ALB + Fargate) | ~$34/tháng (tối ưu dừng task ngoài giờ demo) |

---

## 3. Quyết định kiến trúc

Nhóm quyết định chọn **Phương án C**: Chuyển đổi tầng tính toán API sang **Amazon ECS Fargate + Application Load Balancer (ALB)**, tích hợp **AWS CloudFront** làm lớp reverse proxy và bảo mật đầu cuối:

1. **Application Load Balancer (ALB):**
   - ALB được đặt tại 2 Public Subnet thuộc VPC staging.
   - Target Group trỏ cổng 3000 kiểm tra sức khỏe tại `/api/v1/health` với `health_check_grace_period_seconds = 60`.
   - Security Group của ALB: Giới hạn cổng 80 chỉ chấp nhận kết nối từ AWS Managed Prefix List của CloudFront (`com.amazonaws.global.cloudfront.origin-facing`, ID `pl-31a34658`), ngăn chặn hoàn toàn truy cập trực tiếp vượt mặt CDN.
2. **ECS Fargate Service API (`hr-platform-staging-api`):**
   - Chạy container API trong 2 Private Subnet, tái sử dụng cụm ECS cluster `hr-platform-staging-cluster` có sẵn (chung với Worker và Notification).
   - Cấu hình Auto-scaling: Ngưỡng CPU 70% (từ 1 đến 5 task) theo [ADR-06](ADR-06-availability-50-rps.md) và NFR-3.2.
   - Tích hợp container phụ ADOT Collector (sidecar) cho phân tán X-Ray.
   - Cấu hình `TRUST_PROXY = "2"` (2 lớp proxy: CloudFront -> ALB -> ECS) để Express lấy chính xác IP người dùng cho audit log và rate limit (NFR-5).
3. **CloudFront Multi-Origin Routing (Giải quyết triệt để Mixed Content):**
   - Origin 1 (Default): S3 Web Bucket qua Origin Access Control (OAC) cho frontend SPA.
   - Origin 2: ALB qua giao thức HTTP (`origin_protocol_policy = "http-only"`).
   - Ordered Cache Behavior cho pattern `/api/*`:
     - Trỏ về Origin 2 (ALB).
     - Cache Policy: `Managed-CachingDisabled` (ID `4135ea2d-6df8-44a3-9df3-4b5a84be39ad`).
     - Origin Request Policy: `Managed-AllViewerExceptHostHeader` (ID `b689b0a8-53d0-40ab-baf2-68738e2966ac`) để chuyển tiếp đầy đủ Authorization header, query string, cookie và `X-Forwarded-For`.
     - Viewer Protocol Policy: `redirect-to-https`.
   - `STAGING_API_URL` được cấu hình thành `https://${aws_cloudfront_distribution.web.domain_name}/api/v1`.

---

## 4. Hệ quả & Đánh giá tác động

### Điểm tích cực:
- **Khắc phục triệt để hạn chế tài khoản mới:** Vượt qua rào cản ngừng dịch vụ App Runner của AWS mà không cần thay đổi kiến trúc mã nguồn ứng dụng.
- **Bảo mật chuẩn Enterprise (Defense-in-depth):** API nằm sâu trong Private Subnet; ALB chỉ mở cổng cho CloudFront; toàn bộ lưu lượng người dùng đều được mã hóa TLS 1.3/1.2 trên cạnh CloudFront.
- **Zero CORS & No Mixed Content:** Frontend và Backend dùng chung một domain CloudFront, loại bỏ nguy cơ chặn HTTP và đơn giản hóa cấu hình CORS.
- **Giám sát trực quan hóa:** Dễ dàng thu thập metric ALB (`RequestCount`, `TargetResponseTime`, `HTTPCode_Target_5XX_Count`) trên CloudWatch Dashboard.

### Điểm đánh đổi & Biện pháp giảm thiểu:
- **Chi phí cố định cao hơn:** ALB (~16 USD/tháng) và Fargate task chạy 24/7 (~9 USD/tháng) khiến tổng chi phí hạ tầng staging tăng từ ~56.8 USD lên ~70 USD nếu bật liên tục.
- **Biện pháp giảm thiểu:**
  - Cấu hình AWS Budgets ở các mốc 25 / 40 / 50 USD với SNS cảnh báo tự động.
  - Ngoài các đợt chạy tải và buổi bảo vệ đồ án, thực hiện scale `desired_count = 0` cho các ECS tasks và dừng RDS instance để bảo vệ hạn mức thẻ thanh toán (~60 USD).
