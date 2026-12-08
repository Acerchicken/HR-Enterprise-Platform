# SAD phần 1 – Kiến trúc hệ thống – HRHelper (HR Enterprise Platform)

Tài liệu này mô tả hệ thống **nhìn từ bên ngoài**: hệ thống gồm những khối nào, giao tiếp với ai, chạy ở đâu, cùng các phần bảo mật hạ tầng, sẵn sàng,
phục hồi, quan sát, CI/CD và chi phí. Cấu trúc bên trong từng khối được mô tả ở [kiến trúc phần mềm](SAD-2-software-architecture.md).

Tài liệu có hai phần:

- **Phần I – Kiến trúc tổng quan:** phần này chỉ nói khối nào làm chức năng gì và **không gắn với công cụ**. Phần này ổn định; khi đổi công cụ
  (ví dụ đổi cloud provider), nhóm không phải sửa phần này.
- **Phần II – Kiến trúc hiện tại:** phần này nêu từng khối đang dùng **công cụ, framework, phiên bản** nào, ở local và trên cloud.

Cập nhật: 3/12/2026 (tuần 13). Nội dung đã được đối chiếu với `docker-compose.yml`, `infra/staging/*.tf` và workflow CI/CD trên `dev`.
Trạng thái: ✅ đã chạy · 🟡 một phần / đang review · ⬜ chưa làm.

---

# Phần I – Kiến trúc tổng quan

## 1. Yêu cầu dẫn dắt kiến trúc

| Yêu cầu | Giá trị | Ảnh hưởng tới kiến trúc |
|---|---|---|
| Quy mô | ~2.000 nhân viên, tăng tới 10.000 không đổi kiến trúc | Một database quan hệ, không cần chia nhỏ |
| Tải | Trung bình ≈ 0,5 request/giây, cao điểm ≈ 10, thiết kế cho 50 | 2 instance ứng dụng là đủ; không cần orchestrator phức tạp ([ADR-06](adr/ADR-06-availability-50-rps.md)) |
| Hiệu năng | p95 < 300 ms đọc, < 500 ms ghi, tìm kiếm < 1 s | Ứng dụng và database cùng vùng; cache dữ liệu tham chiếu ([ADR-07](adr/ADR-07-no-redis.md)) |
| Sẵn sàng | 99,5%/tháng | 2 instance sau load balancer; database một vùng có backup ([ADR-06](adr/ADR-06-availability-50-rps.md)) |
| Phục hồi | RPO ≤ 1 giờ, RTO ≤ 4 giờ, không mất đơn đã gửi | Database managed có backup tự động và khôi phục theo thời điểm ([ADR-00](adr/ADR-00-managed-services.md)) |
| Bảo mật | Dữ liệu nhạy cảm, 100% thao tác nhạy cảm có audit | Mã hóa tầng ứng dụng, audit append-only, TLS mọi kết nối ([ADR-08](adr/ADR-08-field-encryption.md), [ADR-09](adr/ADR-09-append-only-audit.md)) |
| Chi phí | ≤ 50 USD/tháng cho staging (NFR-7.1), trần thẻ thanh toán 60 USD | Dịch vụ tier nhỏ nhất, NAT instance thay NAT Gateway, tắt môi trường ngoài giờ demo ([ADR-12](adr/ADR-12-cloud-provider.md), [ADR-19](adr/ADR-19-api-compute-ecs-alb.md)) |
| Đội ngũ | 4 người, 10 tuần, không có người vận hành | Ưu tiên dịch vụ managed ([ADR-00](adr/ADR-00-managed-services.md)); lõi là modular monolith, chỉ tách 2 service qua event ([ADR-01](adr/ADR-01-modular-monolith.md), [ADR-15](adr/ADR-15-service-extraction.md)) |

Nguồn số liệu: [NFR và workload tuần 5](../progress/tuan-05/README.md), [SRS mục 6](../requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr).

## 2. Ngữ cảnh hệ thống (C4 mức 1)

