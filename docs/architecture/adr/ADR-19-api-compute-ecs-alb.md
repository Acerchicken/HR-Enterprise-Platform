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

## Lịch sử thay đổi

- 30/11/2026: chấp nhận (PR #165).
- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, chuyển bảng so sánh
  sang điểm 1–5 có căn cứ (quy tắc 5 của [README](README.md)), thêm rủi ro và tiêu chí nghiệm thu (Duong yêu cầu). Không đổi
  lựa chọn, trạng thái hay cấu hình. Bảng mô tả gốc giữ ở mục 3.

## 1. Bối cảnh

1. **Chính sách phát hành dịch vụ của AWS:**
   - Kể từ ngày 30/04/2026, AWS chính thức ngừng cung cấp dịch vụ AWS App Runner cho các tài khoản AWS mới tạo (*"AWS App Runner is no longer available to new customers"*).
   - Tài khoản AWS triển khai Staging của nhóm (`253879331763`) là tài khoản mới đăng ký, do đó việc khởi tạo `aws_apprunner_service` bị AWS từ chối cấp phát.
2. **Kế hoạch dự phòng đã chuẩn bị:**
   - Trong tài liệu [staging-readiness.md mục 7](../../cloud/staging-readiness.md) và `doi-chieu-yeu-cau-mon-hoc.md`, nhóm đã xác định phương án dự phòng kiến trúc **L7**: *"Nếu xuất hiện thanh thông báo đỏ/vàng về App Runner ➔ chuyển đổi cấu hình API sang Amazon ECS Fargate + ALB"*.
3. **Yêu cầu bảo mật và trải nghiệm người dùng (Mixed Content):**
   - Web Frontend SPA chạy trên AWS CloudFront với giao thức HTTPS (`https://d2lu1u91xvflv5.cloudfront.net`).
   - Nếu ALB chỉ lắng nghe HTTP cổng 80 qua địa chỉ DNS công khai mà không có tên miền riêng để cấp chứng chỉ ACM, trình duyệt sẽ chặn toàn bộ lệnh gọi API do vi phạm chính sách **Mixed Content** (HTTPS gọi HTTP), đồng thời token xác thực Cognito OIDC bị truyền tải dưới dạng văn bản thuần qua Internet.

Câu hỏi cần quyết định: API chạy trên dịch vụ tính toán nào thay App Runner, và trình duyệt gọi API qua HTTPS bằng cách nào khi
nhóm không có tên miền riêng.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- AWS ([ADR-12](ADR-12-cloud-provider.md)); không Kubernetes, ít nhất 2 instance khi cần chịu lỗi ([ADR-06](ADR-06-availability-50-rps.md)).
- Không có tên miền riêng, nên không gắn được chứng chỉ ACM vào ALB.
- Hạn mức thẻ ~60 USD ([ADR-12](ADR-12-cloud-provider.md)).
- Không đổi mã nguồn ứng dụng; cụm ECS cho worker và notification đã có ([ADR-15](ADR-15-service-extraction.md)).

**Yếu tố quyết định:**

1. Không phải tự vận hành máy chủ.
2. Không để API lộ trực tiếp ra Internet.
3. HTTPS đầu cuối, không Mixed Content, không cần domain.
4. Tự co giãn.
5. Chi phí cố định.

## 3. Các phương án

Bảng mô tả gốc (giữ nguyên):

| Tiêu chí | Phương án A: EC2 VM tự quản (Nginx + PM2) | Phương án B: ECS Fargate + ALB độc lập | Phương án C (Được chọn): ECS Fargate + ALB đứng sau CloudFront |
|---|---|---|---|
| **Mô hình tính toán** | IaaS tự quản, phải tự vá lỗi OS | CaaS Serverless, containerized | CaaS Serverless, đa tầng bảo mật |
| **Bảo vệ mạng** | Public IP, rủi ro tấn công trực tiếp | ALB public, container private | ALB chỉ nhận từ CloudFront IP (`pl-31a34658`), container hoàn toàn ở private subnet |
| **Giao thức & Chứng chỉ** | Cần tự tạo Let's Encrypt / domain | Cần mua domain riêng để gắn ACM vào ALB | Dùng chứng chỉ miễn phí mặc định của CloudFront, ALB chỉ nhận HTTP nội bộ từ CloudFront |
| **Vấn đề Mixed Content** | Phải cấu hình domain HTTPS | Rất phức tạp nếu không có custom domain | **Giải quyết triệt để** (cùng origin `https://<cloudfront>`, zero CORS) |
| **Khả năng tự co giãn** | Thủ công qua ASG + AMI | Auto Scaling TargetTracking (CPU 70%) | Auto Scaling TargetTracking (CPU 70%) |
| **Chi phí cố định** | ~$10/tháng (1 node t4g.small) | ~$34/tháng (ALB + Fargate) | ~$34/tháng (tối ưu dừng task ngoài giờ demo) |

### A. EC2 VM tự quản (Nginx + PM2)

- **Ưu điểm:**
  - Rẻ nhất (~$10/tháng).
  - Toàn quyền cấu hình máy chủ.
- **Nhược điểm:**
  - Tự vá hệ điều hành, Node, Nginx; trái [ADR-00](ADR-00-managed-services.md).
  - Public IP, API lộ trực tiếp ra Internet.
  - Cần domain và Let's Encrypt cho HTTPS.
  - Một VM là điểm lỗi đơn; co giãn thủ công.

### B. ECS Fargate + ALB độc lập

- **Ưu điểm:**
  - Container managed, không vá OS; co giãn theo CPU.
  - Container ở private subnet.
  - Dùng chung cụm ECS đã có.
- **Nhược điểm:**
  - Không có domain thì ALB chỉ có HTTP; frontend HTTPS gọi API HTTP bị chặn Mixed Content và token đi dạng rõ.
  - ALB mở ra Internet, ai cũng gọi thẳng được.
  - Chi phí cố định cao hơn A (~$34/tháng).

### C. ECS Fargate + ALB đứng sau CloudFront

- **Ưu điểm:**
  - Mọi ưu điểm của B về compute.
  - HTTPS bằng chứng chỉ mặc định của CloudFront, không cần domain; frontend và API cùng origin nên không Mixed Content, không CORS.
  - ALB chỉ nhận kết nối từ CloudFront (prefix list), không gọi vượt CDN được.
- **Nhược điểm:**
  - Chi phí cố định như B (~$34/tháng), cao hơn A.
  - Thêm một tầng proxy: phải cấu hình đúng `TRUST_PROXY` để lấy IP thật cho audit và rate limit; phải tắt cache cho `/api/*`.
  - Chặng CloudFront → ALB là HTTP (trong mạng AWS), không mã hóa đầu cuối tới container.
  - Cấu hình CloudFront đổi chậm (phải chờ phân phối lại khi sửa).

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số. Chấm từ bảng mô tả ở mục 3.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Không phải tự vận hành máy chủ | 1 | 5 | 5 | A tự vá OS; B, C dùng Fargate |
| Bảo vệ mạng (API không lộ trực tiếp) | 1 | 3 | 5 | A public IP; B ALB mở Internet; C ALB chỉ nhận từ CloudFront |
| HTTPS, không Mixed Content khi không có domain | 1 | 1 | 5 | Chỉ C dùng được chứng chỉ mặc định của CloudFront |
| Tự co giãn | 2 | 5 | 5 | A thủ công qua ASG + AMI |
| Chi phí cố định | 5 | 3 | 3 | ~$10 so với ~$34/tháng |

## 5. Quyết định

**Phương án được chọn:** **C**: chuyển tầng tính toán API sang **Amazon ECS Fargate + Application Load Balancer (ALB)**, tích hợp
**AWS CloudFront** làm lớp reverse proxy và bảo mật đầu cuối.

**Lý do chọn:**

- A rẻ nhất nhưng thua ở mọi yếu tố còn lại, và trái hướng managed của [ADR-00](ADR-00-managed-services.md).
- B giải quyết compute nhưng không giải quyết được HTTPS khi không có domain: frontend sẽ không gọi được API.
- C có cùng chi phí với B và giải quyết cả HTTPS lẫn bảo vệ ALB; đây cũng là phương án dự phòng L7 đã chuẩn bị sẵn.

**Chi tiết:**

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

## 6. Hệ quả

**Tích cực:**

- **Khắc phục triệt để hạn chế tài khoản mới:** vượt qua rào cản ngừng dịch vụ App Runner của AWS mà không cần thay đổi kiến trúc mã nguồn ứng dụng.
- **Bảo mật nhiều lớp (defense-in-depth):** API nằm trong Private Subnet; ALB chỉ mở cổng cho CloudFront; lưu lượng từ người dùng tới CloudFront được mã hóa TLS.
- **Không CORS, không Mixed Content:** frontend và backend dùng chung một domain CloudFront.
- **Giám sát:** thu thập được metric ALB (`RequestCount`, `TargetResponseTime`, `HTTPCode_Target_5XX_Count`) trên CloudWatch Dashboard.

**Tiêu cực và đánh đổi:**

- **Chi phí cố định cao hơn:** ALB (~16 USD/tháng) và Fargate task chạy 24/7 (~9 USD/tháng) khiến tổng chi phí hạ tầng staging tăng từ ~56.8 USD lên ~70 USD nếu bật liên tục, vượt hạn mức thẻ.
  Giảm thiểu: AWS Budgets ở các mốc 25 / 40 / 50 USD với SNS cảnh báo tự động; ngoài các đợt chạy tải và buổi bảo vệ đồ án, scale
  `desired_count = 0` cho các ECS tasks và dừng RDS instance để bảo vệ hạn mức thẻ thanh toán (~60 USD).
- Chặng CloudFront → ALB dùng HTTP trong mạng AWS; chấp nhận vì ALB chỉ nhận từ CloudFront và không có domain để gắn ACM.
- Thêm một tầng proxy phải cấu hình đúng (`TRUST_PROXY`, cache policy, origin request policy).

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Quên tắt task, ALB làm chi phí vượt hạn mức thẻ | Trung bình | Cao | AWS Budgets 25 / 40 / 50 USD; `desired_count = 0` ngoài giờ demo |
| CloudFront cache nhầm response API (lộ dữ liệu người khác) | Thấp | Cao | `/api/*` dùng `Managed-CachingDisabled` |
| Header `Authorization` không được chuyển tiếp, API trả 401 | Thấp | Trung bình | Origin Request Policy `Managed-AllViewerExceptHostHeader` |
| Sai số lớp proxy, audit và rate limit ghi IP của CloudFront | Trung bình | Trung bình | `TRUST_PROXY = "2"`; kiểm IP trong audit sau khi deploy |
| Gọi thẳng ALB vượt CloudFront | Thấp | Trung bình | Security Group chỉ nhận prefix list `pl-31a34658` |

## 8. Tiêu chí nghiệm thu

- Frontend trên CloudFront gọi `/api/v1/...` qua HTTPS cùng origin, không lỗi Mixed Content hay CORS.
- Gọi thẳng DNS của ALB từ Internet không kết nối được.
- Health check `/api/v1/health` của Target Group ở trạng thái healthy.
- Audit log ghi IP người dùng, không phải IP của CloudFront hay ALB.

## 9. Khi nào xem lại

- Nhóm có tên miền riêng (có thể gắn ACM vào ALB, hoặc vào CloudFront với domain riêng).
- Chi phí cố định của ALB không còn chấp nhận được (cân nhắc cấu hình khác cho môi trường demo).
- AWS mở lại App Runner cho tài khoản, hoặc có dịch vụ container managed rẻ hơn phù hợp.
