# SAD phần 1 – Kiến trúc hệ thống – HRHelper (HR Enterprise Platform)

Tài liệu mô tả hệ thống **nhìn từ bên ngoài**: gồm những khối nào, nói chuyện với ai, chạy ở đâu, bảo mật hạ tầng, sẵn sàng,
phục hồi, quan sát, CI/CD và chi phí. Bên trong từng khối nằm ở [kiến trúc phần mềm](SAD-2-software-architecture.md).

Tài liệu có hai phần:

- **Phần I – Kiến trúc tổng quan:** chỉ nói khối nào làm chức năng gì, **không gắn công cụ**. Phần này ổn định, đổi công cụ
  (vd đổi cloud provider) không phải sửa.
- **Phần II – Kiến trúc hiện tại:** từng khối đang dùng **công cụ, framework, phiên bản** nào, ở local và trên cloud.

Cập nhật: 6/11/2026 (tuần 9). Trạng thái: ✅ đã chạy · 🟡 đang làm / đang review · ⬜ chưa làm.

---

# Phần I – Kiến trúc tổng quan

## 1. Yêu cầu dẫn dắt kiến trúc

| Yêu cầu | Giá trị | Ảnh hưởng tới kiến trúc |
|---|---|---|
| Quy mô | ~2.000 nhân viên, tăng tới 10.000 không đổi kiến trúc | Một database quan hệ, không cần chia nhỏ |
| Tải | Trung bình ≈ 0,5 request/giây, cao điểm ≈ 10, thiết kế cho 50 | 2 instance ứng dụng là đủ; không cần orchestrator phức tạp (ADR-06) |
| Hiệu năng | p95 < 300 ms đọc, < 500 ms ghi, tìm kiếm < 1 s | Ứng dụng và database cùng vùng; cache dữ liệu tham chiếu (ADR-07) |
| Sẵn sàng | 99,5%/tháng | 2 instance sau load balancer; database một vùng có backup (ADR-06) |
| Phục hồi | RPO ≤ 1 giờ, RTO ≤ 4 giờ, không mất đơn đã gửi | Database managed có backup tự động và khôi phục theo thời điểm (ADR-00) |
| Bảo mật | Dữ liệu nhạy cảm, 100% thao tác nhạy cảm có audit | Mã hóa tầng ứng dụng, audit append-only, TLS mọi kết nối (ADR-08, ADR-09) |
| Chi phí | < 100 USD/tháng cho staging | Dịch vụ tier nhỏ nhất, tắt môi trường ngoài giờ demo |
| Đội ngũ | 4 người, 10 tuần, không có người vận hành | Ưu tiên dịch vụ managed (ADR-00) |

Nguồn: [NFR và workload tuần 5](../progress/tuan-05/README.md), [SRS mục 6](../requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr).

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
  llm[LLM API: Claude, Gemini, DeepSeek]
  payroll[Hệ thống Payroll<br/>ngoài phạm vi v1]

  emp & mgr & hr & adm -- trình duyệt, HTTPS --> sys
  sys -- đăng nhập, kiểm token --> idp
  sys -- thông báo đơn nghỉ --> mail
  sys -. trợ lý chính sách, tuần 12 .-> llm
  sys -. file nghỉ phép hằng đêm, sau MVP .-> payroll
```

| Hệ thống ngoài | Cách tích hợp | Đồng bộ? | Khi lỗi |
|---|---|---|---|
| Identity provider (OIDC) | Redirect đăng nhập + kiểm chữ ký token bằng khóa công khai (JWKS) | Đồng bộ | Không đăng nhập mới được; token còn hạn vẫn dùng |
| Dịch vụ gửi email | Queue → worker gọi SMTP | Bất đồng bộ | Gửi lại; lỗi đưa vào hàng đợi chết (DLQ); trạng thái đơn không đổi |
| Object storage | Tải lên bằng link ký sẵn (presigned URL); tải xuống qua API để kiểm quyền mỗi lần (ADR-13) | Tải lên đồng bộ, xử lý sau bất đồng bộ | Metadata "pending" tới khi file có thật |
| LLM API do ADMIN chọn: Claude, Google Gemini, DeepSeek ([ADR-16](adr/ADR-16-policy-assistant.md)) | REST có timeout 10 s, gọi từ assistant service qua adapter | Đồng bộ | Hết thời gian, lỗi hoặc thiếu khóa thì trả danh sách tài liệu liên quan |
| Payroll | File CSV hằng đêm | Batch | Chạy lại được, idempotent theo ngày |

Chi tiết: [integration và xử lý lỗi tuần 6](../progress/tuan-06/TV4_Duy.md).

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
  end

  browser --> cdn --> web
  browser -- /api/v1 --> lb --> api
  browser -- đăng nhập --> idp
  api --> db
  api -- outbox → publisher --> queue --> worker --> mail
  api -- kiểm token --> idp
  api -- link ký sẵn --> storage
  api & worker -. secret khi khởi động .-> secrets
  api & worker -. log, metric .-> obs
```