```mermaid
flowchart TB
  emp([Nhân viên ~2.000])
  mgr([Quản lý trực tiếp ~150])
  hr([HR ~15])
  adm([Quản trị hệ thống 2–3])

  sys[[HRHelper<br/>HR Enterprise Platform]]

  idp[Identity provider OIDC]
  mail[Dịch vụ gửi email]
  store[Object storage]
  llm[LLM API: Claude, Gemini, DeepSeek]
  payroll[Hệ thống Payroll<br/>ngoài phạm vi v1]

  emp & mgr & hr & adm -- trình duyệt, HTTPS --> sys
  sys -- đăng nhập, kiểm token, quản lý tài khoản --> idp
  sys -- thông báo đơn nghỉ, hồ sơ --> mail
  sys -- file tài liệu, file hồ sơ --> store
  sys -- trợ lý chính sách --> llm
  sys -. file nghỉ phép hằng đêm, sau MVP .-> payroll
```

| Hệ thống ngoài | Cách tích hợp | Đồng bộ? | Khi lỗi |
|---|---|---|---|
| Identity provider (OIDC) | Redirect đăng nhập + kiểm chữ ký token bằng khóa công khai (JWKS). Tạo, khóa tài khoản, đổi nhóm qua API quản trị của IdP từ worker (event `identity.*`, [ADR-17](adr/ADR-17-authentication.md), [ADR-18](adr/ADR-18-authorization.md)) | Đăng nhập đồng bộ; quản lý tài khoản bất đồng bộ | Không đăng nhập mới được; token còn hạn vẫn dùng. Đồng bộ tài khoản lỗi thì thử lại, rồi DLQ |
| Dịch vụ gửi email | Queue → notification service gọi SMTP (local) hoặc API email của cloud | Bất đồng bộ | Thử lại tối đa 3 lần có giãn cách (NFR-3.5), rồi DLQ; trạng thái đơn không đổi |
| Object storage | Tải lên bằng link ký sẵn (presigned URL); tải xuống qua API để kiểm quyền mỗi lần ([ADR-13](adr/ADR-13-document-storage.md)) | Tải lên đồng bộ, xử lý sau bất đồng bộ | Metadata "pending" tới khi file có thật |
| LLM API do ADMIN chọn: Claude, Google Gemini, DeepSeek ([ADR-16](adr/ADR-16-policy-assistant.md)) | REST có timeout 10 s, gọi từ assistant service qua adapter | Đồng bộ | Hết thời gian, lỗi hoặc thiếu khóa thì trả danh sách tài liệu liên quan |
| Payroll | File CSV hằng đêm | Batch | Chạy lại được, idempotent theo ngày |

Chi tiết nằm ở [integration và xử lý lỗi tuần 6](../progress/tuan-06/TV4_Duy.md).

## 3. Các khối logic (C4 mức 2)

```mermaid
flowchart LR
  browser([Trình duyệt])

  subgraph edgezone[Biên]
    cdn[CDN + web application firewall]
    lb[Load balancer HTTPS]
  end

  subgraph appzone[Ứng dụng – mạng riêng]
    web[Web app tĩnh]
    api[Ứng dụng API x2]
    worker[Worker]
    notif[Notification service]
    asst[Assistant service]
  end

  subgraph datazone[Dữ liệu – mạng riêng]
    db[(Database quan hệ)]
    queue[[Message queue]]
    storage[(Object storage)]
  end

  subgraph platform[Dịch vụ nền]
    idp[Identity provider]
    secrets[Secret manager]
    obs[Logging & metrics]
    mail[Dịch vụ gửi email]
    llm[LLM API]
  end

  browser --> cdn --> web
  browser -- /api/v1 --> cdn --> lb --> api
  browser -- đăng nhập --> idp
  api --> db
  api -- outbox → publisher --> queue
  queue -- event nghỉ phép, hồ sơ --> notif --> mail
  queue -- event tài liệu --> asst
  queue -- event tài khoản --> worker -- quản lý tài khoản --> idp
  api -- hỏi đáp, kèm phạm vi người hỏi --> asst --> llm
  asst -- đọc file --> storage
  api -- kiểm token --> idp
  api -- link ký sẵn, tải xuống qua API --> storage
  worker & notif & asst --> db
  api & worker & notif & asst -. secret khi khởi động .-> secrets
  api & worker & notif & asst -. log, metric, trace .-> obs
```

