# SAD phần 2 – Kiến trúc phần mềm – HRHelper (HR Enterprise Platform)

Tài liệu này mô tả **bên trong** các khối của hệ thống: cách tổ chức code, module, luồng xử lý một request, dữ liệu, các pattern
dùng để đảm bảo đúng nghiệp vụ, giao diện web và cách kiểm thử. Nơi các khối chạy, mạng và hạ tầng được mô tả ở
[kiến trúc hệ thống](SAD-1-system-architecture.md).

Cập nhật: 3/12/2026 (tuần 13, sau UC1 → UC8, notification service, assistant service, tracing). Nội dung bám theo code trên nhánh `dev`.
Trạng thái: ✅ có trên `dev` · 🟡 đang review · ⬜ chưa làm.

## 1. Kiểu kiến trúc

- **Modular monolith** ([ADR-01](adr/ADR-01-modular-monolith.md)): một ứng dụng NestJS chia thành module theo nghiệp vụ; mỗi module sở hữu một schema PostgreSQL.
  Thay đổi đơn, số dư và audit nằm trong một transaction cục bộ, nên hệ thống không cần saga hay transaction phân tán.
- **Ranh giới module chặt** để sau này tách được thành service: module không inject repository của module khác, không có foreign key
  chéo schema, và module khác chỉ gọi service được `exports` ([CONVENTIONS mục 1](../CONVENTIONS.md#1-ranh-giới-module-quan-trọng-nhất)).
- **Đồng bộ cho nghiệp vụ, bất đồng bộ cho tác vụ phụ** ([ADR-03](adr/ADR-03-sync-workflow-async-notification.md)): thao tác duyệt đơn trả kết quả ngay; email đi qua outbox → queue → notification service (`services/notification/`, [ADR-15](adr/ADR-15-service-extraction.md) bước 1).
- **Worker** là process riêng, dùng lại module của API (cùng codebase, cùng image) và không mở cổng HTTP.
- **Hai service tách riêng qua event** ([ADR-15](adr/ADR-15-service-extraction.md)): `services/notification/` (gửi email) và `services/assistant/` (index tài liệu,
  trả lời câu hỏi, [ADR-16](adr/ADR-16-policy-assistant.md)). Mỗi service có `package.json`, image, DB user và schema riêng, và không import code của `backend/`
  (CI kiểm tra điều này). Lõi nghiệp vụ vẫn nằm trong một ứng dụng API.

## 2. Công nghệ

| Lớp | Công nghệ | Vai trò |
|---|---|---|
| Ngôn ngữ | TypeScript 5 (backend và frontend) | Một ngôn ngữ cho cả hệ thống ([ADR-04](adr/ADR-04-tech-stack.md)) |
| Backend | NestJS 10, Express | Module, dependency injection, guard, pipe, filter |
| Truy cập dữ liệu | TypeORM 0.3, PostgreSQL 16 | Entity, migration, transaction |
| Xác thực | `jose` (kiểm JWT bằng JWKS) | OIDC resource server |
| Kiểm tra dữ liệu vào | `class-validator`, `class-transformer` | DTO, `ValidationPipe` |
| Tài liệu API | `@nestjs/swagger` → `docs/openapi.yaml` | Sinh từ code (`npm run openapi`) |
| Queue, email | `amqplib` (RabbitMQ, local), `@aws-sdk/client-sqs` (SQS, AWS) chọn bằng `QUEUE_DRIVER` qua `src/messaging/`. Email: `nodemailer` (SMTP, local), `@aws-sdk/client-sesv2` (SES) trong notification service | Publisher outbox, worker, notification service |
| Lưu file | `@aws-sdk/client-s3` + presigned URL (S3 trên AWS, S3Mock local); `sharp` cắt ảnh đại diện | Tài liệu (UC5), file hồ sơ (UC1) |
| Trợ lý (assistant service) | `pdfjs-dist`, `mammoth` (trích text PDF, DOCX); `@huggingface/transformers` (embedding EmbeddingGemma); pgvector + full-text PostgreSQL; adapter LLM (`@anthropic-ai/sdk`, API Gemini, DeepSeek) | UC6, [ADR-16](adr/ADR-16-policy-assistant.md) |
| Truy vết | OpenTelemetry SDK (HTTP, Express, NestJS, `pg`, undici); `traceparent` lưu ở `leave.outbox.trace_context` và đi theo message | [ADR-15](adr/ADR-15-service-extraction.md) bước 4; Jaeger local, X-Ray staging |
| Frontend | React 18, React Router 6, Vite 5 | SPA |
| Đăng nhập web | `oidc-client-ts` | Authorization Code + PKCE |
| Kiểm thử | Jest, Supertest | Unit test, e2e với database thật |

## 3. Cấu trúc code

```
backend/src/
├── main.ts, bootstrap.ts      khởi động API; cấu hình chung (prefix, CORS, pipe, filter, Swagger)
├── app.module.ts              ghép các module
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
├── notification/src/          nhận event, mẫu email (templates.ts), chống trùng, gửi SMTP/SES
└── assistant/src/             ingest/ (trích text, chia đoạn, embedding), rag/ (truy hồi lai), llm/ (adapter), answer/, guardrails/

frontend/src/
├── main.tsx, App.tsx          router, phân tách đã/chưa đăng nhập
├── auth/                      oidc-client-ts, giữ token
├── api/                       client gọi REST, hook useApi, kiểu dữ liệu
├── components/                Layout (menu theo vai trò), ErrorBox
└── pages/                     hồ sơ, danh bạ, nhân viên, tổ chức, leave/
```

Cấu trúc bên trong một module (ví dụ `employee`): `*.entity.ts` (bảng), `*.dto.ts` (dữ liệu vào/ra + validate),
`*-access.ts` hoặc `*-rules.ts` (quy tắc nghiệp vụ dạng hàm thuần, có `*.spec.ts`), `*.service.ts` (transaction, gọi audit),
`*.controller.ts` (chỉ nhận request và gọi service), `*.module.ts`.

## 4. Danh mục module

| Module | Trách nhiệm | Schema · bảng | Cung cấp cho module khác | Phụ thuộc | API |
|---|---|---|---|---|---|
| Identity | Guard toàn cục, kiểm token, map tài khoản, gom role (HR/ADMIN từ database, [ADR-18](adr/ADR-18-authorization.md)), chặn tài khoản gắn hồ sơ `TERMINATED` (403); ADMIN cấp, thu hồi vai trò (FR-8.7); HR xem trạng thái tài khoản, gửi lại lời mời (FR-8.6); phát event `identity.*` để worker đồng bộ IdP | `iam`: `user_account`, `role_assignment` | `AuthGuard` (APP_GUARD), `@Roles`, `@CurrentUser` | Employee, Audit | 5 (`GET /me` nằm ở controller Employee) |
| Employee | Hồ sơ theo mục (`summary`, API từng mục, quyền theo mục gồm quản lý gián tiếp), yêu cầu cập nhật và HR duyệt, mục HR quản lý, thông tin tự tính, file hồ sơ, nhật ký thay đổi, danh bạ, điều chuyển có ngày hiệu lực và quá trình công tác (UC2) | `employee`: `employee`, `employee_sensitive`, `profile_item`, `profile_change_request`, `profile_file`, `employment_assignment` | `EmployeeService` (`managerIdOf`, `directReportIds`, `namesOf`, `contactOf`, `hasDirectReports`, `placementOf`); `TransferService.applyDue` (cho worker) | Organization, Audit, RateLimit | 31 (3 controller: `EmployeeController`, `ProfileChangeController`, `ProfileFileController`) |
| Organization | Đơn vị có loại ([ADR-14](adr/ADR-14-org-unit-types.md)), trưởng, phó, ngừng hoạt động; danh mục chức danh; cây tổ chức; cache tham chiếu | `org`: `department`, `department_deputy`, `position` | `OrganizationService` (`lookups`, `descendantIds`, `rolesOf`, `removeRolesOf`, `headRolesBrokenByMove`, `applyMove`) | Audit | 8 |
| Audit | Ghi log trong transaction của module gọi (tự lấy `traceId`, IP từ request context); tra cứu có lọc theo vai trò (UC7 D1) | `audit`: `audit_log` (trigger chặn sửa/xóa, BRIN theo `at`) | `AuditService.record(entry, manager)` | – | 1 |
| Leave | Đơn, số dư (gồm chuyển phép), ngày lễ, người duyệt thay, HR duyệt thêm, hủy đơn đã duyệt theo đề nghị, tính lại theo lịch lễ, job nghỉ phép; outbox dùng chung cho mọi module và publisher (gắn email người nhận vào event, `NotificationRecipients`) | `leave`: `leave_type`, `leave_balance`, `leave_request`, `leave_request_allocation`, `leave_request_history`, `approval_delegation`, `holiday`, `outbox` | `LeaveService`, `LeaveBalanceService`, `LeaveCalendar`, `LeaveJobsService` | Employee, Audit | 27 |
| Document | Kho tài liệu: tạo, phiên bản (tải lên presigned PUT, xác nhận), tải xuống qua API, phạm vi xem lọc trong SQL ([ADR-13](adr/ADR-13-document-storage.md)), ẩn/khôi phục, tìm theo tiêu đề (FR-5.4); ghi event `document.*` vào outbox cho assistant | `document`: `document`, `document_scope`, `document_version` | `DocumentService` (phạm vi người dùng cho trợ lý) | Employee, Organization, Audit | 12 |
| Assistant (BFF) | Nhận câu hỏi, tính phạm vi hiện tại của người hỏi rồi gọi nội bộ assistant service (`/internal/answers`); ADMIN cấu hình nhà cung cấp, model, API key (key chỉ đi qua, không lưu ở backend) | – (bảng ở schema `assistant` do assistant service giữ) | – | Document, Audit | 5 |
| Worker (IdentityWorker, TransferJob, LeaveJob) | Nhận event tài khoản, đồng bộ sang IdP, chống trùng (email chuyển sang notification service từ 26/11); 5 phút một lần áp dụng điều chuyển đã tới ngày (`TransferJob`); 5 phút một lần hủy đơn của người đã nghỉ việc, nhắc đơn chờ (BR-17), một lần mỗi ngày giờ Việt Nam tính lại số dư phép năm và chuyển phép (`LeaveJob`, khóa advisory nên nhiều worker không chạy trùng, đánh dấu ngày trong `processed_event` sau khi chạy xong) | `notification`: `processed_event` | – | Employee, Leave, Identity (IdP admin) | – |
| Notification service (`services/notification/`, ngoài backend) | Nhận event nghỉ phép, hồ sơ; gửi email chung theo danh sách người nhận có sẵn trong event (BR-15, NFR-5.18), HR gộp 1 email/giờ (AC-1.9.13); chống trùng theo event và nhóm; thử lại có giãn cách (NFR-3.5) | `notification`: `processed_event` (user `notification_svc`) | – | Không (chỉ queue) | `GET /health` |
| Assistant service (`services/assistant/`, ngoài backend) | Nhận event tài liệu, đọc file từ storage, trích text, chia đoạn, embedding; truy hồi lai full-text + vector có lọc phạm vi; gọi LLM (timeout 10 s, lỗi thì trả danh sách tài liệu); giữ cấu hình nhà cung cấp, key mã hóa | `assistant`: `document`, `chunk`, `chunk_embedding`, `llm_config`, `processed_event` (user `assistant_svc`) | – | Không (queue + HTTP nội bộ từ API) | `/internal/*`, `GET /health` |
| Common: RateLimit | Giới hạn tần suất theo người dùng (`RateLimitInterceptor` toàn cục, `@RateLimit(nhóm)`, `RateLimitService.consume`) | `iam`: `rate_limit_counter` (cửa sổ ngày) | `RateLimitService` | – | – |

Danh sách operation đầy đủ nằm ở [`openapi.yaml`](../openapi.yaml); quyền của từng API nằm ở [ma trận phân quyền](../security/access-control-matrix.md).

```mermaid
flowchart LR
  identity[Identity] --> employee[Employee]
  employee --> org[Organization]
  employee --> audit[Audit]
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
  G->>ID: map tài khoản ↔ nhân viên, gom role (HR/ADMIN từ DB, MANAGER suy ra từ sơ đồ tổ chức); hồ sơ TERMINATED → 403
  G->>G: kiểm @Roles của endpoint (lớp 1)
  G->>RL: request đã xác thực
  RL->>RL: đếm nhóm global + nhóm của endpoint; vượt → 429 + Retry-After
  RL->>P: tiếp tục
  P->>CT: DTO hợp lệ (bỏ trường thừa thì 400; body > 64 KiB → 413)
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
- **Số dư phép** có ràng buộc `used + pending <= entitled` ở database, là chốt chặn cuối nếu code sai.
- **Mô hình dữ liệu chi tiết** (sơ đồ ERD từng schema, mô tả bảng, cột, khóa, index, tham chiếu chéo schema):
  [database-schema.md](database-schema.md). Bản thiết kế ban đầu ở tuần 6 nằm ở [TV2_Thanh](../progress/tuan-06/TV2_Thanh.md#2-data-model--data-ownership).

## 7. Pattern đảm bảo đúng nghiệp vụ

| Vấn đề | Pattern | Ở đâu |
|---|---|---|
| Quy tắc chuyển trạng thái đơn rõ ràng, test được | **State machine** hàm thuần: trả `changed` / `unchanged` / `forbidden` / `conflict` | `leave-state-machine.ts` |
| Business rule (số dư, trùng lịch, ngày làm việc, nửa ngày, luật cha con đơn vị) | **Hàm thuần** có unit test | `leave-rules.ts`, `unit-rules.ts`, `transfer-rules.ts`, `employee-access.ts`, `profile-sections.ts`, `profile-schema.ts`, `profile-file-rules.ts`, `profile-computed.ts`, `employee-audit.ts`, `rate-limit-rules.ts` |
| Nhân viên sửa hồ sơ nhưng dữ liệu phải được kiểm | **Maker-checker**: yêu cầu cập nhật `PENDING` → HR duyệt (kiểm `baseVersion`) hoặc từ chối; duyệt và HR sửa thẳng dùng chung `applyChange` | `profile-change.service.ts` |
| Nhiều mục hồ sơ cùng cách xử lý | **Schema-driven**: một file mô tả mục sinh kiểm dữ liệu, mã hóa, danh sách mục, form ở giao diện | `profile-schema.ts`, `profile-sections.ts`, `RowSectionPage.tsx` |
| Chỉ đọc dữ liệu cá nhân khi người dùng thật sự cần | **Tải theo nhu cầu**: trang hồ sơ chỉ gọi `summary`; mục chỉ gọi khi bấm; giá trị nhạy cảm chỉ giải mã khi `reveal=true`, mỗi lần có audit | `employee.service.ts`, `ProfilePanel.tsx` |
| Spam, cào dữ liệu | **Rate limit** theo người dùng, cửa sổ cố định, nhóm theo endpoint | `common/rate-limit/` |
| Audit có giá trị nhưng không lộ dữ liệu cá nhân | **Audit theo nhóm trường**: trường tổ chức ghi `{ from, to }`, trường cá nhân và nhạy cảm chỉ ghi tên | `employee-audit.ts` |
| Thay đổi tổ chức có ngày hiệu lực, cả ngày tương lai | **Bảng lịch sử chỉ thêm dòng** (`ACTIVE`, `SCHEDULED`, `CLOSED`…) + job áp dụng dùng `FOR UPDATE SKIP LOCKED` và savepoint từng dòng, kiểm lại quy tắc lúc áp dụng; `PATCH` hồ sơ không đổi được trường tổ chức | `transfer.service.ts`, `worker/transfer-job.ts` |
| Đơn + số dư + lịch sử + audit phải cùng thành công | **Một transaction**, truyền `EntityManager` cho `AuditService.record` | `leave.service.ts`, `employee.service.ts` |
| Gửi lại do mạng lỗi tạo đơn thứ hai | **Idempotency-Key** + unique `(employee_id, idempotency_key)` | `POST /leave-requests`, `POST /employees/{id}/change-requests` |
| Hai người sửa cùng lúc | **Optimistic locking** (`version` bắt buộc, lệch → 409) + khóa dòng khi xử lý | Đơn nghỉ, hồ sơ, từng dòng mục hồ sơ |
| Hai đơn song song cùng vượt kiểm tra số dư | **Advisory lock** theo nhân viên trong transaction tạo đơn | `leave.service.ts` |
| Bấm duyệt hai lần | **Thao tác lặp không đổi gì** (BR-11): state machine trả `unchanged` trước khi kiểm `version` | State machine |
| Event không được mất khi queue lỗi | **Transactional outbox** (một bảng `leave.outbox` cho mọi module) + publisher confirm, `FOR UPDATE SKIP LOCKED` | `leave/outbox/`, `messaging/outbox.ts` |
| Service tách riêng không đọc dữ liệu của lõi | **Event-carried state transfer**: event mang sẵn email người nhận, phạm vi tài liệu | `NotificationRecipients`, `document-events.ts` |
| Trợ lý không được lộ tài liệu ngoài phạm vi khi đơn vị đổi | **BFF tính phạm vi lúc hỏi**, assistant service lọc trong truy vấn, không giữ bản sao đơn vị của nhân viên | `modules/assistant/`, `services/assistant/src/rag/` |
| Queue giao một event nhiều lần | **Consumer idempotent**: lưu id event đã xử lý (và từng nhóm người nhận đã gửi) | `services/notification/src/handler.ts`, `worker/identity-worker.ts` |
| Dữ liệu tham chiếu đọc nhiều | **Cache-aside** in-memory 10 phút ([ADR-07](adr/ADR-07-no-redis.md)) | `common/ttl-cache.ts`, Organization |

Tên event, payload, exchange/queue và cách chống trùng được mô tả ở [hợp đồng event và queue](event-contract.md).

## 8. API

- API theo kiểu REST, dùng tiền tố `/api/v1`; tên tài nguyên ở số nhiều, viết kebab-case; hành động đặc biệt dùng POST, ví dụ `/leave-requests/{id}/approve`.
- Danh sách luôn được phân trang bằng `?page=&size=` (tối đa 100) và trả về `{ items, page, size, total }`.
- Hợp đồng API được sinh từ code ra [`openapi.yaml`](../openapi.yaml); Swagger nằm ở `/api/docs`.
- Quy ước đầy đủ nằm ở [CONVENTIONS mục 4](../CONVENTIONS.md#4-api).
- Lỗi trả về `{ code, message, traceId }`; danh sách mã lỗi và message theo module nằm ở [mã lỗi API](../development/error-codes.md).

## 9. Frontend

| Phần | Cách làm |
|---|---|
| Đăng nhập | `oidc-client-ts`: Authorization Code + PKCE, token giữ trong `sessionStorage`, tự gia hạn |
| Gọi API | `api/client.ts` gắn Bearer token, chuẩn hóa lỗi thành `ApiError` có `traceId`; hook `useApi` lo loading/lỗi/tải lại |
| Khung ứng dụng | Nav bar (logo, ô tìm **chỉ đồng nghiệp**, chuông, menu ảnh đại diện), trang chủ với ô chức năng theo vai trò; `ShellProvider` giữ `GET /me` và thẻ xem nhanh ([frontend.md](../features/frontend.md)) |
| Điều hướng | React Router; popup hồ sơ có URL (`/me/profile`, `/employees/:id`, `/employees/:id/:section`) dựng bằng route nền `state.background`; mở thẳng URL thì trang chủ hiện phía sau |
| Màn hình | Popup hồ sơ theo nhóm (trang con dựng từ mô tả mục của API: dòng, file, tự tính), thẻ xem nhanh, "Việc cần duyệt" (sửa hồ sơ, đơn nghỉ, HR duyệt thêm, đề nghị hủy), hợp đồng sắp hết hạn, danh bạ, sơ đồ tổ chức và quản lý đơn vị, form hồ sơ HR; nghỉ phép: tạo đơn, đơn của tôi, chờ duyệt, chi tiết, HR hoàn tất, người duyệt thay, ngày lễ; tài liệu: danh sách, tìm, chi tiết, quản lý (HR), ô hỏi trợ lý; quản trị: vai trò HR/ADMIN, cấu hình trợ lý; audit |
| Tải dữ liệu | Theo nhu cầu: cache `summary` 60 giây trong bộ nhớ; giá trị nhạy cảm qua `MaskedValue` chỉ gọi khi bấm mắt |
| File | `FileUpload`: kiểm loại, dung lượng, SHA-256 ở trình duyệt, PUT thẳng lên storage có tiến độ; tải xuống và ảnh đại diện lấy qua API bằng token |
| Giao diện | CSS thuần với biến màu cyan (frontend.md 5.1), biểu tượng `lucide-react`; 429 khóa nút tới hết `Retry-After` |
| Thao tác ghi | Khóa nút khi đang gửi, gửi kèm `version`; tạo đơn giữ một `Idempotency-Key` cho mỗi lần gửi |
| Quyền | Ẩn/hiện nút chỉ để tiện dùng; quyền thật do backend kiểm |

Form để HR tạo và sửa hồ sơ được dựng từ `employee-fields.ts`; các mục hồ sơ được dựng từ `fields` mà API trả về (`profile-schema.ts`), nên
khi thêm mục mới, nhóm không phải sửa giao diện.

## 10. Cấu hình và secret trong code

- Mọi cấu hình được đọc từ biến môi trường qua `loadConfig()` (12-factor) tại một chỗ duy nhất, có giá trị mặc định cho local.
  Danh sách từng biến, giá trị mặc định và giá trị staging nằm ở [biến môi trường](../development/configuration.md).
- `AUTH_MODE=dev` (token giả cho test) bị chặn khi `NODE_ENV=production`.
- Khi chạy production (`NODE_ENV=production`) mà thiếu secret hoặc dùng khóa dev, ứng dụng không khởi động (`assertProductionSecrets`); TLS tới
  database được cấu hình qua `DB_SSL=off|require|verify`.
- Identity provider cấu hình được (Keycloak ở local, Cognito ở staging) qua claim client, issuer, JWKS; việc quản trị tài khoản đi qua
  `IDP_ADMIN_DRIVER` (`keycloak` | `cognito`).

## 11. Kiểm thử

| Loại | Phạm vi | Số lượng (đếm ca `it` trên `dev`, 3/12) | Chạy ở |
|---|---|---|---|
| Unit | Hàm thuần: state machine, business rule, luật đơn vị, điều chuyển, quyền theo mục, mô tả mục, file, thông tin tự tính, audit theo nhóm, rate limit, mã hóa, cache, email, worker | ≈ 200 (backend) + 27 (notification) + 74 (assistant) | CI mọi PR |
| e2e | API thật + database thật, token giả `dev:<email>`: phân quyền, hồ sơ theo mục, yêu cầu cập nhật, file hồ sơ và kho tài liệu (bucket giả trong bộ nhớ `test/fake-storage.ts`), rate limit, workflow nghỉ phép, audit, outbox | ≈ 155 ca | CI mọi PR (job "Backend (E2E & OpenAPI)", Postgres thật) |
| Kiểm thử chức năng | Giao diện, theo ca kiểm thử | 21 bước (tuần 7), 22 ca nghỉ phép | TV4, mỗi tuần |
| Phân quyền | Mỗi dòng ma trận một ca được phép + một ca bị chặn | 58 ca tuần 9 ([security-test-cases](../business/security-test-cases.md)); API thêm sau chưa đủ ca | e2e + TV4 |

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