| Khối | Chức năng | Mở rộng |
|---|---|---|
| Web app | Giao diện cho 4 vai trò, build ra file tĩnh | CDN |
| Ứng dụng API | Toàn bộ nghiệp vụ, REST `/api/v1`, ghi outbox và đẩy event | 2 instance, không giữ phiên trong bộ nhớ |
| Worker | Nhận event, gửi email; job áp dụng điều chuyển tới ngày (5 phút một lần); sau này trích text tài liệu | Thêm instance khi queue dồn; job dùng `SKIP LOCKED` nên nhiều instance vẫn an toàn |
| Database quan hệ | Dữ liệu giao dịch, audit, outbox | Tăng tier; replica đọc khi cần |
| Message queue | Chuyển event từ outbox sang worker | Dịch vụ managed |
| Object storage | File tài liệu chính sách; file hồ sơ nhân viên ở bucket riêng (quyền đọc, thời hạn giữ khác) | Dịch vụ managed |
| Identity provider | Đăng nhập OIDC, nhóm người dùng | Dịch vụ managed |
| Secret manager | Mật khẩu database, khóa mã hóa trường nhạy cảm | Dịch vụ managed |
| Logging & metrics | Log tập trung, dashboard, cảnh báo | Dịch vụ managed |

API không giữ phiên đăng nhập (stateless JWT), nên thêm instance không cần sticky session.

## 4. Vùng triển khai

- **Biên (public):** chỉ CDN và load balancer nhận traffic từ internet, bắt buộc HTTPS.
- **Ứng dụng và dữ liệu (private):** API, worker, database, queue không có địa chỉ public; database chỉ nhận kết nối từ API và
  worker; ra internet (gọi identity provider, email) qua một cổng ra kiểm soát được.
- **Một vùng (region)** cho version 1; database một vùng có backup và khôi phục theo thời điểm. Nhiều vùng là việc sau MVP.

| Môi trường | Mục đích | Dữ liệu | Triển khai |
|---|---|---|---|
| Local | Phát triển, demo trên máy, e2e test | Giả lập 2.000 nhân viên | Container trên một máy |
| Staging | Kiểm thử trên cloud, demo cho giảng viên | Giả lập | Hạ tầng bằng code + pipeline deploy tự động |
| Production | Chỉ mô tả, không triển khai trong đồ án | – | Như staging, nhiều vùng |

## 5. Nguyên tắc xuyên suốt

**Bảo mật hạ tầng**

| Lớp | Nguyên tắc |
|---|---|
| Biên | HTTPS bắt buộc; web application firewall chặn tấn công phổ biến |
| Mạng | Database, worker ở mạng riêng; chỉ load balancer nhận traffic ngoài |
| Danh tính | OIDC + PKCE; ứng dụng không giữ mật khẩu người dùng |
| Dữ liệu | Mã hóa khi truyền (TLS) và khi lưu; trường nhạy cảm mã hóa thêm ở tầng ứng dụng (ADR-08) |
| Secret | Không nằm trong code hay image; lấy từ secret manager lúc khởi động; thiếu secret thì không khởi động |
| Pipeline | CI dùng danh tính tạm thời (OIDC), không có khóa truy cập lâu dài; image được quét lỗ hổng |
| Truy vết | Audit log append-only (ADR-09) |

**Sẵn sàng và phục hồi**

| Tình huống | Cách chịu đựng | Mục tiêu |
|---|---|---|
| Một instance API chết | Load balancer chuyển sang instance còn lại | Tỷ lệ lỗi < 1% |
| Deploy phiên bản mới | Thay lần lượt từng instance; migration chạy trước, tương thích ngược | Không dừng dịch vụ |
| Queue ngừng | Event chờ trong bảng outbox, gửi lại khi queue sống | Không mất thông báo |
| Dịch vụ email lỗi | Message vào DLQ, trạng thái đơn không đổi | Không ảnh hưởng duyệt đơn |
| Database hỏng | Khôi phục theo thời điểm từ backup tự động | RPO ≤ 1 giờ, RTO ≤ 4 giờ |
| Identity provider lỗi | Phiên còn hạn vẫn dùng; khóa công khai được cache | Chỉ ảnh hưởng đăng nhập mới |