| Khối | Chức năng | Mở rộng |
|---|---|---|
| Web app | Giao diện cho 4 vai trò, build ra file tĩnh | CDN |
| Ứng dụng API | Toàn bộ nghiệp vụ, REST `/api/v1`, ghi outbox và đẩy event | 2 instance, không giữ phiên trong bộ nhớ |
| Worker | Cùng code với API, không mở HTTP. Đồng bộ tài khoản sang identity provider; job áp dụng điều chuyển tới ngày, hủy đơn của người đã nghỉ việc, nhắc đơn chờ (5 phút một lần), tính lại số dư và chuyển phép (mỗi ngày) | Thêm instance khi queue dồn; job dùng `SKIP LOCKED`, khóa advisory nên nhiều instance vẫn an toàn |
| Notification service | Service riêng ([ADR-15](adr/ADR-15-service-extraction.md)): nhận event nghỉ phép, hồ sơ; gửi email báo chung (BR-15), chống trùng, thử lại | Một instance; event chờ trong queue khi service tắt |
| Assistant service | Service riêng ([ADR-15](adr/ADR-15-service-extraction.md), [ADR-16](adr/ADR-16-policy-assistant.md)): nhận event tài liệu, trích text, chia đoạn, ghi index full-text và vector; trả lời câu hỏi qua LLM do ADMIN chọn, chỉ trên tài liệu trong phạm vi API gửi kèm | Bật khi demo; event chờ trong queue (giữ 14 ngày) khi service tắt |
| Database quan hệ | Dữ liệu giao dịch, audit, outbox; index vector của trợ lý (mỗi service một schema và user riêng) | Tăng tier; replica đọc khi cần |
| Message queue | Chuyển event từ outbox tới worker, notification, assistant (mỗi đích một queue, có DLQ) | Dịch vụ managed |
| Object storage | File tài liệu chính sách; file hồ sơ nhân viên ở bucket riêng (quyền đọc, thời hạn giữ khác) | Dịch vụ managed |
| Identity provider | Đăng nhập OIDC, MFA, quên mật khẩu, nhóm người dùng (đồng bộ từ vai trò trong database, [ADR-18](adr/ADR-18-authorization.md)) | Dịch vụ managed |
| Secret manager | Mật khẩu database, khóa mã hóa trường nhạy cảm, khóa mã hóa API key của trợ lý | Dịch vụ managed |
| Logging & metrics | Log tập trung, trace phân tán, dashboard, cảnh báo | Dịch vụ managed |
| LLM API | Sinh câu trả lời cho trợ lý; nhà cung cấp, model, API key do ADMIN chọn trong ứng dụng (FR-6.4) | Bên ngoài, gọi có timeout 10 s |

API không giữ phiên đăng nhập (stateless JWT), nên thêm instance không cần sticky session.

## 4. Vùng triển khai

- **Biên (public):** chỉ CDN và load balancer nhận traffic từ internet, và mọi kết nối bắt buộc dùng HTTPS.
- **Ứng dụng và dữ liệu (private):** API, worker, notification, assistant, database không có địa chỉ public; database chỉ nhận
  kết nối từ các khối ứng dụng; các khối này ra internet (identity provider, queue, email, LLM) qua một cổng ra kiểm soát được.
  Load balancer chỉ nhận traffic từ CDN, không nhận thẳng từ internet ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)).
- Version 1 chạy trên **một vùng (region)**; database một vùng có backup và khôi phục theo thời điểm. Việc chạy nhiều vùng để sau MVP.

| Môi trường | Mục đích | Dữ liệu | Triển khai |
|---|---|---|---|
| Local | Phát triển, demo trên máy, e2e test | Giả lập 2.000 nhân viên | Container trên một máy |
| Staging | Kiểm thử trên cloud, demo cho giảng viên | Giả lập | Hạ tầng bằng code + pipeline deploy tự động |
| Production | Chỉ mô tả, không triển khai trong đồ án | – | Như staging, nhiều vùng |

## 5. Nguyên tắc xuyên suốt

**Bảo mật hạ tầng**

| Lớp | Nguyên tắc |
|---|---|
| Biên | HTTPS bắt buộc ở CDN; web application firewall chặn tấn công phổ biến (production; staging chưa bật, mục 10) |
| Mạng | Database, worker, các service ở mạng riêng; chỉ CDN nhận traffic ngoài, load balancer chỉ nhận từ CDN |
| Danh tính | OIDC + PKCE; ứng dụng không giữ mật khẩu người dùng; MFA bắt buộc cho HR, ADMIN ([ADR-17](adr/ADR-17-authentication.md)) |
| Phân quyền | Vai trò ở controller, điều kiện theo dữ liệu ở service, lọc phạm vi trong SQL ([ADR-18](adr/ADR-18-authorization.md)) |
| Dữ liệu | Mã hóa khi truyền (TLS) và khi lưu; trường nhạy cảm mã hóa thêm ở tầng ứng dụng ([ADR-08](adr/ADR-08-field-encryption.md)) |
| Secret | Không nằm trong code hay image; lấy từ secret manager lúc khởi động; thiếu secret thì không khởi động |
| Pipeline | CI/CD dùng danh tính tạm thời (OIDC), không có khóa truy cập lâu dài; image được quét lỗ hổng |
| Service tách riêng | Mỗi service một DB user chỉ có quyền trên schema của mình; không import code của backend (CI kiểm) ([ADR-15](adr/ADR-15-service-extraction.md)) |
| Truy vết | Audit log append-only ([ADR-09](adr/ADR-09-append-only-audit.md)) |

