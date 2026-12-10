# SAD phần 1 – Kiến trúc hệ thống – HRHelper (HR Enterprise Platform)

Tài liệu này mô tả hệ thống **nhìn từ góc độ bên ngoài**: hệ thống bao gồm những khối nào, giao tiếp với các đối tác/hệ thống nào, triển khai ở đâu, cùng các thiết kế về bảo mật hạ tầng, độ sẵn sàng, khả năng phục hồi, giám sát, CI/CD và chi phí. Cấu trúc bên trong của từng khối được trình bày chi tiết trong tài liệu [kiến trúc phần mềm](SAD-2-software-architecture.md).

Tài liệu được chia làm hai phần chính:

- **Phần I – Kiến trúc tổng quan:** Chỉ mô tả chức năng của từng khối và **không gắn với công cụ cụ thể**. Phần này có tính ổn định cao; khi thay đổi công cụ (ví dụ: đổi nhà cung cấp cloud), nhóm không cần chỉnh sửa phần này.
- **Phần II – Kiến trúc hiện tại:** Mô tả chi tiết từng khối đang sử dụng **công cụ, framework và phiên bản** nào trên cả môi trường local lẫn cloud.

Cập nhật: 10/12/2026 (tuần 13). Nội dung đã được đối chiếu với `docker-compose.yml`, `infra/staging/*.tf`, workflow CI/CD và các biên bản kiểm thử trên `dev`.
Trạng thái: ✅ đã chạy · 🟡 một phần / đang review · ⬜ chưa làm.

---

# Phần I – Kiến trúc tổng quan

## 1. Yêu cầu dẫn dắt kiến trúc

| Yêu cầu | Giá trị | Ảnh hưởng tới kiến trúc |
|---|---|---|
| Quy mô | ~2.000 nhân viên, có thể mở rộng tới 10.000 mà không cần đổi kiến trúc | Sử dụng một cơ sở dữ liệu quan hệ duy nhất, chưa cần phân mảnh (sharding). |
| Tải hệ thống | Trung bình ≈ 0,5 request/giây, cao điểm ≈ 10 request/giây, thiết kế chịu tải tới 50 request/giây | Chỉ cần 2 instance ứng dụng là đủ đáp ứng; không cần bộ điều phối (orchestrator) phức tạp ([ADR-06](adr/ADR-06-availability-50-rps.md)). |
| Hiệu năng | p95 < 300 ms cho thao tác đọc, < 500 ms cho thao tác ghi, tìm kiếm < 1 giây | Đặt ứng dụng và cơ sở dữ liệu trong cùng một vùng (region); cache dữ liệu tham chiếu ([ADR-07](adr/ADR-07-no-redis.md)). |
| Độ sẵn sàng | 99,5%/tháng | Chạy 2 instance phía sau load balancer; cơ sở dữ liệu triển khai trên một vùng kèm cơ chế sao lưu ([ADR-06](adr/ADR-06-availability-50-rps.md)). |
| Khả năng phục hồi | RPO ≤ 1 giờ, RTO ≤ 4 giờ, không làm mất các đơn đã gửi | Sử dụng cơ sở dữ liệu managed có sao lưu tự động và khôi phục theo thời điểm (PITR) ([ADR-00](adr/ADR-00-managed-services.md)). |
| Bảo mật | Chứa dữ liệu nhạy cảm; 100% thao tác nhạy cảm phải có audit log | Mã hóa ở tầng ứng dụng, ghi audit log theo cơ chế chỉ thêm (append-only) và bật TLS cho mọi kết nối ([ADR-08](adr/ADR-08-field-encryption.md), [ADR-09](adr/ADR-09-append-only-audit.md)). |
| Chi phí | ≤ 50 USD/tháng cho môi trường staging (NFR-7.1), giới hạn thẻ thanh toán ở mức 60 USD | Dùng các gói dịch vụ nhỏ nhất, thay NAT Gateway bằng NAT instance và tắt môi trường ngoài giờ demo ([ADR-12](adr/ADR-12-cloud-provider.md), [ADR-19](adr/ADR-19-api-compute-ecs-alb.md)). |
| Đội ngũ | 4 thành viên, thực hiện trong 10 tuần, không có nhân sự vận hành chuyên trách | Ưu tiên sử dụng dịch vụ managed ([ADR-00](adr/ADR-00-managed-services.md)); lõi hệ thống theo kiến trúc modular monolith và chỉ tách 2 service giao tiếp qua event ([ADR-01](adr/ADR-01-modular-monolith.md), [ADR-15](adr/ADR-15-service-extraction.md)). |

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