**Quan sát:** mỗi request có mã truy vết (traceId) xuyên suốt log; metric request/giây, p95, tỷ lệ lỗi 5xx, độ dài queue,
event outbox chưa gửi; cảnh báo theo SLO 99,5% và theo chi phí.
Truy vết phân tán (ADR-15 bước 4): OpenTelemetry trên API, worker, notification và assistant; `traceparent` đi qua outbox và
queue, nên một trace trên Jaeger (local, `docker compose --profile observability`) nối request duyệt đơn với email được gửi.
Log JSON có `otelTraceId` để đi từ log sang trace. Staging gửi trace sang X-Ray: API qua ADOT sidecar trên ECS Fargate (`infra/staging/tracing.tf`), các task ECS khác tương tự.

**Phát hành:**

```mermaid
flowchart LR
  br[Nhánh việc] -- review trên nhánh, đạt mới mở PR --> pr[PR vào dev]
  pr -- CI: lint, test, build, quét image --> dev[dev]
  dev -- pipeline deploy --> stg[Staging]
  dev -- PR thứ 2 hằng tuần --> main[main]
  main -- tag week-NN --> rel[Release theo tuần]
```

---

# Phần II – Kiến trúc hiện tại

## 6. Công cụ và framework theo khối

| Khối (Phần I) | Local (đang chạy) | Cloud staging (đề xuất ADR-12, đang review) | Trạng thái |
|---|---|---|---|
| Web app | React 18 + React Router 6, build bằng Vite 5, TypeScript 5; phục vụ bằng nginx 1.27 (alpine) | Amazon S3 + Amazon CloudFront | ✅ local · ⬜ cloud |
| Đăng nhập trên web | `oidc-client-ts` 3 (Authorization Code + PKCE, token trong `sessionStorage`) | như local, trỏ sang Cognito Hosted UI | ✅ · 🟡 hỗ trợ Cognito |
| Ứng dụng API | Node.js 20 (alpine), NestJS 10 + Express, TypeORM 0.3, `class-validator`, `@nestjs/swagger`, `jose` 5 (kiểm JWT) | Amazon ECS Fargate (0,5 vCPU, 1 GB) sau Application Load Balancer (ALB) và CloudFront (ADR-19) | ✅ local · ⬜ cloud |
| Worker | Cùng image API, lệnh `node dist/worker/main.js`; `amqplib` (RabbitMQ), `nodemailer` (SMTP) | Amazon ECS Fargate (1 task 0,25 vCPU) | ✅ local · ⬜ cloud |
| Database quan hệ | PostgreSQL 16 (`postgres:16-alpine`) | Amazon RDS for PostgreSQL 16 (`db.t4g.micro`, 20 GB gp3, backup 7 ngày) | ✅ local · ⬜ cloud |
| Message queue | RabbitMQ 3 (`rabbitmq:3-management-alpine`) | Amazon SQS + DLQ (cần adapter, nhánh `feat/queue-adapter`) | ✅ local · ⬜ cloud |
| Identity provider | Keycloak 26.0.7, realm `hr`, client `hr-web` | Amazon Cognito User Pool, 4 nhóm `employee`, `manager`, `hr`, `admin` | ✅ local · 🟡 code hỗ trợ (`feat/auth-cognito`) |
| Dịch vụ gửi email | Mailpit v1.21 (hộp thư giả lập) | **Chưa chọn** dịch vụ SMTP | ✅ local · ⬜ cloud |
| Object storage | – | Amazon S3 (chặn public access, mã hóa SSE) | ⬜ tuần 10 |
| Secret manager | Biến môi trường trong `docker-compose.yml` (khóa dev) | AWS Secrets Manager + AWS KMS | 🟡 code fail-fast (`feat/secret-config`) |
| Logging & metrics | Log console của container, traceId (`X-Trace-Id`) | Amazon CloudWatch Logs + Alarms (retention 14 ngày) | ✅ traceId · ⬜ cloud |
| Cổng ra internet cho mạng riêng | – | NAT instance `t4g.nano` (thay NAT Gateway để giảm chi phí) | ⬜ |
| CDN + WAF | – | CloudFront; WAF **chưa quyết định** bật ở staging | ⬜ |
| Hạ tầng bằng code | – | Terraform (state trên S3 + DynamoDB lock) | 🟡 nhánh `infra/terraform-staging` |
| Kiểm soát chi phí | – | AWS Budgets, cảnh báo 25/40/50 USD | ⬜ |