**Sẵn sàng và phục hồi**

| Tình huống | Cách chịu đựng | Mục tiêu |
|---|---|---|
| Một instance API chết | Load balancer chuyển sang instance còn lại | Tỷ lệ lỗi < 1% |
| Deploy phiên bản mới | Thay lần lượt từng instance; migration chạy trước, tương thích ngược | Không dừng dịch vụ |
| Queue ngừng | Event chờ trong bảng outbox, gửi lại khi queue sống | Không mất thông báo |
| Notification hoặc assistant service tắt | Event chờ trong queue, service bật lại thì xử lý bù; duyệt đơn, tải tài liệu vẫn chạy | Không ảnh hưởng nghiệp vụ lõi |
| Dịch vụ email lỗi | Thử lại có giãn cách, rồi DLQ có cảnh báo; trạng thái đơn không đổi | Không ảnh hưởng duyệt đơn |
| LLM lỗi, hết thời gian, chưa có key | Trợ lý trả danh sách tài liệu liên quan (AC-6.3.4) | Không lỗi trang |
| Database hỏng | Khôi phục theo thời điểm từ backup tự động | RPO ≤ 1 giờ, RTO ≤ 4 giờ |
| Identity provider lỗi | Phiên còn hạn vẫn dùng; khóa công khai được cache | Chỉ ảnh hưởng đăng nhập mới |

**Quan sát:** mỗi request có mã truy vết (traceId) xuyên suốt log; hệ thống thu metric request/giây, p95, tỷ lệ lỗi 5xx, độ dài queue,
số event outbox chưa gửi, và cảnh báo theo SLO 99,5% và theo chi phí.
Về truy vết phân tán ([ADR-15](adr/ADR-15-service-extraction.md) bước 4), nhóm chạy OpenTelemetry trên API, worker, notification và assistant; `traceparent` đi qua outbox và
queue, nên một trace trên Jaeger (local, `docker compose --profile observability`) nối request duyệt đơn với email được gửi.
Log JSON có `otelTraceId` để đi từ log sang trace. Staging gửi trace sang X-Ray: mỗi task ECS (API, worker, notification,
assistant) có container phụ ADOT collector (`infra/staging/tracing.tf`).

**Phát hành:**

```mermaid
flowchart LR
  br[Nhánh việc] -- mở PR sớm, sửa trên cùng nhánh tới khi được duyệt --> pr[PR vào dev]
  pr -- CI: lint, test, e2e, build, quét image --> dev[dev]
  dev -- tự deploy khi merge --> stg[Staging]
  dev -- PR dev → main hằng tuần --> main[main]
  main -- tag week-NN --> rel[Release theo tuần]
```

---

# Phần II – Kiến trúc hiện tại

## 6. Công cụ và framework theo khối

Cloud provider là AWS, region `ap-southeast-1` (Singapore), dùng tài khoản của TV3 ([ADR-12](adr/ADR-12-cloud-provider.md)). API chạy trên
ECS Fargate + ALB thay cho App Runner vì AWS ngừng App Runner với tài khoản mới ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)).
Toàn bộ hạ tầng staging nằm trong Terraform `infra/staging/`.

