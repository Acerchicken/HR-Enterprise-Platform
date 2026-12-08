# Tài liệu theo tính năng (UC1 → UC8)

> Mục lục bộ tài liệu nằm ở [`docs/README.md`](../README.md). Yêu cầu gốc nằm ở [SRS](../requirements/SRS.md) mục 4 (FR) và mục 6 (NFR).

Mỗi tính năng (use case) có một thư mục gồm 4 file; mỗi file trả lời một câu hỏi mà người làm cần biết trước khi code:

| File | Trả lời câu hỏi | Ai viết, ai giữ | Ai đọc |
|---|---|---|---|
| `requirements.md` | **Làm gì, thế nào là xong?** User story, tiêu chí chấp nhận `AC-x.y.z` dạng Giả sử / Khi / Thì, NFR liên quan, việc còn lại | TV2 (nghiệp vụ) | Mọi người, trước khi mở nhánh |
| `spec.md` | **Diễn ra thế nào?** Tác nhân, điều kiện, luồng chính, luồng thay thế, ngoại lệ, dữ liệu vào, màn hình, API | TV2, TV1 | TV1 khi code, TV4 khi viết ca kiểm thử |
| `deploy.md` | **Đưa lên môi trường thế nào?** Thành phần, migration, biến môi trường, hạ tầng local và staging, kiểm tra sau deploy, rollback | TV3 (hạ tầng), TV1 | TV3, người deploy |
| `test.md` | **Kiểm thử ra sao?** Mức kiểm thử, test tự động đã có, bảng phủ tiêu chí AC, dữ liệu và tài khoản, cách chạy, ca còn thiếu | TV4 | TV4, người review PR |

Nhóm làm theo cách spec-driven (giống spec-kit, Kiro): requirements → spec → code → test, và mỗi bước dẫn chiếu mã của bước trước
(`FR-x.y` → `AC-x.y.z` → ca kiểm thử). Business rule **không chép lại** ở đây mà link tới
[`leave-rules.md`](../business/leave-rules.md) (`BR-nn`), [`document-rules.md`](../business/document-rules.md) (`DR-nn`),
[ma trận phân quyền](../security/access-control-matrix.md) và [ADR](../architecture/adr/README.md).

## UC ở đây là nhóm tính năng

Mỗi `UCn` là một **nhóm tính năng** (epic) gắn với một miền nghiệp vụ và một module backend, không phải một use case theo
nghĩa hẹp của UML. Bên trong, mỗi luồng ở mục 4 của `spec.md` là một use case theo mục tiêu của một người dùng (ví dụ UC1 có
xem hồ sơ, gửi yêu cầu sửa, tải file, HR duyệt yêu cầu, HR tạo và sửa hồ sơ). Vì vậy các UC không đều nhau về số FR; nhóm chia theo
miền nghiệp vụ và không cố chia cho đều. Quyết định ngày 14/11/2026 là giữ 7 nhóm và giữ mã; mở rộng UC2 (chức danh, điều chuyển, quá trình
công tác, trưởng/phó phòng); UC6 là "Tra cứu chung và trợ lý", danh bạ vẫn thuộc UC2, kho tài liệu vẫn thuộc UC5. Cùng ngày, nhóm sửa lại:
ô tìm kiếm trên nav bar chỉ tìm đồng nghiệp; tìm tài liệu và trợ lý AI nằm ở trang riêng "Tra cứu tài liệu". Ngày 17/11/2026, nhóm thêm
UC8 "Đăng nhập và tài khoản" ([ADR-17](../architecture/adr/ADR-17-authentication.md)); yêu cầu bảo mật dùng chung vẫn là NFR-5.
Ngày 22/11/2026, nhóm thu gọn UC6 và đổi tên thành "Trợ lý chính sách"; UC6 chỉ còn hỏi đáp AI và cấu hình nhà cung cấp AI.

## Danh sách

