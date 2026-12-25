# SAD phần 2 – Kiến trúc phần mềm – HRHelper (HR Enterprise Platform)

Tài liệu này đi sâu vào cấu trúc **bên trong** các khối của hệ thống: cách tổ chức mã nguồn, phân chia module, luồng xử lý một request, tổ chức dữ liệu, các pattern đảm bảo tính đúng đắn của nghiệp vụ, giao diện web và chiến lược kiểm thử. Các thông tin về vị trí triển khai, hạ tầng mạng và vận hành được trình bày ở tài liệu [kiến trúc hệ thống](SAD-1-system-architecture.md).

Cập nhật: 10/12/2026 (tuần 13, sau khi hoàn thiện UC1 → UC8, notification service, assistant service, tracing và các đợt kiểm thử tải/sự cố). Nội dung bám sát mã nguồn trên nhánh `dev`.
Trạng thái: ✅ đã có trên `dev` · 🟡 đang review · ⬜ chưa thực hiện.

## 1. Kiểu kiến trúc

- **Modular monolith** ([ADR-01](adr/ADR-01-modular-monolith.md)): Toàn bộ lõi là một ứng dụng NestJS được chia thành các module theo miền nghiệp vụ; mỗi module sở hữu độc lập một schema PostgreSQL. Nhờ vậy, các thao tác cập nhật đơn nghỉ phép, số dư và ghi nhận audit đều nằm trong cùng một transaction cục bộ, giúp hệ thống không cần dùng đến saga hay transaction phân tán.
- **Ranh giới module chặt chẽ** để sẵn sàng tách thành service độc lập trong tương lai: một module không được inject trực tiếp repository của module khác, không tạo khóa ngoại chéo schema và chỉ giao tiếp với module khác thông qua các service được `exports` ([CONVENTIONS mục 1](../CONVENTIONS.md#1-ranh-giới-module-quan-trọng-nhất)).
- **Đồng bộ cho nghiệp vụ chính, bất đồng bộ cho tác vụ phụ** ([ADR-03](adr/ADR-03-sync-workflow-async-notification.md)): Các thao tác như duyệt đơn sẽ trả kết quả ngay lập tức; trong khi đó, việc gửi email được đẩy qua bảng outbox → queue → notification service (`services/notification/`, [ADR-15](adr/ADR-15-service-extraction.md) bước 1).
- **Worker** chạy dưới dạng một process độc lập, tái sử dụng các module của API (dùng chung codebase và container image) nhưng không mở cổng HTTP.
- **Hai service tách riêng giao tiếp qua event** ([ADR-15](adr/ADR-15-service-extraction.md)): Bao gồm `services/notification/` (phụ trách gửi email) và `services/assistant/` (phụ trách đánh chỉ mục tài liệu và trả lời câu hỏi, [ADR-16](adr/ADR-16-policy-assistant.md)). Mỗi service có file `package.json`, container image, tài khoản DB và schema riêng biệt, đồng thời tuyệt đối không import mã nguồn từ `backend/` (được kiểm tra tự động qua CI). Phần lõi nghiệp vụ vẫn tập trung trong ứng dụng API.

## 2. Công nghệ sử dụng

| Lớp / Thành phần | Công nghệ | Vai trò trong hệ thống |
|---|---|---|
| Ngôn ngữ | TypeScript 5 (cho cả backend và frontend) | Thống nhất một ngôn ngữ xuyên suốt toàn bộ hệ thống ([ADR-04](adr/ADR-04-tech-stack.md)). |
| Backend | NestJS 10, Express | Tổ chức module, dependency injection, guard, pipe và exception filter. |
| Truy cập dữ liệu | TypeORM 0.3, PostgreSQL 16 | Quản lý entity, chạy migration và điều phối transaction. |
| Xác thực | `jose` (xác thực JWT bằng JWKS) | Đóng vai trò OIDC resource server để kiểm tra tính hợp lệ của token. |
| Kiểm tra dữ liệu đầu vào | `class-validator`, `class-transformer` | Định nghĩa DTO và kiểm tra dữ liệu đầu vào tự động qua `ValidationPipe`. |
| Tài liệu API | `@nestjs/swagger` → `docs/openapi.yaml` | Tự động sinh đặc tả OpenAPI từ mã nguồn thông qua lệnh `npm run openapi`. |
| Queue & Email | `amqplib` (RabbitMQ ở local), `@aws-sdk/client-sqs` (SQS trên AWS) chọn qua biến `QUEUE_DRIVER` tại `src/messaging/`. Gửi email dùng `nodemailer` (SMTP ở local) và `@aws-sdk/client-sesv2` (SES) trong notification service. | Dùng cho publisher outbox, worker và notification service. |
| Lưu trữ file | `@aws-sdk/client-s3` kết hợp presigned URL (S3 trên AWS, S3Mock ở local); `sharp` để cắt ảnh đại diện. | Phục vụ kho tài liệu (UC5) và quản lý file hồ sơ nhân viên (UC1). |
| Trợ lý chính sách (assistant service) | `pdfjs-dist`, `mammoth` (trích xuất văn bản từ PDF, DOCX); `@huggingface/transformers` (tạo vector bằng EmbeddingGemma); `pgvector` + tìm kiếm full-text trên PostgreSQL; các adapter LLM (`@anthropic-ai/sdk`, API Gemini, DeepSeek). | Phục vụ tính năng trợ lý hỏi đáp chính sách (UC6, [ADR-16](adr/ADR-16-policy-assistant.md)). |
| Truy vết phân tán | OpenTelemetry SDK (tích hợp cho HTTP, Express, NestJS, `pg`, undici); thông tin `traceparent` được lưu tại `leave.outbox.trace_context` và đính kèm theo message. | Thực hiện [ADR-15](adr/ADR-15-service-extraction.md) bước 4; gửi trace về Jaeger ở local và X-Ray ở staging. |
| Frontend | React 18, React Router 6, Vite 5 | Xây dựng ứng dụng web một trang (SPA). |
| Đăng nhập trên web | `oidc-client-ts` | Thực hiện luồng xác thực Authorization Code + PKCE. |
| Kiểm thử | Jest, Supertest | Viết và chạy unit test cũng như kiểm thử E2E với cơ sở dữ liệu thật. |

## 3. Cấu trúc code

```
backend/src/
├── main.ts, bootstrap.ts      khởi động API; cấu hình chung (prefix, CORS, pipe, filter, Swagger)
├── app.module.ts              ghép các module
├── health.controller.ts       endpoint /api/v1/health (trạng thái + version)
├── export-openapi.ts          sinh đặc tả docs/openapi.yaml từ code
├── config/                    đọc biến môi trường (12-factor), kiểm tra cấu hình khi khởi động
├── common/                    lỗi chuẩn, traceId, phân trang, cache TTL, mã hóa trường (FieldCrypto), rate-limit/
├── database/                  data-source, migrations/, seed.ts
├── messaging/                 EventBus, driver RabbitMQ/SQS, routing key, ghi outbox (writeOutbox)
├── tracing/                   OpenTelemetry
├── modules/
│   ├── identity/              guard, kiểm token, map tài khoản ↔ nhân viên, role, quản trị vai trò, tài khoản (UC8), idp-admin/
│   ├── employee/              hồ sơ, mục hồ sơ, yêu cầu cập nhật, file hồ sơ, điều chuyển, danh bạ
│   ├── organization/          đơn vị (loại, trưởng, phó), chức danh, cây tổ chức
│   ├── audit/                 ghi và tra cứu audit
│   ├── leave/                 đơn nghỉ, số dư, ngày lễ, duyệt thay, state machine, business rule, job, outbox/
│   ├── document/              kho tài liệu (UC5), object storage, event tài liệu
│   └── assistant/             BFF của trợ lý (UC6): tính phạm vi người hỏi, gọi assistant service; cấu hình nhà cung cấp AI
└── worker/                    process worker: đồng bộ tài khoản sang IdP (queue identity.sync); job điều chuyển, nghỉ phép
backend/test/                  e2e test

services/
├── notification/src/          nhận event (messaging/), mẫu email (templates.ts), gửi & thử lại SMTP/SES (mail/), chống trùng
└── assistant/src/             messaging/, ingest/ (trích text, chia đoạn, embedding), rag/ (truy hồi lai), llm/ (adapter), answer/, guardrails/, cli/

frontend/src/
├── main.tsx, App.tsx          router, phân tách đã/chưa đăng nhập
├── auth/                      oidc-client-ts, giữ token, IdleGuard, RequireRole
├── api/                       client gọi REST, hook useApi, kiểu dữ liệu
├── components/                Layout (menu theo vai trò), ShellProvider, ErrorBox
├── profile/                   popup hồ sơ theo mục (ProfilePanel, SectionPage, RowSectionPage, FilesSectionPage, ComputedSectionPage)
└── pages/                     trang chủ, danh bạ, duyệt việc, hợp đồng sắp hết hạn, audit, employee/, org/, leave/, documents/, admin/
```

Cấu trúc chuẩn bên trong một module (ví dụ module `employee`) gồm: `*.entity.ts` (định nghĩa bảng), `*.dto.ts` (dữ liệu vào/ra kèm rule validate), `*-access.ts` hoặc `*-rules.ts` (các quy tắc nghiệp vụ viết dưới dạng hàm thuần có kèm file test `*.spec.ts`), `*.service.ts` (xử lý logic, quản lý transaction và gọi ghi audit), `*.controller.ts` (chỉ tiếp nhận request và điều hướng gọi service), và `*.module.ts` (khai báo module).

## 4. Danh mục module

| Module | Trách nhiệm chính | Schema · Bảng sở hữu | Thành phần cung cấp cho module khác | Phụ thuộc | Số lượng API |
|---|---|---|---|---|---|
| Identity | Cung cấp guard toàn cục, xác thực token, ánh xạ tài khoản với nhân viên, tổng hợp vai trò (lấy HR/ADMIN từ database theo [ADR-18](adr/ADR-18-authorization.md)), chặn tài khoản gắn với hồ sơ `TERMINATED` (trả mã 403); cho phép ADMIN cấp hoặc thu hồi vai trò (FR-8.7); cho phép HR xem trạng thái tài khoản và gửi lại lời mời (FR-8.6); phát event `identity.*` để worker đồng bộ sang IdP. | `iam`: `user_account`, `role_assignment` | `AuthGuard` (`APP_GUARD`), `@Roles`, `@CurrentUser` | Employee, Audit | 5 (riêng `GET /me` đặt tại controller Employee) |
| Employee | Quản lý hồ sơ theo từng mục (`summary`, API riêng cho từng mục, phân quyền chi tiết tới cả quản lý gián tiếp), luồng yêu cầu cập nhật và HR phê duyệt, các mục do HR quản lý, thông tin tự động tính toán, file hồ sơ, nhật ký thay đổi, danh bạ nhân viên, quy trình điều chuyển có ngày hiệu lực và quá trình công tác (UC2). | `employee`: `employee`, `employee_sensitive`, `profile_item`, `profile_change_request`, `profile_file`, `employment_assignment` | `EmployeeService` (`managerIdOf`, `directReportIds`, `namesOf`, `contactOf`, `hasDirectReports`, `placementOf`); `TransferService.applyDue` (dùng cho worker) | Organization, Audit, RateLimit | 31 (chia làm 3 controller: `EmployeeController`, `ProfileChangeController`, `ProfileFileController`) |
| Organization | Quản lý các đơn vị tổ chức có phân loại ([ADR-14](adr/ADR-14-org-unit-types.md)), gán trưởng/phó đơn vị, ngừng hoạt động đơn vị; quản lý danh mục chức danh, cây tổ chức và cache dữ liệu tham chiếu. | `org`: `department`, `department_deputy`, `position` | `OrganizationService` (`lookups`, `descendantIds`, `rolesOf`, `removeRolesOf`, `headRolesBrokenByMove`, `applyMove`) | Audit | 8 |
| Audit | Ghi nhận audit log ngay trong transaction của module gọi (tự động lấy `traceId` và IP từ ngữ cảnh request); hỗ trợ tra cứu log có lọc theo vai trò người xem (UC7 D1). | `audit`: `audit_log` (có trigger chặn sửa/xóa và index BRIN theo cột `at`) | `AuditService.record(entry, manager)` | – | 1 |
| Leave | Quản lý đơn nghỉ phép, số dư phép (bao gồm chuyển phép năm), ngày lễ, người duyệt thay, quy trình HR duyệt bổ sung, hủy đơn đã duyệt theo đề nghị, tính lại số ngày nghỉ theo lịch lễ và các tác vụ định kỳ; đồng thời quản lý bảng outbox dùng chung và publisher (tự động gắn email người nhận vào event qua `NotificationRecipients`). | `leave`: `leave_type`, `leave_balance`, `leave_request`, `leave_request_allocation`, `leave_request_history`, `approval_delegation`, `holiday`, `outbox` | `LeaveService`, `LeaveBalanceService`, `LeaveCalendar`, `LeaveJobsService` | Employee, Audit | 28 (2 controller: `LeaveController`, `TodoCountsController`) |
| Document | Quản lý kho tài liệu: tạo mới, quản lý phiên bản (tải lên qua presigned PUT và xác nhận hoàn tất), tải xuống qua API, lọc phạm vi xem trực tiếp trong SQL ([ADR-13](adr/ADR-13-document-storage.md)), ẩn/khôi phục tài liệu, tìm kiếm theo tiêu đề (FR-5.4); ghi event `document.*` vào outbox để assistant xử lý. | `document`: `document`, `document_scope`, `document_version` | `DocumentService` (cung cấp phạm vi tài liệu của người dùng cho trợ lý) | Employee, Organization, Audit | 12 |
| Assistant (BFF) | Tiếp nhận câu hỏi từ người dùng, tính toán phạm vi tài liệu được phép xem tại thời điểm hỏi rồi gọi nội bộ sang assistant service (`/internal/answers`); cho phép ADMIN cấu hình nhà cung cấp, model và API key (API key chỉ đi qua BFF chứ không lưu tại backend). | – (dữ liệu lưu tại schema `assistant` do assistant service quản lý) | – | Document, Audit | 5 |
| Worker (`IdentityWorker`, `TransferJob`, `LeaveJob`) | Tiếp nhận event tài khoản để đồng bộ sang IdP và chống xử lý trùng (riêng phần gửi email đã chuyển sang notification service từ 26/11); chạy định kỳ 5 phút/lần để áp dụng các quyết định điều chuyển tới ngày (`TransferJob`); chạy 5 phút/lần để hủy đơn của nhân viên đã nghỉ việc và nhắc duyệt đơn chờ (BR-17); chạy mỗi ngày một lần theo giờ Việt Nam để tính lại số dư phép năm và chuyển phép (`LeaveJob`, dùng khóa advisory để tránh chạy trùng giữa nhiều worker và đánh dấu ngày hoàn thành vào `processed_event`). | `notification`: `processed_event` | – | Employee, Leave, Identity (IdP admin) | – |
| Notification service (`services/notification/`, tách ngoài backend) | Tiếp nhận các event nghỉ phép và hồ sơ; gửi email thông báo chung theo danh sách người nhận đính kèm sẵn trong event (BR-15, NFR-5.18), riêng thông báo cho HR được gộp 1 email/giờ (AC-1.9.13); chống gửi trùng theo event và nhóm người nhận; tự động thử lại có giãn cách khi gặp lỗi (NFR-3.5). | `notification`: `processed_event` (chạy dưới user `notification_svc`) | – | Không phụ thuộc (chỉ nhận từ queue) | `GET /health` |
| Assistant service (`services/assistant/`, tách ngoài backend) | Tiếp nhận event tài liệu, đọc file từ storage, trích xuất văn bản, chia đoạn và tạo vector embedding; thực hiện truy hồi lai (full-text + vector) có lọc theo phạm vi; gọi LLM (timeout 10 giây, nếu lỗi sẽ trả về danh sách tài liệu); lưu trữ cấu hình nhà cung cấp và API key đã mã hóa. | `assistant`: `document`, `chunk`, `chunk_embedding`, `llm_config`, `processed_event` (chạy dưới user `assistant_svc`) | – | Không phụ thuộc (nhận từ queue và gọi HTTP nội bộ từ API) | `/internal/*`, `GET /health` |
| Common: `RateLimit` | Kiểm soát giới hạn tần suất gọi API theo từng người dùng (thông qua `RateLimitInterceptor` toàn cục, decorator `@RateLimit(nhóm)` và `RateLimitService.consume`). | `iam`: `rate_limit_counter` (lưu bộ đếm theo cửa sổ ngày) | `RateLimitService` | – | – |

Danh sách operation đầy đủ nằm ở [`openapi.yaml`](../openapi.yaml); quyền của từng API nằm ở [ma trận phân quyền](../security/access-control-matrix.md).

```mermaid
flowchart LR
  identity[Identity] --> employee[Employee]
  identity --> audit[Audit]
  employee --> org[Organization]
  employee --> audit
  org --> audit
  leave[Leave] --> employee
  leave --> audit
  doc[Document] --> employee
  doc --> org
  doc --> audit
  asst[Assistant BFF] --> doc
  asst --> audit
  worker[Worker] --> employee
  worker --> leave
  asst -. HTTP nội bộ .-> svcA[[assistant service]]
  doc -. event qua outbox .-> svcA
  leave -. event qua outbox .-> svcN[[notification service]]
```

Tổng quan các module chức năng chính, backend và các service tách riêng:

![Kiến trúc phần mềm HRHelper: backend modular monolith (API, worker), queue, service Notification và AI Assistant, PostgreSQL, object storage](images/software-architecture.svg)

Ảnh được sinh bằng [images/gen_software_architecture.py](images/gen_software_architecture.py); sửa sơ đồ thì sửa script rồi chạy lại.
Trong ảnh, **Policy Q&A** là module Assistant (BFF) ở `backend/src/modules/assistant`, còn **AI Assistant** là assistant service ở `services/assistant`.

Mũi tên liền là "gọi service được export", mũi tên đứt là ra ngoài process. Mọi module còn dùng `@Roles`, `@CurrentUser` của
Identity (sơ đồ không vẽ phần này). Sơ đồ không có vòng phụ thuộc; Audit không phụ thuộc module nào (khi tra cứu, tên người thực hiện được
đọc thẳng từ `employee.employee` bằng một câu SQL, không gọi module Employee).

## 5. Luồng xử lý một request

```mermaid
sequenceDiagram
  participant C as Client
  participant MW as TraceIdMiddleware + SecurityHeaders
  participant G as AuthGuard
  participant RL as RateLimitInterceptor
  participant TV as TokenVerifier
  participant ID as IdentityService
  participant P as ValidationPipe
  participant CT as Controller
  participant S as Service
  participant DB as PostgreSQL
  participant F as ApiErrorFilter

  C->>MW: HTTP /api/v1/...
  MW->>G: gắn traceId (header X-Trace-Id)
  G->>TV: kiểm chữ ký JWT (JWKS), issuer, client
  TV-->>G: subject, email (không đọc nhóm trong token, ADR-18)
  G->>ID: map tài khoản ↔ nhân viên, gom role (HR/ADMIN từ DB, MANAGER suy ra từ sơ đồ tổ chức), hồ sơ TERMINATED → 403
  G->>G: kiểm @Roles của endpoint (lớp 1)
  G->>RL: request đã xác thực
  RL->>RL: đếm nhóm global + nhóm của endpoint, vượt → 429 + Retry-After
  RL->>P: tiếp tục
  P->>CT: DTO hợp lệ (bỏ trường thừa thì 400, body > 64 KiB → 413)
  CT->>S: gọi service
  S->>DB: transaction: kiểm quyền theo dữ liệu (lớp 2), nghiệp vụ, audit, outbox
  S-->>C: 200/201
  Note over F: mọi lỗi → {code, message, traceId}
```

- **Phân quyền hai lớp:** `@Roles(...)` ở controller chặn sớm theo vai trò; điều kiện theo dữ liệu ("chỉ hồ sơ của mình",
  "chỉ quản lý trực tiếp", "đơn đang SUBMITTED") nằm trong service hoặc hàm thuần.
- **Lỗi thống nhất:** `ApiErrorFilter` trả `{ code, message, traceId }`; lỗi unique của database được đổi thành 409; lỗi 429 kèm header
  `Retry-After`.
- **Header bảo mật** (`SecurityHeadersMiddleware`): `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, CSP
  `default-src 'none'` (riêng Swagger nới cho script của nó), HSTS khi `NODE_ENV=production`.
- **Giới hạn tần suất** theo người dùng (NFR-5.21, UC1 FR-1.14): `global` 100/phút, `search` 20/phút, `assistant` 10/phút và 100/ngày, `assistant-config` 20/giờ (UC6, [ADR-16](adr/ADR-16-policy-assistant.md)), `profile-write` 30/phút
  và 300/ngày, `profile-upload` 10/giờ và 30/ngày, `avatar-upload` 5/ngày, `profile-download` 60/giờ, `sensitive-view` 100/giờ.
  Bộ đếm theo phút và giờ nằm trong bộ nhớ; bộ đếm theo ngày nằm ở `iam.rate_limit_counter`. Có thể đổi ngưỡng qua `RATE_LIMIT_OVERRIDES`.

## 6. Dữ liệu

- **Một PostgreSQL, mỗi module một schema** ([ADR-02](adr/ADR-02-postgresql.md)); foreign key chỉ trong cùng schema.
- **Migration** dùng TypeORM, `synchronize` luôn tắt; mỗi migration có `up` và `down`; migration đã merge thì không sửa lại. Hiện có 20 migration, từ
  `InitSchemas` (tuần 7) tới `OutboxTraceContext` (tuần 12); danh sách và nội dung từng cái ở
  [database-schema mục 11](database-schema.md#11-lịch-sử-migration). Assistant service dùng chung migration của backend cho
  schema `assistant`.
- **Mỗi service một DB user** chỉ có quyền trên schema của mình: `notification_svc`, `assistant_svc` ([ADR-15](adr/ADR-15-service-extraction.md)).
- **Mục hồ sơ một bảng chung** `employee.profile_item` (`data` jsonb + `sensitive_data` mã hóa, `version` từng dòng): mô tả
  từng mục (trường, kiểu, ai nhập, số dòng tối đa) nằm ở `profile-schema.ts`, mức xem ở `profile-sections.ts`. Khi thêm mục, nhóm không
  cần migration; đánh đổi là database không ràng buộc từng trường, nên nhóm bù bằng kiểm tra ở API và test.
- **File hồ sơ** ở bucket riêng `PROFILE_STORAGE_BUCKET` ([ADR-13](adr/ADR-13-document-storage.md) áp cho UC1): presigned PUT 10 phút, xác nhận kiểm dung lượng,
  magic number, SHA-256; ảnh đại diện cắt 512 × 512 và bỏ EXIF bằng `sharp`; khi xóa, hệ thống gắn tag `deleted=true` để lifecycle xử lý sau 30
  ngày.
- **Trường nhạy cảm** (CCCD, tài khoản, lương) nằm ở bảng riêng `employee_sensitive`, mã hóa AES-256-GCM bằng `FieldCrypto`
  trước khi ghi ([ADR-08](adr/ADR-08-field-encryption.md)); audit chỉ ghi tên trường.
- **Audit** là append-only: trigger chặn UPDATE/DELETE ([ADR-09](adr/ADR-09-append-only-audit.md)).
- **Số dư phép** có ràng buộc `used + pending <= entitled + carried_in` ở database, là chốt chặn cuối nếu code sai.
- **Mô hình dữ liệu chi tiết** (sơ đồ ERD từng schema, mô tả bảng, cột, khóa, index, tham chiếu chéo schema):
  [database-schema.md](database-schema.md). Bản thiết kế ban đầu ở tuần 6 nằm ở [TV2_Thanh](../progress/tuan-06/TV2_Thanh.md#2-data-model--data-ownership).

## 7. Pattern đảm bảo đúng nghiệp vụ

| Vấn đề cần giải quyết | Pattern áp dụng | Vị trí trong mã nguồn |
|---|---|---|
| Đảm bảo quy tắc chuyển trạng thái đơn nghỉ phép rõ ràng và dễ kiểm thử | **State machine** viết bằng hàm thuần: trả về các kết quả `changed` / `unchanged` / `forbidden` / `conflict`. | `leave-state-machine.ts` |
| Đóng gói các quy tắc nghiệp vụ (tính số dư, trùng lịch, ngày làm việc, nghỉ nửa ngày, quan hệ cha-con đơn vị) | **Hàm thuần (Pure functions)** đi kèm bộ unit test đầy đủ. | `leave-rules.ts`, `unit-rules.ts`, `transfer-rules.ts`, `employee-access.ts`, `profile-sections.ts`, `profile-schema.ts`, `profile-file-rules.ts`, `profile-computed.ts`, `employee-audit.ts`, `rate-limit-rules.ts` |
| Cho phép nhân viên tự sửa hồ sơ nhưng vẫn đảm bảo dữ liệu được kiểm duyệt | **Maker-checker**: nhân viên gửi yêu cầu cập nhật ở trạng thái `PENDING` → HR duyệt (có kiểm tra `baseVersion`) hoặc từ chối; luồng duyệt yêu cầu và luồng HR sửa trực tiếp dùng chung hàm `applyChange`. | `profile-change.service.ts` |
| Xử lý đồng nhất nhiều mục hồ sơ có cấu trúc tương tự nhau | **Schema-driven**: dùng một file cấu hình mô tả mục hồ sơ để tự động sinh logic kiểm tra dữ liệu, mã hóa, danh sách mục và form nhập liệu trên giao diện. | `profile-schema.ts`, `profile-sections.ts`, `RowSectionPage.tsx` |
| Chỉ tải dữ liệu cá nhân khi người dùng thực sự cần xem | **Tải theo nhu cầu (Lazy loading)**: trang hồ sơ chỉ gọi API `summary`; chi tiết từng mục chỉ tải khi bấm mở; dữ liệu nhạy cảm chỉ giải mã khi có tham số `reveal=true` và mỗi lần xem đều ghi audit log. | `employee.service.ts`, `ProfilePanel.tsx` |
| Ngăn chặn spam và hành vi thu thập dữ liệu hàng loạt (scraping) | **Rate limit** theo từng người dùng, áp dụng cửa sổ cố định và phân nhóm theo từng loại endpoint. | `common/rate-limit/` |
| Ghi audit log có giá trị truy vết nhưng không làm lộ dữ liệu cá nhân | **Audit theo nhóm trường**: các trường thông tin tổ chức ghi rõ `{ from, to }`, còn các trường thông tin cá nhân và nhạy cảm chỉ ghi tên trường đã thay đổi. | `employee-audit.ts` |
| Hỗ trợ thay đổi cơ cấu tổ chức có ngày hiệu lực (bao gồm cả ngày trong tương lai) | **Bảng lịch sử chỉ ghi thêm dòng** (`ACTIVE`, `SCHEDULED`, `CLOSED`…) kết hợp job áp dụng định kỳ sử dụng `FOR UPDATE SKIP LOCKED` và savepoint cho từng dòng, đồng thời kiểm tra lại quy tắc tại thời điểm áp dụng; API `PATCH` hồ sơ không cho phép sửa trực tiếp trường tổ chức. | `transfer.service.ts`, `worker/transfer-job.ts` |
| Đảm bảo thao tác tạo/duyệt đơn, cập nhật số dư, ghi lịch sử và audit luôn nhất quán | **Gom chung một transaction**, truyền `EntityManager` của transaction vào hàm `AuditService.record`. | `leave.service.ts`, `employee.service.ts` |
| Tránh tạo trùng đơn khi người dùng bấm gửi lại do lỗi mạng | **Idempotency-Key** kết hợp ràng buộc unique `(employee_id, idempotency_key)` trong database. | `POST /leave-requests`, `POST /employees/{id}/change-requests` |
| Xử lý xung đột khi có hai người cùng chỉnh sửa một bản ghi tại một thời điểm | **Optimistic locking** (bắt buộc truyền `version`, nếu lệch sẽ trả lỗi 409) kết hợp khóa dòng ở mức database khi xử lý. | Áp dụng cho đơn nghỉ phép, hồ sơ và từng dòng mục hồ sơ |
| Ngăn hai đơn gửi song song cùng vượt qua bước kiểm tra số dư phép | **Advisory lock** theo mã nhân viên ngay trong transaction tạo đơn. | `leave.service.ts` |
| Xử lý an toàn khi người dùng bấm duyệt hai lần liên tiếp | **Thao tác lặp không thay đổi trạng thái** (BR-11): state machine trả về `unchanged` trước khi thực hiện kiểm tra `version`. | State machine |
| Đảm bảo event không bị thất lạc khi message queue gặp sự cố | **Transactional outbox** (dùng chung một bảng `leave.outbox` cho mọi module) kết hợp cơ chế publisher confirm và truy vấn `FOR UPDATE SKIP LOCKED`. | `leave/outbox/`, `messaging/outbox.ts` |
| Cho phép các service tách riêng hoạt động mà không cần đọc trực tiếp database của lõi | **Event-carried state transfer**: bản thân mỗi event mang sẵn danh sách email người nhận và phạm vi tài liệu cần thiết. | `NotificationRecipients`, `document-events.ts` |
| Đảm bảo trợ lý chính sách không làm lộ tài liệu ngoài phạm vi khi nhân viên chuyển đơn vị | **BFF tính toán phạm vi ngay tại thời điểm hỏi**, sau đó assistant service lọc trực tiếp trong câu truy vấn mà không lưu bản sao cơ cấu tổ chức của nhân viên. | `modules/assistant/`, `services/assistant/src/rag/` |
| Chống xử lý trùng lặp khi queue giao cùng một event nhiều lần | **Consumer idempotent**: lưu lại ID các event đã xử lý (và từng nhóm người nhận đã gửi email). | `services/notification/src/handler.ts`, `worker/identity-worker.ts` |
| Tối ưu tốc độ đọc cho dữ liệu tham chiếu ít thay đổi | **Cache-aside** lưu trong bộ nhớ (in-memory) với thời gian sống 10 phút ([ADR-07](adr/ADR-07-no-redis.md)). | `common/ttl-cache.ts`, Organization |

Tên event, payload, exchange/queue và cách chống trùng được mô tả ở [hợp đồng event và queue](event-contract.md).

## 8. API

- API theo kiểu REST, dùng tiền tố `/api/v1`; tên tài nguyên ở số nhiều, viết kebab-case; hành động đặc biệt dùng POST, ví dụ `/leave-requests/{id}/approve`.
- Danh sách luôn được phân trang bằng `?page=&size=` (tối đa 100) và trả về `{ items, page, size, total }`.
- Hợp đồng API được sinh từ code ra [`openapi.yaml`](../openapi.yaml); Swagger nằm ở `/api/docs`.
- Quy ước đầy đủ nằm ở [CONVENTIONS mục 4](../CONVENTIONS.md#4-api).
- Lỗi trả về `{ code, message, traceId }`; danh sách mã lỗi và message theo module nằm ở [mã lỗi API](../development/error-codes.md).

## 9. Frontend

| Thành phần | Cách thức triển khai |
|---|---|
| Đăng nhập | Dùng `oidc-client-ts` thực hiện luồng Authorization Code + PKCE; lưu token trong `sessionStorage` và tự động gia hạn (silent renew). |
| Gọi API | Lớp `api/client.ts` tự động đính kèm Bearer token và chuẩn hóa lỗi trả về thành `ApiError` (có `traceId`); hook `useApi` quản lý đồng bộ các trạng thái loading, lỗi và tải lại dữ liệu. |
| Khung ứng dụng (App Shell) | Thanh điều hướng gồm logo, ô tìm kiếm **chỉ dành cho đồng nghiệp**, thông báo chuông và menu ảnh đại diện; trang chủ hiển thị các ô chức năng tương ứng theo vai trò; `ShellProvider` lưu giữ kết quả `GET /me` và thẻ xem nhanh ([frontend.md](../features/frontend.md)). |
| Điều hướng (Routing) | Sử dụng React Router; các popup hồ sơ đều có URL riêng (`/me/profile`, `/employees/:id`, `/employees/:id/:section`) dựng theo kỹ thuật route nền (`state.background`); khi người dùng truy cập thẳng bằng URL thì trang chủ sẽ hiển thị làm nền phía sau. |
| Hệ thống màn hình | Bao gồm popup hồ sơ phân theo nhóm (các trang con tự động dựng từ mô tả của API: dạng dòng, file, tự tính), thẻ xem nhanh, mục "Việc cần duyệt" (duyệt sửa hồ sơ, đơn nghỉ phép, HR duyệt bổ sung, đề nghị hủy đơn), danh sách hợp đồng sắp hết hạn, danh bạ, sơ đồ tổ chức và quản lý đơn vị, form quản lý hồ sơ cho HR; phân hệ nghỉ phép (tạo đơn, đơn của tôi, chờ duyệt, chi tiết, HR hoàn tất, người duyệt thay, ngày lễ); phân hệ tài liệu (danh sách, tìm kiếm, chi tiết, quản lý cho HR, khung hỏi trợ lý); phân hệ quản trị (phân quyền HR/ADMIN, cấu hình trợ lý) và tra cứu audit log. |
| Tải dữ liệu | Áp dụng tải theo nhu cầu: lưu cache `summary` trong 60 giây ở bộ nhớ; các giá trị nhạy cảm hiển thị qua `MaskedValue` và chỉ gọi API giải mã khi người dùng bấm biểu tượng con mắt. |
| Xử lý file | Thành phần `FileUpload` kiểm tra định dạng, dung lượng và tính mã băm SHA-256 ngay trên trình duyệt, sau đó tải thẳng (PUT) lên storage kèm thanh tiến độ; thao tác tải file xuống và lấy ảnh đại diện đi qua API có đính kèm token. |
| Giao diện & Trải nghiệm | Viết bằng CSS thuần với bộ biến màu chủ đạo cyan (xem mục 5.1 của `frontend.md`) và bộ icon `lucide-react`; khi gặp lỗi 429 (quá giới hạn tần suất), giao diện sẽ tự động khóa nút bấm cho đến khi hết thời gian `Retry-After`. |
| Thao tác ghi dữ liệu | Khóa nút bấm trong lúc đang gửi request để tránh bấm đúp, luôn gửi kèm `version` để chống xung đột; riêng thao tác tạo đơn sẽ giữ cố định một `Idempotency-Key` cho mỗi lần gửi. |
| Phân quyền hiển thị | Sử dụng `RequireRole` để chặn truy cập trực tiếp các route HR/ADMIN ở tầng giao diện và ẩn/hiện nút bấm nhằm cải thiện trải nghiệm; quyền hạn thực tế luôn được backend kiểm tra chặt chẽ. |

Form để HR tạo và sửa hồ sơ được dựng từ `employee-fields.ts`; các mục hồ sơ được dựng từ `fields` mà API trả về (`profile-schema.ts`), nên
khi thêm mục mới, nhóm không phải sửa giao diện.

## 10. Cấu hình và secret trong code

- Mọi cấu hình được đọc từ biến môi trường qua `loadConfig()` (12-factor) tại một chỗ duy nhất, có giá trị mặc định cho local.
  Danh sách từng biến, giá trị mặc định và giá trị staging nằm ở [biến môi trường](../development/configuration.md).
- `AUTH_MODE=dev` (token giả cho test) bị chặn khi `NODE_ENV=production`.
- Khi chạy production (`NODE_ENV=production`) mà thiếu secret hoặc dùng khóa dev, ứng dụng không khởi động (`assertValid`); TLS tới
  database được cấu hình qua `DB_SSL=off|require|verify`.
- Identity provider cấu hình được (Keycloak ở local, Cognito ở staging) qua claim client, issuer, JWKS; việc quản trị tài khoản đi qua
  `IDP_ADMIN_DRIVER` (`keycloak` | `cognito`).

## 11. Kiểm thử

| Loại kiểm thử | Phạm vi bao phủ | Số lượng (đếm trên nhánh `dev`, ngày 10/12) | Nơi thực thi |
|---|---|---|---|
| Unit & Integration test | Kiểm thử các hàm thuần (state machine, business rule, quy tắc đơn vị, điều chuyển, quyền theo mục, mô tả mục hồ sơ, quy tắc file, thông tin tự tính, audit theo nhóm, rate limit, mã hóa, cache, mẫu email, worker) và integration của assistant/notification. | 202 ca (backend) + 27 ca (notification) + 76 ca (assistant) trên 55 file | Chạy tự động trên CI cho mọi PR |
| Kiểm thử E2E | Chạy với API thật và database thật, sử dụng token giả `dev:<email>`: kiểm tra phân quyền, hồ sơ theo mục, yêu cầu cập nhật, file hồ sơ và kho tài liệu (dùng bucket giả lập trong bộ nhớ `test/fake-storage.ts`), rate limit, quy trình nghỉ phép, audit và outbox. | 155 ca (2 file) | Chạy tự động trên CI cho mọi PR (job "Backend (E2E & OpenAPI)" dùng PostgreSQL thật) |
| Kiểm thử chức năng & tổng hợp cuối kỳ | Đối chiếu 310 tiêu chí chấp nhận (`UC1` → `UC8`) và kiểm thử thủ công trên giao diện web (local & staging). | 286/310 AC đạt đầy đủ ([final-test-report](../testing/final-test-report.md)) | TV4 |
| Kiểm thử phân quyền | Đảm bảo mỗi dòng trong ma trận phân quyền đều có ít nhất 1 ca được phép và 1 ca bị chặn. | 146 ca ([security-test-cases](../business/security-test-cases.md): 58 ca tuần 9 đã chạy + 88 ca `SEC-59` → `SEC-146` mới bổ sung cho các API sau tuần 9, chưa chạy hết) | Kết hợp giữa E2E test và TV4 |
| Kiểm thử hiệu năng, chịu tải & diễn tập sự cố | Chịu tải k6 `50 req/s × 15 phút` trên local & staging, đo tải audit 3 năm (`3,75 triệu` bản ghi), diễn tập sự cố hạ tầng (M4). | Đã đo và lập biên bản: [tests/load/README.md](../../tests/load/README.md), [load-test-staging-report](../testing/load-test-staging-report.md), [audit-volume-report](../testing/audit-volume-report.md), [failure-drill-report](../testing/failure-drill-report.md) | Local & Staging (AWS) |

## 12. Hướng dẫn mở rộng

- **Thêm module:** tạo thư mục mới trong `modules/` với schema riêng và migration riêng; chỉ gọi module khác qua service được export;
  thêm dòng vào ma trận phân quyền.
- **Thêm event:** khai báo trong `leave/outbox/leave-events.ts` (hoặc file event của module), ghi outbox trong transaction,
  chọn routing key ở `messaging/routing.ts`; event gửi email thì thêm nhóm người nhận (`recipientsOf`, `NotificationRecipients`)
  và mẫu email ở `services/notification/src/templates.ts`; giữ consumer idempotent.
- **Thêm trường chính của hồ sơ:** migration → entity → DTO → `employee-fields.ts` ở frontend → OpenAPI → ma trận phân quyền →
  ca kiểm thử.
- **Thêm mục hồ sơ:** khai báo ở `profile-sections.ts` (nhóm, mức xem, `available`) và `profile-schema.ts` (trường, ai nhập,
  số dòng); không cần migration; thêm vào danh sách mục dòng ở `SectionPage.tsx` nếu mục dùng trang dòng; thêm e2e.
- **Tách một module thành service** (khi cần): thay lời gọi in-process bằng REST/event; vì không có foreign key chéo schema,
  nhóm có thể chuyển schema sang database riêng.