| Hệ thống ngoài | Cách tích hợp | Đồng bộ hay bất đồng bộ? | Xử lý khi gặp lỗi |
|---|---|---|---|
| Identity Provider (OIDC) | Chuyển hướng (redirect) để đăng nhập và kiểm tra chữ ký token bằng khóa công khai (JWKS). Việc tạo, khóa tài khoản hoặc đổi nhóm quyền được thực hiện qua API quản trị của IdP từ worker (dựa trên event `identity.*`, [ADR-17](adr/ADR-17-authentication.md), [ADR-18](adr/ADR-18-authorization.md)). | Đăng nhập: đồng bộ; quản lý tài khoản: bất đồng bộ | Khi IdP lỗi, người dùng không thể đăng nhập mới nhưng các phiên có token còn hạn vẫn dùng bình thường. Nếu đồng bộ tài khoản bị lỗi, hệ thống sẽ thử lại trước khi đẩy vào DLQ. |
| Dịch vụ gửi email | Đọc thông điệp từ queue → notification service gọi qua SMTP (ở local) hoặc API gửi email của cloud. | Bất đồng bộ | Thử lại tối đa 3 lần với thời gian giãn cách tăng dần (NFR-3.5), sau đó đẩy vào DLQ; trạng thái của đơn nghỉ phép không bị ảnh hưởng. |
| Object Storage | Tải file lên trực tiếp bằng đường dẫn ký sẵn (presigned URL); tải file xuống đi qua API để kiểm tra quyền truy cập ở mỗi lượt tải ([ADR-13](adr/ADR-13-document-storage.md)). | Tải lên: đồng bộ; xử lý hậu kỳ: bất đồng bộ | Bản ghi metadata giữ trạng thái `"pending"` cho đến khi xác nhận file đã tồn tại thực tế trên storage. |
| LLM API do ADMIN chọn: Claude, Google Gemini, DeepSeek ([ADR-16](adr/ADR-16-policy-assistant.md)) | Gọi qua REST API với timeout 10 giây từ assistant service thông qua lớp adapter. | Đồng bộ | Nếu hết thời gian chờ, gặp lỗi hoặc chưa cấu hình khóa, hệ thống sẽ trả về danh sách các tài liệu liên quan để thay thế. |
| Hệ thống Payroll | Xuất file CSV định kỳ hằng đêm. | Batch (theo lô) | Hỗ trợ chạy lại an toàn và đảm bảo tính lũy đẳng (idempotent) theo từng ngày. |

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

| Khối | Chức năng chính | Hướng mở rộng |
|---|---|---|
| Web app | Cung cấp giao diện người dùng cho 4 vai trò, được build thành các file tĩnh. | Phân phối và mở rộng tự động qua CDN. |
| Ứng dụng API | Xử lý toàn bộ nghiệp vụ qua REST `/api/v1`, ghi bảng outbox và đẩy event. | Chạy 2 instance; không lưu trạng thái phiên trong bộ nhớ (stateless). |
| Worker | Dùng chung mã nguồn với API nhưng không mở cổng HTTP. Thực hiện đồng bộ tài khoản sang Identity Provider; chạy các tác vụ định kỳ như áp dụng điều chuyển nhân sự khi tới ngày, hủy đơn của nhân viên đã nghỉ việc, nhắc duyệt đơn chờ (mỗi 5 phút), tính lại số dư và chuyển phép (hằng ngày). | Thêm instance khi hàng đợi bị dồn ứ; các tác vụ dùng `SKIP LOCKED` và khóa advisory nên nhiều instance chạy song song vẫn an toàn. |
| Notification service | Service độc lập ([ADR-15](adr/ADR-15-service-extraction.md)): tiếp nhận event nghỉ phép và hồ sơ; gửi email thông báo chung (BR-15), chống gửi trùng và tự động thử lại khi lỗi. | Chạy 1 instance; nếu service tạm tắt, các event vẫn được giữ an toàn trong queue. |
| Assistant service | Service độc lập ([ADR-15](adr/ADR-15-service-extraction.md), [ADR-16](adr/ADR-16-policy-assistant.md)): tiếp nhận event tài liệu, trích xuất văn bản, chia đoạn (chunking), đánh chỉ mục full-text và vector; trả lời câu hỏi qua mô hình LLM do ADMIN chọn và chỉ tra cứu trên các tài liệu nằm trong phạm vi quyền do API gửi kèm. | Bật lên khi cần demo; nếu service tắt, event sẽ nằm chờ trong queue (lưu giữ tới 14 ngày). |
| Database quan hệ | Lưu trữ dữ liệu giao dịch, audit log, bảng outbox và chỉ mục vector cho trợ lý (mỗi service sử dụng một schema và tài khoản database riêng). | Nâng cấp gói (tier) hoặc bổ sung read replica khi cần thiết. |
| Message queue | Vận chuyển event từ outbox tới worker, notification và assistant (mỗi đích có một queue riêng kèm DLQ). | Sử dụng dịch vụ managed của nền tảng. |
| Object storage | Lưu trữ file tài liệu chính sách và file hồ sơ nhân viên trong các bucket tách biệt (do quyền đọc và thời hạn lưu giữ khác nhau). | Sử dụng dịch vụ managed của nền tảng. |
| Identity provider | Quản lý đăng nhập OIDC, xác thực đa yếu tố (MFA), quy trình quên mật khẩu và nhóm người dùng (đồng bộ từ vai trò trong database, [ADR-18](adr/ADR-18-authorization.md)). | Sử dụng dịch vụ managed của nền tảng. |
| Secret manager | Lưu trữ bảo mật mật khẩu database, khóa mã hóa trường nhạy cảm và khóa mã hóa API key của trợ lý. | Sử dụng dịch vụ managed của nền tảng. |
| Logging & metrics | Thu thập log tập trung, theo dõi trace phân tán, hiển thị dashboard và thiết lập cảnh báo. | Sử dụng dịch vụ managed của nền tảng. |
| LLM API | Sinh câu trả lời cho trợ lý chính sách; nhà cung cấp, model và API key do ADMIN cấu hình trong ứng dụng (FR-6.4). | Dịch vụ bên ngoài, luôn đặt giới hạn timeout 10 giây khi gọi. |

