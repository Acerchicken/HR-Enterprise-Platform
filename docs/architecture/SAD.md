# Software Architecture Document (SAD) – HRHelper (HR Enterprise Platform)

Tài liệu Kiến trúc Phần mềm (SAD) giải thích **hệ thống được xây dựng như thế nào**, sử dụng [SRS](../requirements/SRS.md) làm đầu vào theo chuẩn ISO/IEC/IEEE 42010. Bộ tài liệu SAD gồm file mục lục này (kèm danh sách các quyết định kiến trúc – ADR) và hai phần chính, mỗi phần tiếp cận từ một góc nhìn khác nhau:

| Tài liệu | Nội dung chính | Đối tượng đọc |
|---|---|---|
| [SAD phần 1 – Kiến trúc hệ thống](SAD-1-system-architecture.md) | Trình bày **Phần I – Tổng quan** (không phụ thuộc công cụ) và **Phần II – Hiện tại** (chi tiết công cụ, framework, phiên bản cho môi trường local và cloud). Tài liệu làm rõ hệ thống gồm những khối thực thi nào, giao tiếp với hệ thống bên ngoài nào, triển khai ở đâu, cùng các thiết kế về mạng, bảo mật hạ tầng, độ sẵn sàng, khả năng phục hồi, giám sát, CI/CD và chi phí. | Kỹ sư vận hành (Ops), kỹ sư Cloud, người đánh giá yêu cầu phi chức năng (NFR) |
| [SAD phần 2 – Kiến trúc phần mềm](SAD-2-software-architecture.md) | Đi sâu vào cấu trúc bên trong của API, worker và ứng dụng web: tổ chức mã nguồn, các module và sự phụ thuộc, luồng xử lý request, luồng dữ liệu, các pattern đảm bảo nghiệp vụ, thiết kế API, frontend, kiểm thử và hướng mở rộng. | Lập trình viên, người review code |
| [Phụ lục – Database schema](database-schema.md) | Cung cấp sơ đồ ERD cho từng schema PostgreSQL; mô tả chi tiết các bảng, cột, kiểu dữ liệu, khóa chính, khóa ngoại, ràng buộc unique, index, các tham chiếu logic chéo giữa các schema và lịch sử migration. | Lập trình viên, người viết migration, người review code |
| [Phụ lục – Hợp đồng event và queue](event-contract.md) | Quy định chi tiết về các event nghiệp vụ (nghỉ phép, hồ sơ, tài khoản, tài liệu) phát qua outbox: tên event, cấu trúc payload, cấu hình exchange/queue (RabbitMQ, SQS), cơ chế đảm bảo giao nhận, chống xử lý trùng lặp và quy tắc thay đổi hợp đồng. | Lập trình viên API & worker, kỹ sư Cloud |

```mermaid
flowchart LR
  brd[BRD<br/>yêu cầu nghiệp vụ] --> srs[SRS<br/>FR, NFR, truy vết]
  srs --> sys[Kiến trúc hệ thống<br/>khối, hạ tầng, NFR]
  sys --> sw[Kiến trúc phần mềm<br/>module, code, pattern]
  adr[ADR-00 → ADR-19<br/>quyết định] --> sys
  adr --> sw
```

Tài liệu liên quan: [BRD](../business/BRD.md) · [SRS](../requirements/SRS.md) · [ma trận phân quyền](../security/access-control-matrix.md) ·
[quy ước code](../CONVENTIONS.md) · [API](../openapi.yaml) · [danh sách ADR](adr/README.md).

## Quyết định kiến trúc (ADR)

Mỗi ADR là một file riêng nằm trong thư mục [`adr/`](adr/README.md); mẫu tài liệu, các trạng thái và quy tắc viết ADR đều được mô tả chi tiết tại đó.