| Khối (Phần I) | Local (`docker-compose.yml`) | Cloud staging (AWS, Terraform) | Trạng thái |
|---|---|---|---|
| Web app | React 18 + React Router 6, build bằng Vite 5, TypeScript 5; phục vụ bằng `nginx-unprivileged` 1.27 (user 101) | Amazon S3 (chặn public, chỉ CloudFront đọc qua OAC) + Amazon CloudFront (`PriceClass_100`, CloudFront Function viết lại đường dẫn SPA) | ✅ local · ✅ cloud |
| Đăng nhập trên web | `oidc-client-ts` 3 (Authorization Code + PKCE, token trong `sessionStorage`) | Như local, trỏ sang Cognito Managed Login | ✅ · ✅ |
| Ứng dụng API | Node.js 20 (alpine), NestJS 10 + Express, TypeORM 0.3, `class-validator`, `@nestjs/swagger`, `jose` 5 (kiểm JWT) | ECS Fargate (0,5 vCPU, 1 GB, 1–5 task tự co giãn theo CPU 70%) sau Application Load Balancer; CloudFront chuyển `/api/*` về ALB, ALB chỉ nhận từ prefix list của CloudFront ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)) | ✅ · ✅ |
| Worker | Cùng image API, lệnh `node dist/worker/main.js` | ECS Fargate (1 task 0,25 vCPU, 0,5 GB); queue `identity` + DLQ; gọi API quản trị Cognito | ✅ · ✅ |
| Notification service | `services/notification/` (Node 20, image riêng), `nodemailer` gửi SMTP tới Mailpit | ECS Fargate (1 task 0,25 vCPU, 0,5 GB), queue SQS + DLQ, gửi email qua Amazon SES API v2 (`MAIL_DRIVER=ses`) | ✅ · 🟡 SES sandbox, địa chỉ gửi chưa xác minh nên email chưa tới (DLQ có cảnh báo) |
| Assistant service | `services/assistant/` (Node 20, image riêng), cổng 3100; embedding EmbeddingGemma chạy trong process | ECS Fargate (0,5 vCPU, 2 GB), mặc định 0 task, bật khi demo; API gọi qua Cloud Map (DNS private); queue SQS + DLQ giữ event 14 ngày | ✅ · ✅ (bật tay) |
| Database quan hệ | PostgreSQL 16 thêm pgvector (`infra/postgres-pgvector`) | Amazon RDS for PostgreSQL 16 (`db.t4g.micro`, 20 GB gp3 tự tăng tới 50 GB, một AZ, backup 7 ngày, TLS `DB_SSL=require`); extension `vector`, `pg_trgm`, `unaccent` | ✅ · ✅ |
| Message queue | RabbitMQ 3 (`rabbitmq:3-management-alpine`), exchange `hr.events` | Amazon SQS, mỗi đích một queue + DLQ (notification, `identity`, `assistant`). Chưa có SNS fan-out: API gửi thẳng vào queue của đích (`src/messaging/sqs.ts`) | ✅ · ✅ |
| Identity provider | Keycloak 26.0.7, realm `hr`, client `hr-web`; OTP bắt buộc với role `hr`, `admin` | Amazon Cognito User Pool, Managed Login, MFA TOTP bắt buộc mọi tài khoản (Cognito không bắt theo nhóm, [ADR-17](adr/ADR-17-authentication.md)); nhóm `employee`, `hr`, `admin` (MANAGER suy ra, không có nhóm) | ✅ · ✅ |
| Dịch vụ gửi email | Mailpit v1.21 (hộp thư giả lập, SMTP :1025, giao diện :8025) | Amazon SES, sandbox | ✅ · 🟡 |
| Object storage | S3Mock 3.3.0 (`adobe/s3mock`, :9090) | Amazon S3: bucket tài liệu và bucket file hồ sơ riêng, chặn public, mã hóa SSE-KMS; bucket web mã hóa SSE-S3 | ✅ · ✅ |
| Secret manager | Biến môi trường trong `docker-compose.yml` (khóa dev) | AWS Secrets Manager + AWS KMS (mật khẩu DB từng service, khóa mã hóa trường nhạy cảm, khóa mã hóa API key trợ lý, token nội bộ assistant); thiếu secret hoặc dùng khóa dev thì production không khởi động | ✅ · ✅ |
| Logging & metrics | Log JSON của container có `traceId`, `otelTraceId` | CloudWatch Logs (giữ 14 ngày), dashboard 7 biểu đồ SLI, cảnh báo DLQ, CPU và kết nối RDS gửi qua SNS email | ✅ · ✅ |
| Truy vết phân tán | OpenTelemetry → Jaeger 1.62 (`docker compose --profile observability`, giao diện :16686) | AWS X-Ray qua container phụ ADOT collector trong mỗi task ECS | ✅ · ✅ (đang giảm số trace của vòng poll outbox để giảm chi phí) |
| Cổng ra internet cho mạng riêng | – | NAT instance `t4g.nano` (thay NAT Gateway để giảm chi phí) | ✅ |
| CDN + WAF | – | CloudFront; **chưa bật WAF** ở staging | 🟡 |
| LLM API | Như cloud, key do ADMIN dán trong ứng dụng | Claude, Google Gemini, DeepSeek qua adapter ([ADR-16](adr/ADR-16-policy-assistant.md)); key lưu mã hóa trong `assistant.llm_config` | ✅ |
| Hạ tầng bằng code | – | Terraform, state trên S3 + khóa DynamoDB | ✅ |
| Kiểm soát chi phí | – | AWS Budgets 50 USD/tháng, cảnh báo ở 25/40/50 USD | ✅ |