Do ứng dụng API không lưu phiên đăng nhập trong bộ nhớ (stateless JWT), việc bổ sung thêm instance không cần cấu hình sticky session.

## 4. Vùng triển khai

- **Vùng biên (public):** Chỉ có CDN và load balancer tiếp nhận lưu lượng từ internet; mọi kết nối đều bắt buộc sử dụng HTTPS.
- **Vùng ứng dụng và dữ liệu (private):** API, worker, notification, assistant và database đều không có địa chỉ IP công khai. Database chỉ nhận kết nối từ các khối ứng dụng; các khối này khi cần gọi ra internet (Identity Provider, queue, email, LLM) đều phải đi qua một cổng ra được kiểm soát chặt chẽ. Riêng load balancer chỉ nhận lưu lượng từ CDN, không nhận trực tiếp từ internet ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)).
- Phiên bản 1 triển khai trên **một vùng (region)** duy nhất; database đặt tại một vùng kèm cơ chế sao lưu và khôi phục theo thời điểm. Việc mở rộng đa vùng (multi-region) sẽ thực hiện sau giai đoạn MVP.

| Môi trường | Mục đích sử dụng | Dữ liệu | Cách thức triển khai |
|---|---|---|---|
| Local | Phục vụ phát triển, demo trên máy cá nhân và chạy kiểm thử E2E | Dữ liệu giả lập (~2.000 nhân viên) | Chạy qua container trên một máy |
| Staging | Kiểm thử tích hợp trên cloud và demo cho giảng viên | Dữ liệu giả lập | Hạ tầng quản lý bằng code (IaC) kết hợp pipeline deploy tự động |
| Production | Chỉ dừng ở mức thiết kế mô tả, không triển khai trong phạm vi đồ án | – | Tương tự staging nhưng mở rộng ra nhiều vùng (multi-region) |

## 5. Nguyên tắc xuyên suốt

**Bảo mật hạ tầng**

| Lớp bảo mật | Nguyên tắc áp dụng |
|---|---|
| Biên mạng | Bắt buộc dùng HTTPS tại CDN; tường lửa ứng dụng web (WAF) chặn các cuộc tấn công phổ biến (áp dụng ở production; staging hiện chưa bật, xem mục 10). |
| Mạng nội bộ | Database, worker và các service đều nằm trong mạng riêng; chỉ CDN nhận lưu lượng từ bên ngoài, còn load balancer chỉ nhận kết nối từ CDN. |
| Danh tính | Sử dụng OIDC + PKCE; ứng dụng không lưu mật khẩu người dùng; bắt buộc bật MFA cho các vai trò HR và ADMIN ([ADR-17](adr/ADR-17-authentication.md)). |
| Phân quyền | Kiểm tra vai trò tại tầng controller, kiểm tra điều kiện theo dữ liệu tại tầng service và lọc phạm vi truy cập ngay trong câu lệnh SQL ([ADR-18](adr/ADR-18-authorization.md)). |
| Dữ liệu | Mã hóa trên đường truyền (TLS) và khi lưu trữ; các trường nhạy cảm được mã hóa bổ sung tại tầng ứng dụng ([ADR-08](adr/ADR-08-field-encryption.md)). |
| Secret | Không lưu trong mã nguồn hay container image; được nạp từ secret manager khi khởi động; nếu thiếu secret, ứng dụng sẽ từ chối khởi động. |
| Pipeline CI/CD | Sử dụng danh tính tạm thời (OIDC) thay cho khóa truy cập dài hạn; các container image đều phải qua bước quét lỗ hổng bảo mật. |
| Tách biệt service | Mỗi service dùng một tài khoản DB riêng chỉ có quyền trên schema của mình; tuyệt đối không import mã nguồn từ backend (được kiểm tra tự động trong CI) ([ADR-15](adr/ADR-15-service-extraction.md)). |
| Truy vết | Ghi nhận audit log theo cơ chế chỉ ghi thêm (append-only) ([ADR-09](adr/ADR-09-append-only-audit.md)). |

**Sẵn sàng và phục hồi**

