# Quyết định kiến trúc (ADR)

> Thư mục này thuộc [SAD](../SAD.md). Mục lục bộ tài liệu nằm ở [`docs/README.md`](../../README.md).

ADR (Architecture Decision Record) là bản ghi của một quyết định kiến trúc quan trọng. Mỗi bản ghi gồm:
1. bối cảnh;
2. ràng buộc và yếu tố quyết định;
3. các phương án đã cân nhắc, mỗi phương án có ưu điểm và nhược điểm cụ thể cho dự án;
4. bảng so sánh theo tiêu chí, có căn cứ cho từng điểm;
5. phương án được chọn, lý do chọn so với từng phương án còn lại, và chi tiết;
6. hệ quả (tích cực, tiêu cực và đánh đổi);
7. rủi ro và cách giảm thiểu;
8. tiêu chí nghiệm thu;
9. khi nào xem lại.

Thư mục này giữ **mỗi ADR một file**, theo cách làm của Michael Nygard và mẫu MADR.

## Danh sách

| ADR | Quyết định | Góc nhìn | Trạng thái | Ngày quyết định | Người viết |
|---|---|---|---|---|---|
| [ADR-00](ADR-00-managed-services.md) | Dùng managed services cho database, storage và identity | Hệ thống | Đã chấp nhận | 12/10/2026 | TV1 (Dương) |
| [ADR-01](ADR-01-modular-monolith.md) | Modular monolith thay vì microservices | Phần mềm | Đã chấp nhận | 19/10/2026 | TV1 (Dương) |
| [ADR-02](ADR-02-postgresql.md) | PostgreSQL thay vì NoSQL | Cả hai | Đã chấp nhận | 19/10/2026 | TV2 (Thanh) |
| [ADR-03](ADR-03-sync-workflow-async-notification.md) | Workflow đồng bộ, thông báo và index bất đồng bộ | Cả hai | Đã chấp nhận | 19/10/2026 | TV1 (Dương) |
| [ADR-04](ADR-04-tech-stack.md) | Tech stack: NestJS + React + PostgreSQL + Keycloak | Phần mềm | Đã chấp nhận | 26/10/2026 | TV1 (Dương) |
| [ADR-05](ADR-05-mvp-scope.md) | Phạm vi MVP: một luồng nghiệp vụ nghỉ phép end-to-end | Nghiệp vụ | Đã chấp nhận | 5/10/2026 | Nhóm |
| [ADR-06](ADR-06-availability-50-rps.md) | Availability 99.5% và thiết kế cho 50 RPS (không dùng Kubernetes) | Hệ thống | Đã chấp nhận | 12/10/2026 | Nhóm |
| [ADR-07](ADR-07-no-redis.md) | Không dùng Redis ở MVP | Phần mềm | Đã chấp nhận | 19/10/2026 | TV3 (Bảo) |
| [ADR-08](ADR-08-field-encryption.md) | Mã hóa trường nhạy cảm ở tầng ứng dụng | Phần mềm | Đã chấp nhận | 26/10/2026 | TV1 (Dương) |
| [ADR-09](ADR-09-append-only-audit.md) | Audit log append-only khóa ở mức database | Phần mềm | Đã chấp nhận | 26/10/2026 | TV1 (Dương) |
| [ADR-10](ADR-10-manager-role-derived.md) | Role MANAGER suy ra từ sơ đồ tổ chức | Phần mềm | Đã chấp nhận | 26/10/2026 | TV1 (Dương) |
| [ADR-11](ADR-11-role-adjustment.md) | Điều chỉnh phân vai cho giai đoạn code | Dự án | Đã chấp nhận | 26/10/2026 | TV1 (Dương) |
| [ADR-12](ADR-12-cloud-provider.md) | Chọn cloud provider | Hệ thống | Đã chấp nhận | 8/11/2026 (PR #52) | TV3 (Bảo) |
| [ADR-13](ADR-13-document-storage.md) | Kho tài liệu: tải lên trực tiếp, tải xuống qua API, lọc phạm vi trong truy vấn | Phần mềm | Đã chấp nhận | 12/11/2026 | TV1 (Dương) |
| [ADR-14](ADR-14-org-unit-types.md) | Cây đơn vị tổ chức có loại đơn vị (Công ty, Trung tâm, Phòng, Nhóm), số cấp linh hoạt | Nghiệp vụ | Đã chấp nhận | 15/11/2026 (PR #83) | TV1 (Dương) |
| [ADR-15](ADR-15-service-extraction.md) | Tách Notification và Search (nay là Assistant, [ADR-16](ADR-16-policy-assistant.md)) thành service riêng qua event, lõi vẫn là modular monolith | Cả hai | Đã chấp nhận | 16/11/2026 (PR #92) | TV1 (Dương) |
| [ADR-16](ADR-16-policy-assistant.md) | Trợ lý chính sách: truy hồi lai full-text và pgvector trong PostgreSQL; ADMIN chọn nhà cung cấp LLM (Claude, Gemini, DeepSeek) trong ứng dụng qua adapter | Cả hai | Đã chấp nhận | 23/11/2026 (PR #128) | TV1 (Dương) |
| [ADR-17](ADR-17-authentication.md) | Đăng nhập, MFA, quên mật khẩu, vòng đời tài khoản qua identity provider managed (Keycloak local, Cognito staging) | Cả hai | Đã chấp nhận | 18/11/2026 (PR #99) | TV1 (Dương) |
| [ADR-18](ADR-18-authorization.md) | Phân quyền: RBAC ở controller, kiểm theo dữ liệu ở service, vai trò HR/ADMIN lấy từ database và đồng bộ sang IdP | Phần mềm | Đã chấp nhận | 18/11/2026 (PR #100) | TV1 (Dương) |
| [ADR-19](ADR-19-api-compute-ecs-alb.md) | Tầng tính toán API: chuyển từ AWS App Runner sang Amazon ECS Fargate + ALB sau CloudFront | Hệ thống | Đã chấp nhận | 30/11/2026 (PR #165) | TV3 (Bảo) |

Số thứ tự không trùng với thứ tự thời gian. [ADR-00](ADR-00-managed-services.md) → [ADR-04](ADR-04-tech-stack.md) được đánh số ngay khi ra quyết định; [ADR-05](ADR-05-mvp-scope.md) → [ADR-11](ADR-11-role-adjustment.md) được ghi lại
sau theo cùng khung. ADR tiếp theo là **ADR-20**.

## Trạng thái

| Trạng thái | Nghĩa |
|---|---|
| Đề xuất | Đang viết hoặc đang review trên PR, chưa áp dụng |
| Đã chấp nhận | PR đã merge; code và tài liệu phải theo quyết định này |
| Bị thay thế bởi ADR-nn | Có quyết định mới thay thế; giữ file để biết vì sao từng chọn như vậy |
| Đã hủy | Không còn áp dụng và không có quyết định thay thế |

## Quy tắc

1. **Mỗi quyết định một file** `ADR-nn-ten-ngan.md`. Tên ngắn viết không dấu, nối bằng gạch ngang. Nội dung viết theo [mẫu](template.md).
2. **Mở PR riêng** cho mỗi ADR mới, trạng thái "Đề xuất". Khi PR được merge, đổi trạng thái thành "Đã chấp nhận" ngay trong PR đó,
   rồi thêm một dòng vào bảng ở trên.
3. **Không sửa nội dung một ADR đã chấp nhận.** Muốn đổi quyết định thì viết ADR mới. Ở ADR cũ, đổi trạng thái thành "Bị thay thế
   bởi ADR-nn" và thêm một dòng vào mục "Lịch sử thay đổi".
4. **Thay đổi nhỏ** không đổi lựa chọn (ví dụ lùi thời điểm, chỉnh tiêu chí nghiệm thu) thì ghi vào mục "Lịch sử thay đổi" kèm ngày
   và link tới nơi quyết định.
   Bổ sung phân tích (bối cảnh, ưu, nhược điểm, rủi ro) mà không đổi lựa chọn, điểm hay trạng thái cũng thuộc loại này. Ngày
   10/12/2026 các ADR được viết lại theo mẫu 9 mục ở trên theo cách này.
5. **Bảng tiêu chí** chấm điểm từ 1 đến 5, không dùng trọng số hay phần trăm.
6. **Báo cáo tuần** chỉ link tới file ADR, không chép nội dung.