## 7. Sơ đồ hiện tại – local

```mermaid
flowchart LR
  browser([Trình duyệt])
  web[web<br/>nginx 1.27 + React build<br/>:5173]
  api[api<br/>Node 20 · NestJS 10<br/>:3000]
  worker[worker<br/>Node 20 · identity sync, job]
  notif[notification<br/>Node 20 · nodemailer]
  asst[assistant<br/>Node 20 · :3100]
  db[(db<br/>PostgreSQL 16 + pgvector<br/>:5432)]
  mq[[rabbitmq 3<br/>:5672 · UI :15672]]
  kc[keycloak 26.0.7<br/>:8080]
  mp[mailpit v1.21<br/>SMTP :1025 · UI :8025]
  s3[s3mock 3.3.0<br/>:9090]
  jg[jaeger 1.62<br/>profile observability]
  seed[seed<br/>chạy một lần]

  browser --> web
  browser -- /api/v1 --> api
  browser -- đăng nhập --> kc
  browser -- PUT file, link ký sẵn --> s3
  api -- JWKS --> kc
  api --> db
  api --> s3
  api -- hỏi đáp --> asst
  api -- publisher confirm --> mq
  mq --> worker -- quản lý tài khoản --> kc
  mq --> notif --> mp
  mq --> asst --> s3
  worker & notif & asst --> db
  api & worker & notif & asst -. trace .-> jg
  seed --> db
```

Môi trường local chạy bằng `docker compose up -d --build` (project `hr-platform`):

| Service | Image / build | Cổng | Ghi chú |
|---|---|---|---|
| db | `infra/postgres-pgvector` (postgres:16-alpine thêm pgvector) | 5432 | Volume `db-data` |
| keycloak | `quay.io/keycloak/keycloak:26.0.7` | 8080 | Import `keycloak/realm-hr.json`, 4 tài khoản demo |
| rabbitmq | `rabbitmq:3-management-alpine` | 5672, 15672 | Healthcheck `rabbitmq-diagnostics ping` |
| mailpit | `axllent/mailpit:v1.21` | 1025, 8025 | Chấp nhận SMTP auth không TLS (chỉ local) |
| s3mock | `adobe/s3mock:3.3.0` | 9090 | Giả lập S3 cho tài liệu và file hồ sơ |
| api | `backend/Dockerfile` (Node 20 alpine, user `node`) | 3000 | Chạy migration rồi khởi động; healthcheck `/api/v1/health` |
| worker | `backend/Dockerfile`, `node dist/worker/main.js` | – | `restart: unless-stopped` |
| notification | `services/notification/Dockerfile` | – | Gửi SMTP tới Mailpit |
| assistant | `services/assistant/Dockerfile` | 3100 | Nạp model embedding khi khởi động |
| web | `frontend/Dockerfile` (build Vite → nginx-unprivileged) | 5173 → 8080 | Mọi đường dẫn trả `index.html` |
| seed | `backend/Dockerfile`, `node dist/database/seed.js` | – | Bỏ qua nếu đã có dữ liệu |
| jaeger | `jaegertracing/all-in-one:1.62.0` | 16686, 4318 | Chỉ chạy với `--profile observability` |

## 8. Sơ đồ hiện tại – cloud staging (AWS)

Web và API dùng chung một domain CloudFront, nên không có CORS và không lỗi mixed content ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)). Địa chỉ và cách đăng nhập nằm ở
[deploy của từng tính năng](../features/README.md), [staging-readiness](../cloud/staging-readiness.md).