| Tình huống sự cố | Cơ chế chịu lỗi | Mục tiêu đảm bảo |
|---|---|---|
| Một instance API gặp sự cố | Load balancer tự động chuyển hướng lưu lượng sang instance còn lại. | Tỷ lệ lỗi < 1% |
| Triển khai phiên bản mới | Cập nhật cuốn chiếu lần lượt từng instance; chạy migration trước và đảm bảo tương thích ngược. | Không gián đoạn dịch vụ |
| Message queue ngừng hoạt động | Các event được lưu chờ trong bảng outbox và tự động gửi lại khi queue hoạt động trở lại. | Không mất thông báo |
| Notification hoặc assistant service tạm tắt | Event vẫn nằm chờ trong queue; khi service khởi động lại sẽ tự động xử lý bù; các nghiệp vụ duyệt đơn hay tải tài liệu vẫn diễn ra bình thường. | Không ảnh hưởng nghiệp vụ lõi |
| Dịch vụ gửi email gặp lỗi | Hệ thống thử lại theo chu kỳ giãn cách, sau đó đưa vào DLQ kèm cảnh báo; trạng thái đơn nghỉ phép không bị thay đổi. | Không ảnh hưởng luồng duyệt đơn |
| LLM lỗi, quá thời gian chờ hoặc thiếu API key | Trợ lý chuyển sang trả về danh sách các tài liệu liên quan (AC-6.3.4). | Trang web không bị lỗi |
| Database gặp sự cố hỏng dữ liệu | Khôi phục theo thời điểm (PITR) từ các bản sao lưu tự động. | RPO ≤ 1 giờ, RTO ≤ 4 giờ |
| Identity provider gặp sự cố | Các phiên đã đăng nhập còn hạn token vẫn hoạt động bình thường nhờ khóa công khai được lưu cache. | Chỉ ảnh hưởng các lượt đăng nhập mới |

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

| Khối (Phần I) | Môi trường Local (`docker-compose.yml`) | Môi trường Cloud Staging (AWS, Terraform) | Trạng thái |
|---|---|---|---|
| Web app | React 18 + React Router 6, đóng gói bằng Vite 5 và TypeScript 5; phục vụ qua `nginx-unprivileged` 1.27 (chạy dưới user 101). | Amazon S3 (chặn truy cập công khai, chỉ cho phép CloudFront đọc qua OAC) + Amazon CloudFront (`PriceClass_100`, dùng CloudFront Function để viết lại đường dẫn SPA). | ✅ local · ✅ cloud |
| Đăng nhập trên web | Dùng `oidc-client-ts` 3 (luồng Authorization Code + PKCE, lưu token trong `sessionStorage`). | Tương tự môi trường local, nhưng cấu hình trỏ sang Cognito Managed Login. | ✅ · ✅ |
| Ứng dụng API | Node.js 20 (alpine), NestJS 10 + Express, TypeORM 0.3, `class-validator`, `@nestjs/swagger` và `jose` 5 (xác thực JWT). | ECS Fargate (0,5 vCPU, 1 GB RAM, tự động co giãn 1–5 task theo ngưỡng CPU 70%) phía sau Application Load Balancer; CloudFront định tuyến `/api/*` về ALB, và ALB chỉ nhận lưu lượng từ prefix list của CloudFront ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)). | ✅ · ✅ |
| Worker | Dùng chung image với API, chạy bằng lệnh `node dist/worker/main.js`. | ECS Fargate (1 task 0,25 vCPU, 0,5 GB RAM); đọc queue `identity` + DLQ; gọi API quản trị của Cognito. | ✅ · ✅ |
| Notification service | Đặt tại `services/notification/` (Node 20, image riêng), dùng `nodemailer` để gửi SMTP tới Mailpit. | ECS Fargate (1 task 0,25 vCPU, 0,5 GB RAM), đọc queue SQS + DLQ và gửi email qua Amazon SES API v2 (`MAIL_DRIVER=ses`). | ✅ · 🟡 Đã xác minh địa chỉ gửi và gửi email end-to-end thành công (03/12); SES còn ở chế độ sandbox nên chỉ gửi tới người nhận đã xác minh (DLQ đã có cảnh báo) |
| Assistant service | Đặt tại `services/assistant/` (Node 20, image riêng), chạy cổng 3100; mô hình embedding EmbeddingGemma chạy trực tiếp trong process. | ECS Fargate (0,5 vCPU, 2 GB RAM), mặc định chạy 0 task và bật lên khi demo; API gọi tới qua Cloud Map (DNS nội bộ); đọc queue SQS + DLQ (lưu giữ event 14 ngày). | ✅ · ✅ (bật thủ công) |
| Database quan hệ | PostgreSQL 16 tích hợp sẵn pgvector (`infra/postgres-pgvector`). | Amazon RDS for PostgreSQL 16 (`db.t4g.micro`, 20 GB gp3 tự động mở rộng tới 50 GB, triển khai 1 AZ, sao lưu 7 ngày, bắt buộc TLS qua `DB_SSL=require`); cài đặt các extension `pgcrypto`, `pg_trgm`, `vector`, `unaccent`. | ✅ · ✅ |
| Message queue | RabbitMQ 3 (`rabbitmq:3-management-alpine`), sử dụng exchange `hr.events`. | Amazon SQS với mỗi đích một queue + DLQ riêng (`notification`, `identity`, `assistant`). Hiện chưa dùng SNS fan-out: API gửi thẳng vào từng queue đích (`src/messaging/sqs.ts`). | ✅ · ✅ |
| Identity provider | Keycloak 26.0.7, realm `hr`, client `hr-web`; bắt buộc OTP với vai trò `hr` và `admin`. | Amazon Cognito User Pool, Managed Login, bắt buộc MFA TOTP cho mọi tài khoản (do Cognito không hỗ trợ ép MFA theo nhóm, [ADR-17](adr/ADR-17-authentication.md)); phân nhóm `employee`, `hr`, `admin` (vai trò MANAGER được suy diễn, không tạo nhóm). | ✅ · ✅ |
| Dịch vụ gửi email | Mailpit v1.21 (hộp thư giả lập, SMTP cổng 1025, giao diện web cổng 8025). | Amazon SES (đã xác minh địa chỉ gửi; còn ở chế độ sandbox). | ✅ · 🟡 |
| Object storage | S3Mock 3.3.0 (`adobe/s3mock`, cổng 9090). | Amazon S3: tách riêng bucket tài liệu và bucket hồ sơ nhân viên, chặn truy cập công khai, mã hóa SSE-KMS; riêng bucket web mã hóa SSE-S3. | ✅ · ✅ |
| Secret manager | Dùng biến môi trường trong `docker-compose.yml` (sử dụng khóa dev). | AWS Secrets Manager + AWS KMS (lưu mật khẩu DB của từng service, khóa mã hóa trường nhạy cảm, khóa mã hóa API key trợ lý và token nội bộ assistant); nếu thiếu secret hoặc dùng khóa dev, môi trường production sẽ từ chối khởi động. | ✅ · ✅ |
| Logging & metrics | Xuất log JSON từ container kèm `traceId` và `otelTraceId`. | CloudWatch Logs (lưu giữ 14 ngày), dashboard gồm 8 biểu đồ SLI, hệ thống 6 cảnh báo (API 5xx, độ trễ p95, CPU/kết nối RDS, DLQ) gửi qua SNS email. | ✅ · ✅ |
| Truy vết phân tán | OpenTelemetry → Jaeger 1.62 (`docker compose --profile observability`, giao diện cổng 16686). | AWS X-Ray thông qua container phụ ADOT collector gắn trong mỗi task ECS. | ✅ · ✅ (đã bỏ root trace nền của vòng poll outbox và bật lấy mẫu 10% trong `tracing.tf`) |
| Cổng ra internet cho mạng riêng | – | NAT instance `t4g.nano` (dùng thay cho NAT Gateway nhằm tối ưu chi phí). | ✅ |
| CDN + WAF | – | CloudFront; **hiện chưa bật WAF** trên môi trường staging. | 🟡 |
| LLM API | Tương tự cloud, API key do ADMIN nhập trực tiếp trong ứng dụng. | Claude, Google Gemini, DeepSeek thông qua adapter ([ADR-16](adr/ADR-16-policy-assistant.md)); API key được mã hóa và lưu trong bảng `assistant.llm_config`. | ✅ |
| Hạ tầng bằng code | – | Terraform, lưu trữ state trên S3 và khóa trạng thái qua DynamoDB. | ✅ |
| Kiểm soát chi phí | – | AWS Budgets giới hạn 50 USD/tháng, tự động cảnh báo tại các mốc 25, 40 và 50 USD. | ✅ |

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