Tên dịch vụ AWS là **đề xuất** của TV3 trong ADR-12 (nhánh `docs/adr-12-cloud-provider`), chưa chốt; Phần I không phụ thuộc
vào lựa chọn này.

## 7. Sơ đồ hiện tại – local

```mermaid
flowchart LR
  browser([Trình duyệt])
  web[web<br/>nginx 1.27 + React build<br/>:5173]
  api[api<br/>Node 20 · NestJS 10<br/>:3000]
  worker[worker<br/>Node 20 · amqplib · nodemailer]
  db[(db<br/>PostgreSQL 16<br/>:5432)]
  mq[[rabbitmq 3<br/>:5672 · UI :15672]]
  kc[keycloak 26.0.7<br/>:8080]
  mp[mailpit v1.21<br/>SMTP :1025 · UI :8025]
  seed[seed<br/>chạy một lần]

  browser --> web
  browser -- /api/v1 --> api
  browser -- đăng nhập --> kc
  api -- JWKS --> kc
  api --> db
  api -- publisher confirm --> mq --> worker --> mp
  worker --> db
  seed --> db
```

Chạy bằng `docker compose up -d --build` (project `hr-platform`):

| Service | Image / build | Cổng | Ghi chú |
|---|---|---|---|
| db | `postgres:16-alpine` | 5432 | Volume `db-data` |
| keycloak | `quay.io/keycloak/keycloak:26.0.7` | 8080 | Import `keycloak/realm-hr.json`, 4 tài khoản demo |
| rabbitmq | `rabbitmq:3-management-alpine` | 5672, 15672 | Healthcheck `rabbitmq-diagnostics ping` |
| mailpit | `axllent/mailpit:v1.21` | 1025, 8025 | Chấp nhận SMTP auth không TLS (chỉ local) |
| api | `backend/Dockerfile` (Node 20 alpine, user `node`) | 3000 | Chạy migration rồi khởi động; healthcheck `/api/v1/health` |
| worker | `backend/Dockerfile`, `node dist/worker/main.js` | – | `restart: unless-stopped` |
| web | `frontend/Dockerfile` (build Vite → nginx) | 5173 | Mọi đường dẫn trả `index.html` |
| seed | `backend/Dockerfile`, `node dist/database/seed.js` | – | Bỏ qua nếu đã có dữ liệu |

## 8. Sơ đồ đích – cloud staging (đề xuất AWS)

```mermaid
flowchart TB
  user([Trình duyệt]) --> cf[CloudFront CDN]
  cf --> s3web[(S3 – web tĩnh)]
  cf -- /api/* --> alb[ALB – Public Subnet]
  user -- đăng nhập --> cog[Cognito User Pool]
  subgraph vpc[VPC – ap-southeast-1]
    subgraph pub[Subnet public]
      alb
      nat[NAT instance t4g.nano]
    end
    subgraph priv[Subnet private]
      ecs_api[ECS Fargate – API]
      ecs[ECS Fargate – worker & notif]
      rds[(RDS PostgreSQL 16)]
    end
  end
  alb --> ecs_api
  ecs_api --> rds
  ecs_api --> nat
  ecs --> nat
  ecs --> rds
  ecs_api --> sqs[[SQS + DLQ]] --> ecs
  ecs_api & ecs -.-> sm[Secrets Manager + KMS]
  ecs_api & ecs -.-> cw[CloudWatch]
  ecs_api -- file tài liệu --> s3doc[(S3 – tài liệu)]
  ecs_api -- file hồ sơ --> s3prof[(S3 – hồ sơ, lifecycle 30 ngày)]
```

Dự toán theo bản đề xuất mới nhất của ADR-12: ~57 USD/tháng nếu chạy 24/7, dưới trần 100 USD; giảm thêm bằng cách tắt NAT và
worker ngoài giờ demo. Con số chốt khi ADR-12 được merge.

## 9. CI/CD hiện tại