```mermaid
flowchart TB
  user([Trình duyệt]) --> cf[CloudFront]
  cf -- mặc định --> s3web[(S3 – web tĩnh)]
  cf -- /api/* --> alb
  user -- đăng nhập, MFA --> cog[Cognito User Pool]
  subgraph vpc[VPC 10.0.0.0/16 – ap-southeast-1, 2 AZ]
    subgraph pub[Subnet public]
      alb[ALB – chỉ nhận từ CloudFront]
      nat[NAT instance t4g.nano]
    end
    subgraph priv[Subnet private]
      api[ECS – API 1–5 task<br/>+ ADOT]
      worker[ECS – worker<br/>+ ADOT]
      notif[ECS – notification<br/>+ ADOT]
      asst[ECS – assistant<br/>+ ADOT, Cloud Map]
      rds[(RDS PostgreSQL 16<br/>+ pgvector)]
    end
  end
  alb --> api
  api & worker & notif & asst --> rds
  api -- gửi thẳng từng queue --> sqs[[SQS: notification, identity, assistant<br/>mỗi queue một DLQ]]
  sqs --> notif -- SES API --> ses[Amazon SES]
  sqs --> worker -- API quản trị --> cog
  sqs --> asst
  api -- hỏi đáp --> asst -- qua NAT --> llm[LLM API]
  api -- tài liệu --> s3doc[(S3 – tài liệu, SSE-KMS)]
  api -- file hồ sơ --> s3prof[(S3 – hồ sơ, SSE-KMS)]
  asst -- đọc file --> s3doc
  api & worker & notif & asst -.-> sm[Secrets Manager + KMS]
  api & worker & notif & asst -.-> cw[CloudWatch Logs, dashboard, alarm]
  api & worker & notif & asst -.-> xr[X-Ray]
  api & worker & notif & asst --> nat
```

Về chi phí, dự toán danh định là ~94 USD/tháng nếu mọi thứ chạy 24/7, vượt ngân sách; thực tế nhóm giữ ở ~36–40 USD/tháng nhờ chỉ bật
compute và RDS khi kiểm thử hoặc demo (chi tiết và hóa đơn từng ngày nằm ở [cloud/mapping.md mục 3](../cloud/mapping.md)).

## 9. CI/CD hiện tại

Luồng đầy đủ kèm sơ đồ, cách rollback và vị trí của Terraform được mô tả ở [cloud/deploy-flow.md](../cloud/deploy-flow.md). Terraform **không** chạy trong pipeline; người phụ trách chạy `terraform apply` bằng tay sau khi TV1 duyệt plan.

| Bước | Công cụ | Trạng thái |
|---|---|---|
| Bảo vệ `dev`, `main` | GitHub ruleset (chỉ qua PR, 1 duyệt của code owner, chỉ nhóm trưởng bỏ qua), CODEOWNERS | ✅ |
| CI mọi PR (`ci.yml`) | GitHub Actions: Node 20, `npm ci`, lint, unit test (backend); e2e với Postgres thật và kiểm tra `docs/openapi.yaml` khớp code; test notification và assistant (kiểm cả việc không import code `backend/`); build frontend; build và quét Trivy 3 image (chặn lỗ hổng CRITICAL) | ✅ |
| Deploy staging (`deploy-staging.yml`) | Tự chạy khi merge vào `dev` (bỏ qua commit chỉ đổi tài liệu); OIDC vào AWS, push 3 image lên ECR, chạy migration bằng task ECS, cập nhật 4 service ECS, upload web lên S3, kiểm `/api/v1/health` qua CloudFront. Chạy tay được với `image_tag` cũ để rollback | ✅ |
| Phát hành | Tag `week-NN` + GitHub Release trên `main` | ✅ |

## 10. Bảo mật và quan sát hiện tại