| Service | Image / Nguồn build | Cổng | Ghi chú |
|---|---|---|---|
| `db` | `infra/postgres-pgvector` (dựa trên `postgres:16-alpine` có thêm `pgvector`) | 5432 | Lưu trữ bền vững qua volume `db-data`. |
| `keycloak` | `quay.io/keycloak/keycloak:26.0.7` | 8080 | Tự động import `keycloak/realm-hr.json` kèm 4 tài khoản demo. |
| `rabbitmq` | `rabbitmq:3-management-alpine` | 5672, 15672 | Kiểm tra sức khỏe qua lệnh `rabbitmq-diagnostics ping`. |
| `mailpit` | `axllent/mailpit:v1.21` | 1025, 8025 | Chấp nhận xác thực SMTP không cần TLS (chỉ dùng cho môi trường local). |
| `s3mock` | `adobe/s3mock:3.3.0` | 9090 | Giả lập dịch vụ S3 để lưu trữ tài liệu và file hồ sơ ở local. |
| `api` | `backend/Dockerfile` (Node 20 alpine, chạy dưới user `node`) | 3000 | Tự động chạy migration trước khi khởi động; kiểm tra sức khỏe tại `/api/v1/health`. |
| `worker` | `backend/Dockerfile`, chạy `node dist/worker/main.js` | – | Cấu hình `restart: unless-stopped`. |
| `notification` | `services/notification/Dockerfile` | – | Gửi email qua giao thức SMTP tới Mailpit. |
| `assistant` | `services/assistant/Dockerfile` | 3100 | Tự động nạp model embedding vào bộ nhớ khi khởi động. |
| `web` | `frontend/Dockerfile` (build Vite → phục vụ bằng `nginx-unprivileged`) | 5173 → 8080 | Cấu hình mọi đường dẫn SPA đều trả về `index.html`. |
| `seed` | `backend/Dockerfile`, chạy `node dist/database/seed.js` | – | Tự động bỏ qua nếu phát hiện cơ sở dữ liệu đã có sẵn dữ liệu. |
| `jaeger` | `jaegertracing/all-in-one:1.62.0` | 16686, 4318 | Chỉ khởi chạy khi bật cờ `--profile observability`. |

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

