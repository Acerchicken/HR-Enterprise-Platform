# ADR-04 – Tech stack: NestJS + React + PostgreSQL + Keycloak

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 26/10/2026 |
| Thời điểm | Tuần 7 (19/10 – 26/10/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Phần mềm |
| ADR liên quan | [ADR-01](ADR-01-modular-monolith.md), [ADR-02](ADR-02-postgresql.md) |
| Nguồn gốc | Mục quyết định trong [tuần 7](../../progress/tuan-07/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

Kiến trúc đã chốt là modular monolith ([ADR-01](ADR-01-modular-monolith.md)) trên PostgreSQL ([ADR-02](ADR-02-postgresql.md)). Cần chọn framework backend (frontend đã
thống nhất dùng React), ORM và identity provider chạy local. Đăng nhập phải theo OIDC chuẩn để khi lên cloud thay bằng managed
identity provider ([ADR-00](ADR-00-managed-services.md)).

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Nhóm 4 người, còn 7 tuần.
- Frontend React.
- OIDC chuẩn, đổi IdP bằng cấu hình.

**Yếu tố quyết định:**

1. Cả 4 người đọc và review được code của nhau.
2. Framework hỗ trợ sẵn module, dependency injection, guard cho modular monolith.
3. Tốc độ phát triển.
4. Thư viện cho OIDC, ORM, migration, OpenAPI.
5. Thuận lợi cho phần AI (tuần 12).

## 3. Các phương án

### A. NestJS (TypeScript)

Framework Node.js có module, dependency injection, guard; frontend React cùng ngôn ngữ.

- **Ưu điểm:**
  - Một ngôn ngữ (TypeScript) cho cả frontend và backend: ai cũng review được cả hai phía, dùng chung kiểu dữ liệu.
  - `@Module`, DI, guard, interceptor khớp trực tiếp với modular monolith và phân quyền theo lớp.
  - Hệ sinh thái đủ: TypeORM (migration), `@nestjs/swagger` (OpenAPI), thư viện kiểm JWT/JWKS.
  - Chạy được trên Windows và Linux với cùng lệnh `npm`.
- **Nhược điểm:**
  - Kiểu chặt chẽ kém Java; lỗi kiểu có thể lọt ở chỗ dùng `any` hoặc dữ liệu từ ngoài.
  - Thư viện AI, xử lý tài liệu trên Node ít hơn Python.
  - Node một luồng: việc nặng CPU (trích PDF, embedding) phải đưa ra worker hoặc service riêng.

### B. Spring Boot (Java)

Framework enterprise, chặt chẽ; frontend React dùng ngôn ngữ khác.

- **Ưu điểm:**
  - Chặt chẽ, trưởng thành; Spring Security, Spring Data, Flyway rất đầy đủ.
  - Hỗ trợ module, DI, phân quyền tốt nhất trong ba phương án.
- **Nhược điểm:**
  - Hai ngôn ngữ (Java, TypeScript): thành viên làm frontend khó review backend và ngược lại.
  - Code nhiều thủ tục hơn, khởi động chậm hơn; tốc độ phát triển trong 7 tuần thấp hơn.
  - Image và RAM lớn hơn, tốn hơn trên container nhỏ.

### C. FastAPI (Python)

Gọn, nhanh viết; thuận cho AI; frontend React dùng ngôn ngữ khác.

- **Ưu điểm:**
  - Viết nhanh nhất; tự sinh OpenAPI.
  - Thư viện AI, xử lý tài liệu, embedding phong phú nhất.
- **Nhược điểm:**
  - Hai ngôn ngữ như B.
  - Không có sẵn cấu trúc module, DI, guard ở mức framework; phải tự đặt quy ước cho modular monolith.
  - Kiểu chỉ là gợi ý (type hint), không bắt lỗi lúc biên dịch.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Cả 4 người đọc và review được code của nhau (một ngôn ngữ cho FE + BE) | 5 | 2 | 2 | Chỉ A dùng chung TypeScript với React |
| Hỗ trợ sẵn cấu trúc module, DI, guard cho modular monolith | 5 | 5 | 3 | A, B có module và DI ở mức framework; C phải tự dựng |
| Tốc độ phát triển trong 7 tuần | 4 | 3 | 5 | C gọn nhất; B nhiều thủ tục nhất |
| Thư viện cho OIDC, ORM, migration, OpenAPI | 4 | 5 | 4 | B có hệ sinh thái Spring đầy đủ nhất |
| Thuận lợi cho phần AI (tuần 12) | 3 | 3 | 5 | Thư viện AI mạnh nhất ở Python |

## 5. Quyết định

**Phương án được chọn:** A, với TypeORM truy cập PostgreSQL và Keycloak làm identity provider khi chạy local.

**Lý do chọn:**

- So với B: B ngang hoặc hơn A ở cấu trúc và thư viện, nhưng hai ngôn ngữ làm nhóm 4 người khó review chéo; tốc độ phát triển thấp hơn.
- So với C: C hơn ở tốc độ và AI, nhưng thiếu cấu trúc module, DI, guard mà modular monolith và phân quyền nhiều lớp cần. Phần AI
  chủ yếu là gọi LLM API qua HTTP, làm được bằng TypeScript.
- Keycloak cho local vì là IdP OIDC đầy đủ chạy bằng Docker; lên cloud đổi sang IdP managed bằng biến môi trường.

## 6. Hệ quả

**Tích cực:**

- Cùng ngôn ngữ ở cả hai phía; review chéo dễ.
- Guard, decorator của NestJS là nền cho phân quyền nhiều lớp ([ADR-18](ADR-18-authorization.md)).
- Đổi IdP chỉ bằng cấu hình OIDC ([ADR-17](ADR-17-authentication.md)).

**Tiêu cực và đánh đổi:**

- TypeScript chặt chẽ kém Java ở quy mô rất lớn.
- Phần AI gọi LLM API qua HTTP thay vì dùng thư viện Python.
- Keycloak tốn khoảng 500 MB RAM khi chạy local.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Phần AI cần thư viện chỉ có ở Python | Trung bình | Trung bình | Tách AI assistant thành service riêng (ứng viên tách theo [ADR-01](ADR-01-modular-monolith.md)) |
| Việc nặng CPU làm chậm event loop của API | Trung bình | Trung bình | Đưa vào worker hoặc service riêng |
| Máy thành viên thiếu RAM khi chạy đủ stack local | Trung bình | Thấp | Docker compose theo profile, chỉ bật phần cần |

## 8. Tiêu chí nghiệm thu

- Mọi thành viên clone repo và chạy được hệ thống trong dưới 15 phút theo hướng dẫn.
- Việc đổi từ Keycloak local sang managed identity provider chỉ cần đổi biến môi trường `OIDC_ISSUER`, `OIDC_JWKS_URI`.
- `npm run lint` chạy được trên cả Windows và Linux.

## 9. Khi nào xem lại

- Phần AI cần thư viện chỉ có ở Python: tách AI assistant thành service Python riêng (đã là ứng viên tách theo [ADR-01](ADR-01-modular-monolith.md)).