| Nội dung | Đang có | Còn thiếu |
|---|---|---|
| Đăng nhập | OIDC + PKCE (Keycloak local, Cognito staging); API kiểm chữ ký bằng `jose`, issuer, client; MFA TOTP (HR, ADMIN local; mọi tài khoản trên Cognito); khóa tài khoản và thu hồi phiên khi nghỉ việc, mời tài khoản mới (UC8) | Kiểm chứng trên staging có ảnh cho FR-8.1 → FR-8.5, FR-8.7 (SRS ghi "Một phần", chờ smoke test) |
| Phân quyền | `AuthGuard` toàn cục + `@Roles` + kiểm tra theo dữ liệu trong service; vai trò HR/ADMIN lấy từ database, đồng bộ sang nhóm IdP ([ADR-18](adr/ADR-18-authorization.md)); [ma trận](../security/access-control-matrix.md) | Ca kiểm thử cho các API thêm sau tuần 9 ([security-test-cases](../business/security-test-cases.md)) |
| Dữ liệu nhạy cảm | AES-256-GCM (`FieldCrypto`) với khóa từ Secrets Manager, audit `VIEW_SENSITIVE`; API key LLM mã hóa, chỉ hiện 4 ký tự cuối | – |
| TLS | HTTPS ở CloudFront; TLS tới RDS (`DB_SSL=require`); ALB nhận HTTP chỉ từ CloudFront | Custom domain + chứng chỉ ACM (chỉ production) |
| Image | API, web chạy non-root; quét Trivy trong CI | – |
| Chống lạm dụng | Giới hạn tần suất theo người dùng (100 request/phút, tìm kiếm 20/phút, trợ lý 10/phút và 100/ngày, ghi hồ sơ 30/phút và 300/ngày, xem nhạy cảm 100/giờ, tải file); body tối đa 64 KiB | WAF; cảnh báo dashboard từ log `rate_limit_abuse`, `sensitive_scrape_suspected` (AC-1.14.5) |
| Header bảo mật | API: CSP, `nosniff`, chặn iframe, HSTS khi production; web (nginx): CSP, `nosniff`, chặn iframe | – |
| File hồ sơ | Bucket riêng, kiểm loại theo nội dung, tải xuống qua API, tên file gốc không vào log; SSE-KMS | – |
| Log, metric, trace | CloudWatch Logs, dashboard SLI (ALB 5xx, độ trễ, độ sâu queue, DLQ, RDS, ECS, outbox tồn), cảnh báo qua SNS email; X-Ray | Ảnh dashboard khi có tải thật (tuần 13); email cảnh báo chỉ tới được khi người nhận xác nhận đăng ký SNS |

## 11. Năng lực và chi phí

| Chỉ số | Ước tính | Đủ không |
|---|---|---|
| Lưu lượng | 50 request/giây thiết kế, 10 thực tế | ECS Fargate 0,5 vCPU, 1–5 task tự co giãn + ALB ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)); số đo thật: load test tuần 13 |
| Database | ~25.000 đơn/năm, ~1,25 triệu dòng audit/năm ([audit-volume-report](../testing/audit-volume-report.md)) | `db.t4g.micro`, 20 GB tự tăng tới 50 GB |
| File | ~2 GB tài liệu; file hồ sơ tối đa 200 MiB mỗi người (thực tế vài MB) | S3 tier chuẩn |
| Chi phí staging | ~94 USD/tháng danh định nếu chạy 24/7; thực tế ~36–40 USD/tháng nhờ tắt ngoài giờ ([mapping.md](../cloud/mapping.md)) | Trần ≤ 50 USD (NFR-7.1); AWS Budgets cảnh báo 25/40/50 USD |

## 12. Việc còn mở

| Chức năng | Cần làm | Ai, khi nào |
|---|---|---|
| Email trên staging | Xác minh địa chỉ gửi SES (và người nhận, khi còn sandbox) để email tới hộp thư | TV3, trước demo |
| Web application firewall | Bật ở staging hay chỉ production; hiện chưa bật | TV3 |
| Fan-out event | SNS topic `hr-events` trước các queue SQS ([ADR-15](adr/ADR-15-service-extraction.md) mục 3); hiện API gửi thẳng từng queue | Sau MVP |
| Chi phí X-Ray | Bớt trace gốc của vòng poll outbox (instrumentation `pg` chỉ tạo span khi có span cha) | TV1, tuần 13 |
| ~~Cloud provider và dịch vụ cụ thể~~ | Đã chốt: AWS ([ADR-12](adr/ADR-12-cloud-provider.md)), API trên ECS Fargate + ALB ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)) | – |
| ~~Dịch vụ gửi email trên cloud~~ | Đã chốt: Amazon SES | – |
| ~~Logging & metrics~~ | Đã có dashboard và cảnh báo trong Terraform (`dashboard.tf`, `ses_alarms.tf`) | – |
| ~~LLM API và nơi lưu vector~~ | Đã chốt 23/11 ở [ADR-16](adr/ADR-16-policy-assistant.md): pgvector trong PostgreSQL, LLM do ADMIN chọn qua adapter (demo DeepSeek), embedding EmbeddingGemma | – |