Cùng kiến trúc đó, vẽ theo bố cục mạng AWS (Region, VPC, AZ, subnet) với icon của từng dịch vụ:

![Sơ đồ cloud staging trên AWS: CloudFront, ALB, ECS Fargate, RDS trong VPC 2 AZ](images/cloud-staging-aws.svg)

**Chú thích các dịch vụ trên sơ đồ**

| Dịch vụ AWS | Dùng để làm gì |
| --- | --- |
| CloudFront | Một domain HTTPS duy nhất cho cả web và API: đường dẫn mặc định trả web tĩnh từ S3, `/api/*` chuyển tới ALB, nhờ vậy không cần CORS và không lỗi mixed content. |
| S3 – web tĩnh | Chứa bản build Vite của frontend, pipeline deploy tải lên sau mỗi lần merge vào `dev`. |
| Cognito User Pool | Nhà cung cấp danh tính ở staging: đăng nhập OIDC + PKCE, bắt buộc MFA TOTP; worker gọi API quản trị để mời tài khoản mới, khóa tài khoản và thu hồi phiên khi nhân viên nghỉ việc (UC8). |
| ECR | Lưu 3 image container (API/worker, notification, assistant) mà ECS kéo về khi chạy task. |
| VPC, subnet, Internet gateway | Mạng riêng 10.0.0.0/16 trải 2 AZ: public subnet cho ALB và NAT, private subnet cho các task ECS và RDS (không nhận kết nối trực tiếp từ Internet). |
| NAT instance (EC2 t4g.nano) | Cho các task trong private subnet đi ra Internet (gọi API dịch vụ AWS, LLM API); dùng instance nhỏ thay NAT Gateway để giảm chi phí. |
| Application Load Balancer | Nhận request `/api/*` từ CloudFront (chỉ CloudFront được gọi vào) và chia tải cho các task API ở cả 2 AZ. |
| ECS Fargate | Chạy 4 service dạng container không cần quản lý máy chủ: API (1–5 task, tự co giãn theo CPU), worker, notification, assistant (bật khi demo); mỗi task kèm sidecar ADOT để gửi trace. |
| Cloud Map | Đặt tên DNS nội bộ cho service assistant để API gọi tới khi người dùng hỏi trợ lý chính sách. |
| RDS PostgreSQL 16 + pgvector | Cơ sở dữ liệu chính (hồ sơ, đơn nghỉ phép, tài liệu, audit log, outbox) và lưu vector embedding cho trợ lý; Single-AZ, bắt buộc TLS. |
| SQS (+ DLQ) | Hàng đợi event giữa các service: queue notification (gửi email), identity (đồng bộ tài khoản Cognito), assistant (event `document.*` để lập chỉ mục tài liệu, giữ 14 ngày khi assistant đang tắt); message lỗi nhiều lần chuyển sang DLQ để xử lý sau. |
| Amazon SES | Gửi email thông báo (đơn nghỉ phép, lời mời tài khoản); đang ở chế độ sandbox nên chỉ gửi tới địa chỉ đã xác minh. |
| S3 – tài liệu | Kho tài liệu nội bộ (UC5), mã hóa SSE-KMS; API phát URL để tải lên, assistant đọc file để lập chỉ mục. |
| S3 – file hồ sơ | File đính kèm hồ sơ nhân viên (UC1) ở bucket riêng, mã hóa SSE-KMS, chỉ tải xuống qua API sau khi kiểm quyền. |
| Secrets Manager | Giữ mật khẩu database và bí mật của ứng dụng (khóa `FIELD_ENCRYPTION_KEY` cho `FieldCrypto`), ECS nạp vào task khi khởi động. |
| KMS | Một khóa mã hóa dùng chung cho S3 (SSE-KMS), Secrets Manager và các queue SQS. |
| CloudWatch | Lưu log của các service (giữ 14 ngày), dashboard SLI (5xx, độ trễ, độ dài queue, DLQ, RDS, ECS, outbox) và alarm. |
| X-Ray | Theo dõi trace phân tán của request qua các service (lấy mẫu 10%), dữ liệu do sidecar ADOT gửi lên. |
| SNS | Chuyển alarm của CloudWatch thành email cảnh báo cho nhóm (người nhận phải xác nhận đăng ký trước). |
| AWS Budgets | Cảnh báo chi phí ở các mốc 25, 40 và 50 USD/tháng để giữ dưới trần ngân sách (NFR-7.1). |

VPC không có VPC endpoint, nên mọi lời gọi từ task ra dịch vụ AWS (SQS, SES, S3, Secrets Manager, KMS, CloudWatch, X-Ray, ECR) và ra LLM API đều đi qua NAT instance rồi Internet gateway.

Ảnh được sinh bằng [images/gen_cloud_staging_aws.py](images/gen_cloud_staging_aws.py) từ bộ icon AWS của thư viện `diagrams`; sửa sơ đồ thì sửa script rồi chạy lại.

Về chi phí, dự toán danh định là ~94 USD/tháng nếu mọi thứ chạy 24/7, vượt ngân sách; thực tế nhóm giữ ở ~36–40 USD/tháng nhờ chỉ bật
compute và RDS khi kiểm thử hoặc demo (chi tiết và hóa đơn từng ngày nằm ở [cloud/mapping.md mục 3](../cloud/mapping.md)).