| Bước | Công cụ | Trạng thái |
|---|---|---|
| Bảo vệ `dev`, `main` | GitHub ruleset (chỉ qua PR, chỉ nhóm trưởng merge), CODEOWNERS | ✅ |
| CI mọi PR | GitHub Actions `ci.yml`: Node 20, `npm ci`, `npm run lint`, `npm test` (backend), e2e với Postgres thật và kiểm tra `docs/openapi.yaml` khớp code (từ 25/11), test assistant, `npm run build` (frontend), build và quét Trivy 3 image | ✅ |
| Build + quét image | Docker Buildx, Trivy (chặn lỗ hổng CRITICAL) | 🟡 nhánh `ci/docker-images` |
| Deploy staging | GitHub Actions + OIDC vào AWS, push ECR, chạy migration trên ECS, cập nhật ECS API/Worker/Assistant, upload S3, kiểm `/api/v1/health` qua CloudFront | 🟡 nhánh `ci/deploy-staging` |
| Phát hành | Tag `week-NN` + GitHub Release trên `main` (đã có `week-08`) | ✅ |

## 10. Bảo mật và quan sát hiện tại

| Nội dung | Đang có | Còn thiếu |
|---|---|---|
| Đăng nhập | Keycloak OIDC + PKCE; API kiểm chữ ký bằng `jose`, issuer, client `azp` | Cognito trên staging (🟡) |
| Phân quyền | `AuthGuard` toàn cục + `@Roles` + kiểm tra theo dữ liệu trong service; [ma trận](../security/access-control-matrix.md) | e2e cho mọi dòng ma trận (tuần 9) |
| Dữ liệu nhạy cảm | AES-256-GCM (`FieldCrypto`), audit `VIEW_SENSITIVE` | Khóa từ Secrets Manager/KMS |
| TLS | – (local) | TLS tới database (`DB_SSL`, 🟡), HTTPS ở CloudFront (ALB nhận từ CloudFront qua prefix list) |
| Image | User `node` không phải root (API) | Quét Trivy, web chạy non-root (🟡) |
| Chống lạm dụng | Giới hạn tần suất theo người dùng (100 request/phút, tìm kiếm 20/phút, ghi hồ sơ 30/phút và 300/ngày, xem nhạy cảm 100/giờ, tải file); body tối đa 64 KiB | Cảnh báo dashboard từ log `rate_limit_abuse`, `sensitive_scrape_suspected` (TV3, AC-1.14.5) |
| Header bảo mật | API: CSP, `nosniff`, chặn iframe, HSTS khi production; web (nginx): CSP, `nosniff`, chặn iframe | Kiểm CSP của web với domain API, Cognito trên staging |
| File hồ sơ | Bucket riêng `PROFILE_STORAGE_BUCKET`, kiểm loại theo nội dung, tải xuống qua API, tên file gốc không vào log | Bucket staging: chặn public, SSE-KMS, lifecycle theo tag, CORS cho PUT (TV3, `infra/profile-files`) |
| Log | Log console, traceId trong mọi response lỗi | CloudWatch, dashboard, cảnh báo |

## 11. Năng lực và chi phí

| Chỉ số | Ước tính | Đủ không |
|---|---|---|
| Lưu lượng | 50 request/giây thiết kế, 10 thực tế | ECS Fargate 0,5 vCPU (1–5 task qua autoscaling) + ALB dư sức (ADR-19) |
| Database | ~25.000 đơn/năm, ~1,25 triệu dòng audit/năm | `db.t4g.micro`, 20 GB |
| File | ~2 GB tài liệu; file hồ sơ tối đa 200 MiB mỗi người (thực tế vài MB) | S3 tier chuẩn |
| Chi phí staging | ~77,25 USD/tháng chạy 24/7 (thực tế ~20–26 USD/tháng nhờ tắt ngoài giờ) | Trần < 50 USD (NFR-7.1); AWS Budgets cảnh báo |

## 12. Chưa quyết định

| Chức năng | Cần chọn | Khi nào |
|---|---|---|
| Cloud provider và dịch vụ cụ thể | Chốt bảng mục 6 | ADR-12, tuần 9 |
| Dịch vụ gửi email trên cloud | Nhà cung cấp SMTP, xác thực domain gửi | Tuần 9–10 |
| Web application firewall | Bật ở staging hay chỉ production | Tuần 10 |
| Logging & metrics | Dashboard, ngưỡng cảnh báo cụ thể | Tuần 10–11 |
| ~~LLM API và nơi lưu vector~~ | Đã chốt 23/11 ở [ADR-16](adr/ADR-16-policy-assistant.md): pgvector trong PostgreSQL, LLM do ADMIN chọn qua adapter (demo DeepSeek), embedding EmbeddingGemma | Tuần 12 |