| Tính năng | Yêu cầu | Đặc tả | Deploy | Kiểm thử | FR | Trạng thái (13/11) |
|---|---|---|---|---|---|---|
| UC1 – Hồ sơ nhân viên | [requirements](UC1-employee-profile/requirements.md) | [spec](UC1-employee-profile/spec.md) | [deploy](UC1-employee-profile/deploy.md) | [test](UC1-employee-profile/test.md) | FR-1.1 → 1.6 | Đã có FR-1.1 → FR-1.14 (#80, #84 → #90); còn bucket staging, cảnh báo 429 (TV3) |
| UC2 – Thông tin tổ chức | [requirements](UC2-organization/requirements.md) | [spec](UC2-organization/spec.md) | [deploy](UC2-organization/deploy.md) | [test](UC2-organization/test.md) | FR-2.1 → 2.9 | Đã có; quản lý phòng ban chưa có giao diện |
| UC3 – Tạo đơn nghỉ | [requirements](UC3-create-leave-request/requirements.md) | [spec](UC3-create-leave-request/spec.md) | [deploy](UC3-create-leave-request/deploy.md) | [test](UC3-create-leave-request/test.md) | FR-3.1 → 3.7 | Đã có; tạo đơn hộ chưa có |
| UC4 – Duyệt đơn nghỉ | [requirements](UC4-approve-leave-request/requirements.md) | [spec](UC4-approve-leave-request/spec.md) | [deploy](UC4-approve-leave-request/deploy.md) | [test](UC4-approve-leave-request/test.md) | FR-4.1 → 4.8 | Đã có; người duyệt thay, email chung, ẩn lý do ốm chưa có |
| UC5 – Kho tài liệu | [requirements](UC5-document-repository/requirements.md) | [spec](UC5-document-repository/spec.md) | [deploy](UC5-document-repository/deploy.md) | [test](UC5-document-repository/test.md) | FR-5.1 → 5.3 | Đã có API; chưa có giao diện; staging chưa có bucket |
| UC6 – Trợ lý chính sách | [requirements](UC6-policy-assistant/requirements.md) | [spec](UC6-policy-assistant/spec.md) | [deploy](UC6-policy-assistant/deploy.md) | [test](UC6-policy-assistant/test.md) | FR-6.3, 6.4 | Chưa có (tuần 12, [ADR-16](../architecture/adr/ADR-16-policy-assistant.md)); FR-6.1 chuyển về UC2, FR-6.2 bỏ (22/11) |
| UC7 – Lịch sử thao tác | [requirements](UC7-audit-log/requirements.md) | [spec](UC7-audit-log/spec.md) | [deploy](UC7-audit-log/deploy.md) | [test](UC7-audit-log/test.md) | FR-7.1 → 7.3 | Đã code (`feat/audit-ui`, 23/11); còn audit đăng nhập (AC-7.4.1) |
| UC8 – Đăng nhập và tài khoản (thêm 17/11) | [requirements](UC8-authentication/requirements.md) | [spec](UC8-authentication/spec.md) | [deploy](UC8-authentication/deploy.md) | [test](UC8-authentication/test.md) | FR-8.1 → 8.7 | Đăng nhập local đã có; thiết kế đủ (sơ đồ luồng, bản vẽ, API) 18/11; code tuần 11 theo 3 nhánh `feat/uc8-*` |

Lịch làm phần còn lại nằm ở [kế hoạch hoàn thành từng chức năng](../progress/ke-hoach-tong.md#7-kế-hoạch-hoàn-thành-từng-chức-năng-tuần-10--13).

Phần giao diện dùng chung (nav bar, trang chủ, popup hồ sơ, màu, cách báo lỗi, tải dữ liệu theo nhu cầu) nằm ở
[`frontend.md`](frontend.md); mục 9 của từng `spec.md` chỉ mô tả màn hình riêng của tính năng và dẫn về file đó.

## Làm một tính năng theo tài liệu này

1. **Trước khi mở nhánh:** đọc `requirements.md` và chọn các `AC` sẽ làm. Với tiêu chí còn ghi *(chưa chốt)*, TV2 chốt trước.
2. **Khi code:** làm theo luồng và ngoại lệ trong `spec.md`. Nếu thấy đặc tả sai hoặc thiếu thì sửa đặc tả trong cùng PR.
3. **Mô tả PR:** ghi rõ tính năng và mã AC đã làm, ví dụ "UC4: AC-4.3.1 → AC-4.3.4" (mục "Mục đích" của PR template).
4. **Trong cùng PR:**
   - bỏ dấu *(chưa có)* ở các AC đã đạt, cập nhật dòng ở mục "Việc còn lại";
   - cập nhật mục 12 "Hiện trạng" của `spec.md`, cột trạng thái FR trong SRS;
   - thêm migration, biến môi trường, hạ tầng mới vào `deploy.md` (và [`configuration.md`](../development/configuration.md));
   - thêm test tự động vào bảng phủ tiêu chí của `test.md`.
5. **Xong khi:** mọi AC trong phạm vi PR có test tự động hoặc ca kiểm thử tay đã chạy (ghi ngày, môi trường, commit), CI xanh,
   và tính năng chạy được theo `deploy.md` ở local.

## Chung cho mọi tính năng

### Môi trường

| Môi trường | Cách chạy | Ghi chú |
|---|---|---|
| Local | `docker compose up -d --build` ở gốc repo: PostgreSQL, Keycloak (8080), RabbitMQ, Mailpit (8025), API (3000), worker, seed, web (5173) | Image API tự chạy migration trước khi khởi động (`backend/Dockerfile`). Seed sinh ~2.000 nhân viên |
| Staging (AWS, tuần 12–13) | Workflow **Deploy Staging** (chạy tay): build image theo commit SHA, chạy migration bằng task ECS, cập nhật ECS (API, worker, notification, assistant), đồng bộ web lên S3 + CloudFront, kiểm `GET /api/v1/health` | Chi tiết, rollback, tắt staging: [`infra/README.md`](../../infra/README.md) mục 5 |

Danh sách biến môi trường đầy đủ nằm ở [`configuration.md`](../development/configuration.md). Cách rollback chung là chạy lại Deploy Staging với
`IMAGE_TAG` của commit trước; nếu migration lỗi thì chạy task `migration:revert`.

### Kiểm thử

| Mức | Chạy ở đâu | Lệnh |
|---|---|---|
| Unit test | CI trên mọi PR vào `dev`, `main` | `cd backend && npm test` |
| e2e (API với DB thật) | Local; CI job `Backend (E2E & OpenAPI)` trên mọi PR vào `dev`, `main` (từ 25/11, Postgres pgvector, `AUTH_MODE=dev`, kho tài liệu giả trong bộ nhớ) | `cd backend && npm run test:e2e` sau khi đã migrate và seed |
| Đặc tả OpenAPI khớp code | Cùng job CI trên: chạy `npm run openapi` rồi `git diff --exit-code docs/openapi.yaml` | `cd backend && npm run openapi`, commit `docs/openapi.yaml` cùng PR đổi API |
| Ca kiểm thử tay | Local, staging | Theo `test.md` của từng tính năng; kết quả ghi vào `test-report-tuan-NN.md` |

Tài khoản mẫu (Keycloak, realm `hr`): `employee@hr.local`, `manager@hr.local`, `hr@hr.local`, `admin@hr.local`. Để chạy không
cần Keycloak, dùng `AUTH_MODE=dev` và token `Bearer dev:<email>` (bị chặn khi `NODE_ENV=production`).

## Quy ước

- **Mẫu:** [spec-template.md](spec-template.md), [requirements-template.md](requirements-template.md),
  [deploy-template.md](deploy-template.md), [test-template.md](test-template.md).
- **Mã:**
  - `US-x.n` là user story; `AC-x.y.z` là tiêu chí chấp nhận của `FR-x.y`.
  - Trong `spec.md`, luồng chính đánh số `1, 2, 3…`; luồng thay thế đánh số `A1, A2…` (ghi rõ rẽ ra từ bước nào); ngoại lệ đánh số `E1, E2…` kèm mã HTTP
    và `code` theo [`error-codes.md`](../development/error-codes.md).
- **Đường dẫn API** được viết lược bỏ tiền tố `/api/v1`.
- **Trạng thái** phản ánh nhánh `dev` ngày 13/11/2026. Người merge code làm đổi hành vi phải cập nhật trong cùng PR.
- **Giao diện và sơ đồ luồng trong spec:** mỗi luồng ở mục 4 (và nhóm luồng thay thế ở cuối mục 5) có khối "Giao diện và sơ
  đồ luồng": ảnh màn hình từ `mockups/`, ảnh sơ đồ từ `flows/`, link chạy từng bước `flows/flows.html#fN`. Mục 9 giữ bảng mục
  lục. Khi đổi luồng, người làm sửa `FLOWS` trong `flows.html` rồi chạy lại `render.js` hoặc `render.ps1`.

## Rà ngoại lệ

Mục 6 của mỗi spec được rà theo các nhóm dưới đây. Mỗi ngoại lệ có mã HTTP, câu báo lỗi cố định và ít nhất một test. Ngoại lệ có
ba tác dụng: đủ ca để kiểm thử, chặn đường tấn công, và là hợp đồng với frontend (giao diện biết hiện gì, người dùng biết làm gì
tiếp). Chỉ ghi ca có thật, không thêm cho đủ số: ca nào cũng phải có code và test đi kèm.

| Nhóm | Câu hỏi | Ví dụ |
|---|---|---|
| Dữ liệu vào | Rỗng, quá dài, sai định dạng, ngày vô lý, trường lạ? | Ngày sinh tương lai, `from` sau `to` |
| Phân quyền | Sai vai trò, sai quan hệ, tự làm cho chính mình? | HR duyệt yêu cầu của mình, ADMIN tự cấp vai trò |
| Tranh chấp | Hai người, hai tab cùng sửa? | `version` cũ → 409, khóa dòng số dư |
| Gửi trùng | Bấm hai lần, retry, job chạy hai lần, event giao hai lần? | `Idempotency-Key`, `processed_event` |
| Vòng đời dữ liệu | Đối tượng đã nghỉ việc, ngừng hoạt động, ẩn, hết hạn? | Điều chuyển tới đơn vị đã ngừng |
| Toàn vẹn | Tạo vòng, mất gốc, vi phạm luật cây? | Quản lý là cấp dưới của chính mình |
| Hệ thống ngoài | IdP, S3, queue, email, LLM chậm hoặc lỗi? | Fallback, thử lại, DLQ; không mất dữ liệu |
| Bảo mật | Lộ dữ liệu qua lỗi, tên file, HTML, LIKE, redirect, prompt? | 404 thay 403, thoát ký tự LIKE |
| Hiệu năng và giới hạn | Truy vấn quá rộng, trang quá sâu, gọi quá nhiều? | 429 `Retry-After`, giới hạn khoảng ngày |
| Phiên (UC8) | Nhiều tab, token thu hồi, đồng hồ lệch? | Đăng xuất mọi tab |

Ngoại lệ chung cho mọi API (401, 403 tài khoản đã nghỉ việc, 400 trường lạ hoặc UUID sai, 413, 500 kèm `traceId`) được ghi một lần ở
[error-codes.md](../development/error-codes.md#lỗi-chung), không lặp lại ở từng spec. Ngoại lệ thêm khi rà được ghi ở mục 6.1 với cột
"Code" (Có, Cần kiểm, Chưa đạt, Đề xuất); test.md có ca cho từng mã.