## 9. CI/CD hiện tại

Luồng đầy đủ kèm sơ đồ, cách rollback và vị trí của Terraform được mô tả ở [cloud/deploy-flow.md](../cloud/deploy-flow.md). Terraform **không** chạy trong pipeline; người phụ trách chạy `terraform apply` bằng tay sau khi TV1 duyệt plan.

| Bước | Công cụ & Quy trình | Trạng thái |
|---|---|---|
| Bảo vệ nhánh `dev`, `main` | Thiết lập GitHub ruleset (bắt buộc qua Pull Request, cần ít nhất 1 phê duyệt từ code owner, chỉ nhóm trưởng có quyền bỏ qua) kết hợp file `CODEOWNERS`. | ✅ |
| Kiểm tra CI cho mọi PR (`ci.yml`) | Chạy trên GitHub Actions với Node 20: `npm ci`, kiểm tra lint, chạy unit test (backend); chạy E2E test với PostgreSQL thật và đối chiếu `docs/openapi.yaml` khớp với mã nguồn; chạy test cho notification và assistant (đồng thời kiểm tra không import mã nguồn từ `backend/`); build frontend; build và quét bảo mật bằng Trivy cho 4 container image (`backend`, `assistant`, `notification`, `frontend`, chặn nếu phát hiện lỗ hổng mức CRITICAL). | ✅ |
| Deploy môi trường staging (`deploy-staging.yml`) | Tự động kích hoạt khi merge vào nhánh `dev` (bỏ qua nếu commit chỉ sửa tài liệu): xác thực vào AWS qua OIDC, đẩy 3 image lên ECR, chạy migration thông qua một task ECS, cập nhật 4 service ECS, tải mã nguồn web lên S3 và kiểm tra endpoint `/api/v1/health` qua CloudFront. Hỗ trợ chạy thủ công với `image_tag` cũ để rollback khi cần. | ✅ |
| Phát hành (Release) | Đánh tag theo định dạng `week-NN` và tạo GitHub Release trên nhánh `main`. | ✅ |

## 10. Bảo mật và quan sát hiện tại

| Hạng mục | Giải pháp đang áp dụng | Phần còn thiếu / cần bổ sung |
|---|---|---|
| Đăng nhập | Sử dụng OIDC + PKCE (Keycloak ở local, Cognito ở staging); API xác thực chữ ký bằng `jose`, kiểm tra issuer và client; bắt buộc MFA TOTP (đối với HR, ADMIN ở local và mọi tài khoản trên Cognito); tự động khóa tài khoản, thu hồi phiên khi nhân viên nghỉ việc và gửi lời mời cho tài khoản mới (UC8). | FR-8.5 (MFA trên Cognito) đã đạt và có ảnh kiểm chứng; còn chờ đồng bộ hạ tầng/smoke test trên staging cho FR-8.1 → FR-8.4 và FR-8.7 ([final-test-report](../testing/final-test-report.md)). |
| Phân quyền | Kết hợp `AuthGuard` toàn cục, decorator `@Roles` và kiểm tra ràng buộc dữ liệu tại tầng service; vai trò HR/ADMIN được lấy từ database và đồng bộ sang nhóm của IdP ([ADR-18](adr/ADR-18-authorization.md)); chi tiết xem tại [ma trận phân quyền](../security/access-control-matrix.md). | Đã bổ sung 88 ca kiểm thử cho các API thêm sau tuần 9 (`SEC-59` → `SEC-146`, tổng 146 ca trong [security-test-cases](../business/security-test-cases.md)); cần hoàn tất chạy kiểm chứng 88 ca mới này. |
| Dữ liệu nhạy cảm | Mã hóa bằng thuật toán AES-256-GCM (`FieldCrypto`) với khóa lấy từ Secrets Manager, ghi audit log sự kiện `VIEW_SENSITIVE`; API key của LLM được lưu mã hóa và chỉ hiển thị 4 ký tự cuối trên giao diện. | – |
| Bảo mật đường truyền (TLS) | Bật HTTPS tại CloudFront; bắt buộc kết nối TLS tới RDS (`DB_SSL=require`); ALB chỉ tiếp nhận kết nối HTTP nội bộ từ CloudFront. | Cấu hình custom domain kèm chứng chỉ ACM (chỉ áp dụng cho production). |
| Bảo mật Container Image | Cả 4 container image (API/worker, notification, assistant, web) đều chạy dưới quyền non-root; được quét lỗ hổng tự động bằng Trivy trong pipeline CI. | – |
| Chống lạm dụng (Rate limiting) | Giới hạn tần suất gọi API theo từng người dùng (100 request/phút chung, tìm kiếm 20/phút, trợ lý 10/phút và 100/ngày, cập nhật hồ sơ 30/phút và 300/ngày, xem thông tin nhạy cảm 100/giờ, tải file); giới hạn kích thước request body tối đa 64 KiB. | Chưa bật WAF; cần bổ sung cảnh báo trên dashboard dựa theo các log `rate_limit_abuse` và `sensitive_scrape_suspected` (AC-1.14.5). |
| Header bảo mật | API thiết lập sẵn CSP, `nosniff`, chặn nhúng iframe và bật HSTS ở môi trường production; Web (nginx) thiết lập CSP, `nosniff` và chặn iframe. | – |
| Quản lý file hồ sơ | Lưu trữ trong bucket riêng, kiểm tra đúng định dạng file dựa trên nội dung thực tế, tải xuống qua API trung gian, không ghi tên file gốc vào log và mã hóa bằng SSE-KMS. | – |
| Log, Metric và Trace | Lưu log trên CloudWatch Logs, xây dựng dashboard SLI (theo dõi ALB 5xx, độ trễ, độ dài queue, DLQ, RDS, ECS, lượng outbox tồn đọng), gửi cảnh báo qua SNS email và theo dõi trace qua X-Ray (lấy mẫu 10%). | Đã có ảnh chụp dashboard khi chịu tải 50 RPS thực tế ngày 07/12 ([slo-dashboard-cost.md](../cloud/slo-dashboard-cost.md)); lưu ý email cảnh báo chỉ gửi được sau khi người nhận đã xác nhận đăng ký SNS. |