| ADR | Quyết định | Góc nhìn | Trạng thái | File |
|---|---|---|---|---|
| ADR-00 | Sử dụng các dịch vụ quản lý (managed services) cho cơ sở dữ liệu, lưu trữ file và đăng nhập | Hệ thống | Đã chấp nhận | [ADR-00-managed-services.md](adr/ADR-00-managed-services.md) |
| ADR-01 | Áp dụng kiến trúc Modular Monolith cho phần mềm lõi | Phần mềm | Đã chấp nhận | [ADR-01-modular-monolith.md](adr/ADR-01-modular-monolith.md) |
| ADR-02 | Chọn PostgreSQL làm hệ quản trị cơ sở dữ liệu chính | Cả hai | Đã chấp nhận | [ADR-02-postgresql.md](adr/ADR-02-postgresql.md) |
| ADR-03 | Xử lý workflow đồng bộ và gửi thông báo bất đồng bộ qua cơ chế outbox + queue | Cả hai | Đã chấp nhận | [ADR-03-sync-workflow-async-notification.md](adr/ADR-03-sync-workflow-async-notification.md) |
| ADR-04 | Lựa chọn bộ công nghệ: NestJS + React + PostgreSQL + Keycloak | Phần mềm | Đã chấp nhận | [ADR-04-tech-stack.md](adr/ADR-04-tech-stack.md) |
| ADR-05 | Xác định phạm vi tính năng cho phiên bản MVP | Nghiệp vụ | Đã chấp nhận | [ADR-05-mvp-scope.md](adr/ADR-05-mvp-scope.md) |
| ADR-06 | Đáp ứng độ sẵn sàng 99,5%, chạy 2 instance, thiết kế chịu tải 50 RPS và không dùng Kubernetes | Hệ thống | Đã chấp nhận | [ADR-06-availability-50-rps.md](adr/ADR-06-availability-50-rps.md) |
| ADR-07 | Không sử dụng Redis; áp dụng cache trong bộ nhớ (in-memory) | Phần mềm | Đã chấp nhận | [ADR-07-no-redis.md](adr/ADR-07-no-redis.md) |
| ADR-08 | Mã hóa các trường dữ liệu nhạy cảm ngay tại tầng ứng dụng | Phần mềm | Đã chấp nhận | [ADR-08-field-encryption.md](adr/ADR-08-field-encryption.md) |
| ADR-09 | Lưu audit log theo cơ chế chỉ ghi thêm (append-only) và khóa quyền sửa/xóa ở tầng database | Phần mềm | Đã chấp nhận | [ADR-09-append-only-audit.md](adr/ADR-09-append-only-audit.md) |
| ADR-10 | Suy diễn vai trò MANAGER tự động từ sơ đồ tổ chức | Phần mềm | Đã chấp nhận | [ADR-10-manager-role-derived.md](adr/ADR-10-manager-role-derived.md) |
| ADR-11 | Điều chỉnh cách phân chia vai trò trong hệ thống | Dự án | Đã chấp nhận | [ADR-11-role-adjustment.md](adr/ADR-11-role-adjustment.md) |
| ADR-12 | Chọn nhà cung cấp cloud là AWS (riêng phần App Runner được thay thế bởi [ADR-19](adr/ADR-19-api-compute-ecs-alb.md)) | Hệ thống | Đã chấp nhận | [ADR-12-cloud-provider.md](adr/ADR-12-cloud-provider.md) |
| ADR-13 | Kho tài liệu: tải lên trực tiếp lên storage, tải xuống qua API và lọc phạm vi truy cập trong truy vấn | Phần mềm | Đã chấp nhận | [ADR-13-document-storage.md](adr/ADR-13-document-storage.md) |
| ADR-14 | Thiết kế cây đơn vị tổ chức có phân loại đơn vị và số cấp bậc linh hoạt | Nghiệp vụ | Đã chấp nhận | [ADR-14-org-unit-types.md](adr/ADR-14-org-unit-types.md) |
| ADR-15 | Tách Notification và Search (nay là Assistant) thành các service độc lập giao tiếp qua event | Cả hai | Đã chấp nhận | [ADR-15-service-extraction.md](adr/ADR-15-service-extraction.md) |
| ADR-16 | Trợ lý chính sách: kết hợp tìm kiếm full-text và pgvector, cho phép chọn mô hình LLM qua adapter | Cả hai | Đã chấp nhận | [ADR-16-policy-assistant.md](adr/ADR-16-policy-assistant.md) |
| ADR-17 | Xác thực đăng nhập, MFA và vòng đời tài khoản qua IdP quản lý sẵn (Keycloak ở local, Cognito ở staging) | Cả hai | Đã chấp nhận | [ADR-17-authentication.md](adr/ADR-17-authentication.md) |
| ADR-18 | Phân quyền: kiểm tra RBAC ở controller, kiểm tra phạm vi dữ liệu ở service và lấy vai trò HR/ADMIN từ database | Phần mềm | Đã chấp nhận | [ADR-18-authorization.md](adr/ADR-18-authorization.md) |
| ADR-19 | Triển khai API trên ECS Fargate + ALB phía sau CloudFront thay cho App Runner | Hệ thống | Đã chấp nhận | [ADR-19-api-compute-ecs-alb.md](adr/ADR-19-api-compute-ecs-alb.md) |