## 11. Năng lực và chi phí

| Chỉ số | Mức ước tính | Đánh giá khả năng đáp ứng |
|---|---|---|
| Lưu lượng truy cập | Thiết kế chịu tải 50 request/giây, mức sử dụng thực tế khoảng 10 request/giây | Sử dụng ECS Fargate 0,5 vCPU, tự động co giãn 1–5 task phía sau ALB ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)); đã kiểm chứng k6 `50 req/s × 15 phút` trên cả local ([tests/load/README.md](../../tests/load/README.md)) và staging ngày 07/12 (ALB availability 100%, X-Ray GET p95 = 48 ms, POST p95 = 164 ms; [load-test-staging-report.md](../testing/load-test-staging-report.md)). |
| Dung lượng Database | Phát sinh khoảng 25.000 đơn/năm và khoảng 1,25 triệu dòng audit log/năm ([audit-volume-report](../testing/audit-volume-report.md)) | Dùng gói `db.t4g.micro` với dung lượng 20 GB tự động mở rộng tối đa tới 50 GB là hoàn toàn đủ. |
| Dung lượng File | Khoảng 2 GB tài liệu chung; file hồ sơ cá nhân giới hạn tối đa 200 MiB/người (thực tế chỉ vài MB) | Lưu trữ trên S3 gói tiêu chuẩn (Standard tier). |
| Chi phí môi trường Staging | Khoảng 94 USD/tháng theo giá danh định nếu vận hành 24/7; thực tế duy trì ở mức ~36–40 USD/tháng nhờ tắt hệ thống ngoài giờ ([mapping.md](../cloud/mapping.md)) | Đảm bảo nằm dưới trần ngân sách ≤ 50 USD/tháng (NFR-7.1); đã cấu hình AWS Budgets cảnh báo ở các mốc 25, 40 và 50 USD. |

## 12. Việc còn mở

| Hạng mục / Chức năng | Công việc cần thực hiện | Người phụ trách & Thời hạn |
|---|---|---|
| Gửi email trên Staging | Địa chỉ gửi SES đã xác minh và gửi email thành công (03/12); hiện còn ở chế độ sandbox nên chỉ gửi tới các địa chỉ người nhận đã xác minh (ra khỏi sandbox áp dụng cho production). | TV3 |
| Tường lửa ứng dụng (WAF) | Quyết định có bật WAF trên môi trường staging hay chỉ áp dụng cho production (hiện tại chưa bật). | TV3 |
| Cơ chế Fan-out event | Bổ sung SNS topic `hr-events` đứng trước các queue SQS (theo [ADR-15](adr/ADR-15-service-extraction.md) mục 3); hiện tại API đang gửi trực tiếp vào từng queue. | Triển khai sau giai đoạn MVP |
| ~~Tối ưu chi phí X-Ray~~ | Đã hoàn thành: bỏ root trace nền của vòng lặp poll outbox (PR #177, 03/12) và bật lấy mẫu 10% (`parentbased_traceidratio`) trong `infra/staging/tracing.tf` (07/12). | – |
| ~~Cloud provider và dịch vụ cụ thể~~ | Đã chốt: Sử dụng AWS ([ADR-12](adr/ADR-12-cloud-provider.md)) và triển khai API trên ECS Fargate + ALB ([ADR-19](adr/ADR-19-api-compute-ecs-alb.md)). | – |
| ~~Dịch vụ gửi email trên cloud~~ | Đã chốt: Sử dụng Amazon SES. | – |
| ~~Logging & metrics~~ | Đã triển khai hoàn chỉnh dashboard và hệ thống cảnh báo trong Terraform (`dashboard.tf`, `ses_alarms.tf`). | – |
| ~~LLM API và nơi lưu vector~~ | Đã chốt ngày 23/11 trong [ADR-16](adr/ADR-16-policy-assistant.md): dùng `pgvector` trong PostgreSQL, mô hình LLM do ADMIN lựa chọn qua adapter (demo bằng DeepSeek) và dùng EmbeddingGemma để tạo vector. | – |
