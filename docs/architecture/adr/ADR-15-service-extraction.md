# ADR-15 – Tách Notification và Search (nay là Assistant) thành service riêng qua event

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** 16/11/2026 (PR #92; Duong chọn phương án B ngày 15/11/2026) |
| Ngày quyết định | Ngày merge PR |
| Thời điểm | Tuần 11 (16/11 – 23/11/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Cả hai |
| ADR liên quan | [ADR-01](ADR-01-modular-monolith.md), [ADR-03](ADR-03-sync-workflow-async-notification.md), [ADR-06](ADR-06-availability-50-rps.md), [ADR-07](ADR-07-no-redis.md), [ADR-09](ADR-09-append-only-audit.md), [ADR-12](ADR-12-cloud-provider.md), [ADR-13](ADR-13-document-storage.md), [ADR-16](ADR-16-policy-assistant.md) |
| Yêu cầu liên quan | FR-6.3, AC-6.3.2, AC-6.3.4, AC-6.3.7, NFR-3.5 ([SRS](../../requirements/SRS.md)). FR-6.2 đã bỏ ngày 22/11/2026 |

## Lịch sử thay đổi

- 15/11/2026: bản đề xuất đầu tiên, sau khi đánh giá việc chuyển sang microservice. Duong chọn phương án B trên thẻ quyết
  định của thread "Đánh giá chuyển sang microservice".
- 22/11/2026: kiểm chéo UC5. Không gửi email khi có tài liệu mới (UC5 D2), nên sửa tiêu chí nghiệm thu về upload tài liệu:
  notification service nhận event nhưng bỏ qua loại `document.*`. Event tài liệu: [UC5 spec 13.2](../../features/UC5-document-repository/spec.md#132-event-cho-trợ-lý-adr-15).
- 23/11/2026: UC6 thu gọn còn trợ lý (Duong, 22/11), bỏ tìm tài liệu theo từ khóa (FR-6.2). Search service đổi tên thành
  **assistant service** (`services/assistant/`, schema `assistant`, DB user `assistant_svc`, queue `assistant.document`); index
  là đoạn văn bản có full-text và vector theo [ADR-16](ADR-16-policy-assistant.md). Phương án B và các tiêu chí khác giữ nguyên.
- 26/11/2026: làm bước 1 (`feat/notification-service`), ghi lại cách hiện thực, quyết định không đổi:
  - Người nhận gắn lúc **publisher đẩy event** (`NotificationRecipients`), không lưu trong outbox, theo dữ liệu hiện tại như
    worker cũ. Trường `mail: [{ group, to }]`, **chỉ email, không tên** (email là câu báo chung, BR-15). HR nhận danh sách email
    HR như các nhóm khác; gộp tối đa một email mỗi giờ do service làm.
  - Event tài khoản (UC8) tách routing key `identity.*`, queue `identity.sync`; worker của backend giữ `identity-sync` và các
    job. Event tài liệu đã đi `document.*` nên không tới notification service (tiêu chí "nhận và bỏ qua" thành "không nhận").
  - Thử lại khi gửi lỗi (NFR-3.5): chờ ≤ 10 s mỗi lần, tối đa 3 lần có giãn cách, rồi DLQ.
- 26/11/2026: làm bước 4 (`feat/tracing-otel`): OpenTelemetry SDK 0.223 (chạy được trên Node 20) cho API, worker, notification,
  assistant; instrumentation HTTP, Express, NestJS, pg, fetch (undici); `traceparent` lưu trong `leave.outbox.trace_context` rồi đi
  theo message. Local: Jaeger (`docker compose --profile observability`). Staging X-Ray (`infra/xray-tracing`, cùng ngày): App Runner
  observability configuration (API gửi OTLP gRPC) và container phụ ADOT collector trong task ECS; chưa apply.
- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm, trạng thái hay chi tiết hiện thực.

## 1. Bối cảnh

- Nhóm muốn trình diễn thêm kỹ thuật của hệ thống phân tán (service độc lập, event, tracing) để bảo vệ đồ án.
- [ADR-01](ADR-01-modular-monolith.md) chọn modular monolith và ghi sẵn điều kiện xem lại: "Ứng viên tách đầu tiên: Notification
  và AI assistant". Câu hỏi của ADR này không phải "monolith hay microservice" từ đầu, mà là "tách tới đâu" khi điều kiện đó
  được kích hoạt.
- Hiện trạng: đã có transactional outbox (`leave.outbox`), driver RabbitMQ/SQS (`src/messaging/`), worker gửi email chạy
  process riêng. Nhưng worker dùng chung image và DB user với API, import `EmployeeService` và đọc thẳng bảng `iam.*` để lấy
  email người nhận, nên chưa phải service độc lập: đổi một entity trong `backend/` có thể làm hỏng worker mà không ai biết.
- Duyệt đơn phải cập nhật đơn, số dư, lịch sử và audit trong **một transaction** ([ADR-01](ADR-01-modular-monolith.md), [ADR-09](ADR-09-append-only-audit.md)). Audit được ghi đồng bộ
  trong transaction của mọi module có thao tác ghi. Đây là phần không được phép trở thành nhất quán cuối cùng.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Feature freeze 2/12/2026, UC2 → UC7 chưa xong, chỉ TV1 code ([ADR-11](ADR-11-role-adjustment.md)).
- Ngân sách AWS: dự toán 56,80 USD/tháng khi chạy 24/7, hạn mức thẻ 60 USD ([ADR-12](ADR-12-cloud-provider.md)).
- Tính nhất quán của duyệt đơn, số dư, audit phải giữ nguyên (ACID trong một transaction).
- Các ADR đã chấp nhận: không Kubernetes, thiết kế cho 50 RPS ([ADR-06](ADR-06-availability-50-rps.md)); không Kafka ([ADR-03](ADR-03-sync-workflow-async-notification.md)); không Redis ([ADR-07](ADR-07-no-redis.md)).

**Yếu tố quyết định:**

1. Kịp thời hạn cùng các UC còn lại.
2. Không phá transaction của luồng nghiệp vụ lõi.
3. Có kỹ thuật phân tán thật để trình diễn.
4. Chi phí AWS trong hạn mức.
5. Không làm hỏng tính năng đã chạy.
6. Nhất quán với các ADR đã chấp nhận.

## 3. Các phương án

### A. Giữ nguyên

Modular monolith + 1 worker như hiện tại, chỉ thêm observability (log, metric, có thể thêm tracing trong một process).

- **Ưu điểm:**
  - Không tốn công, không rủi ro; toàn bộ thời gian dành cho UC2 → UC7.
  - Không thêm image, task hay chi phí AWS.
  - Một codebase, một lần deploy, debug bằng một stack trace.
- **Nhược điểm:**
  - Không có gì để trình diễn về hệ thống phân tán: worker hiện tại dùng chung code và DB user với API, nên gọi là "service" là
    không đúng.
  - Giữ nguyên coupling ẩn: worker đọc thẳng bảng `iam.*`, đổi schema của module identity có thể làm hỏng việc gửi email.
  - Tính năng trợ lý (UC6) cần xử lý file nặng (trích văn bản, tính embedding) sẽ chạy chung process hoặc chung image với API,
    làm API nặng thêm và chia sẻ tài nguyên với luồng nghiệp vụ.

### B. Monolith + 2 service tách qua event

Lõi (identity, employee, organization, leave, document, audit) giữ trong API; Notification và Search (nay là Assistant) thành
service riêng: code, image, DB user, schema riêng, chỉ nhận event.

- **Ưu điểm:**
  - Có service độc lập thật (không import code của nhau, DB user không đọc được schema khác) để trình diễn event, fan-out,
    tracing phân tán.
  - Hai phần được tách là phần **vốn đã bất đồng bộ** ([ADR-03](ADR-03-sync-workflow-async-notification.md)): email và index tài liệu không cần nằm trong transaction
    duyệt đơn. Transaction lõi không đổi.
  - Lỗi ở service tách ra (SMTP lỗi, trích PDF lỗi, LLM chậm) không làm ngã API; email được gửi bù khi service bật lại nhờ queue.
  - Phần xử lý nặng của trợ lý (embedding, gọi LLM) có tài nguyên riêng, không ăn CPU, RAM của API.
  - Tận dụng outbox và driver queue đã có, nên phần việc chủ yếu là cắt phụ thuộc, không phải xây hạ tầng mới.
- **Nhược điểm:**
  - Thêm một image, một pipeline build và (trên AWS) một task Fargate; tăng chi phí và số thứ phải vận hành.
  - Event phải mang sẵn dữ liệu người nhận (event-carried state transfer), nên payload có dữ liệu cá nhân (email) đi qua queue.
  - Index trợ lý trễ vài giây sau khi upload (nhất quán cuối cùng).
  - Debug khó hơn: một thao tác đi qua API, outbox, queue, service; cần tracing mới nhìn được cả luồng.
  - Hai kiểu triển khai cùng tồn tại (monolith và service), người mới phải hiểu ranh giới nào đi theo kiểu nào.

### C. Microservice toàn phần

Mỗi module một service, database riêng, gọi nhau qua REST/event, Saga cho duyệt đơn.

- **Ưu điểm:**
  - Trình diễn được đầy đủ nhất các kỹ thuật phân tán: database-per-service thật, Saga, API gateway.
  - Mỗi module scale và release độc lập.
- **Nhược điểm:**
  - Duyệt đơn (đơn + số dư + lịch sử + audit) phải chuyển từ một transaction sang Saga với bước bù; dễ sai số dư, khó kiểm thử,
    và trái [ADR-01](ADR-01-modular-monolith.md), [ADR-09](ADR-09-append-only-audit.md).
  - Gần như viết lại backend đã chạy (UC1) trong khi UC2 → UC7 chưa xong; một người code không kịp trước 2/12.
  - Mỗi service một database và một task làm chi phí vượt xa hạn mức 60 USD ([ADR-12](ADR-12-cloud-provider.md)).
  - Ở quy mô 50 RPS, 2.000 người ([ADR-06](ADR-06-availability-50-rps.md)) không có module nào cần scale riêng; lợi ích chính của microservice không dùng tới.
  - Gọi chéo service (phân quyền cần cây đơn vị, quan hệ quản lý) thêm độ trễ mạng và điểm lỗi cho mọi request.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Xong kịp trước 2/12 cùng UC2 → UC7 | 5 | 4 | 1 | A không thêm việc; B thêm khoảng 7 ngày công nhưng dùng lại outbox, queue; C là viết lại backend |
| Giữ đúng transaction duyệt đơn + số dư + audit | 5 | 5 | 2 | A, B không đụng lõi; C buộc dùng Saga và bước bù |
| Có kỹ thuật phân tán để trình diễn (event, tracing, gateway) | 2 | 5 | 5 | A chỉ có một worker chung code; B và C đều có service độc lập, fan-out event, tracing qua queue |
| Chi phí AWS trong hạn mức 60 USD | 5 | 4 | 1 | B thêm một task (đã tính ở mục 6); C nhân số task và database theo số module |
| Rủi ro hỏng tính năng đã chạy (UC1) | 5 | 4 | 1 | B chỉ đổi đường gửi email và thêm consumer; C chạm mọi API |
| Nhất quán với ADR đã chấp nhận ([ADR-01](ADR-01-modular-monolith.md), 06, 07, 12) | 5 | 4 | 1 | B là điều kiện xem lại đã ghi sẵn trong ADR-01; C đi ngược ADR-01, 06, 12 |

## 5. Quyết định

**Phương án được chọn:** B.

**Lý do chọn:**

- A an toàn nhất nhưng không đáp ứng yếu tố quyết định số 3 (trình diễn hệ thống phân tán), vốn là lý do đặt ra quyết định này.
- C trình diễn được nhiều nhất nhưng trả giá bằng đúng thứ không được phép mất: transaction duyệt đơn, thời hạn và ngân sách.
- B lấy được phần lớn lợi ích trình diễn của C bằng cách chỉ tách hai phần **vốn đã bất đồng bộ**. Đây là bước "kích hoạt điều
  kiện xem lại" của [ADR-01](ADR-01-modular-monolith.md), không thay thế ADR-01: phần lõi vẫn là modular monolith.

**Chi tiết:**

1. **Notification service** (từ worker hiện có)
   - Code ở `services/notification/`, `package.json` và Dockerfile riêng, không import code trong `backend/`.
   - Không đọc dữ liệu của module khác. API ghi sẵn thông tin người nhận vào payload lúc ghi outbox (event-carried state
     transfer): `recipientEmail`, `recipientName`; event gộp cho HR mang danh sách email HR. Chỉ gửi email và tên, không
     gửi trường nhạy cảm ([ADR-08](ADR-08-field-encryption.md)). (Cách hiện thực ngày 26/11 gắn người nhận lúc publisher đẩy event, chỉ email, xem
     Lịch sử thay đổi.)
   - DB user `notification_svc` chỉ có quyền trên schema `notification`.
2. **Assistant service** (UC6 FR-6.3; trước 23/11 là search service cho cả FR-6.2)
   - Module document phát event qua `document.outbox` (quy tắc 3 của [event-contract](../event-contract.md)): phiên bản
     `READY`, tài liệu bị ẩn, đổi phạm vi.
   - Assistant service nhận event, đọc file từ S3 bằng quyền chỉ đọc, trích text, chia đoạn, ghi index full-text và vector
     (pgvector) vào schema `assistant` (PostgreSQL, không thêm OpenSearch; chi tiết ở [ADR-16](ADR-16-policy-assistant.md)).
     DB user `assistant_svc` chỉ có quyền trên schema `assistant`.
   - Khi hỏi, API (vai trò BFF) tính phạm vi hiện tại của người dùng rồi gọi nội bộ assistant service kèm phạm vi đó. Assistant
     service lọc theo phạm vi trong truy vấn ([ADR-13](ADR-13-document-storage.md)) trước khi gửi đoạn văn bản cho LLM. Nhờ vậy đổi đơn vị có hiệu lực ngay
     (AC-6.3.7, DR-06) và tài liệu ngoài phạm vi không lộ (AC-6.3.2, DR-08). Service không giữ bản sao đơn vị của nhân viên.
   - Lời gọi LLM có timeout 10 giây; nếu lỗi thì service trả danh sách tài liệu (AC-6.3.4).
3. **Fan-out event:** một event đến nhiều queue. Local: thêm queue `assistant.document` bind vào exchange `hr.events` có sẵn.
   AWS: thêm SNS topic `hr-events` trước các queue SQS, lọc theo loại event (subscription filter policy).
4. **Truy vết phân tán:** OpenTelemetry cho API và hai service; `traceparent` đi theo message attribute/header qua outbox và
   queue. Local xem bằng Jaeger (docker-compose profile `observability`), AWS dùng X-Ray.
5. **Giữ nguyên trong monolith:** identity, employee, organization, leave, document, audit. Một database PostgreSQL (RDS)
   duy nhất; mỗi service có schema và DB user riêng (database-per-service ở mức logic).

**Không làm:** Kubernetes/EKS ([ADR-06](ADR-06-availability-50-rps.md)), Kafka/MSK ([ADR-03](ADR-03-sync-workflow-async-notification.md)), Redis ([ADR-07](ADR-07-no-redis.md)), Amazon MQ, service mesh, mỗi service một RDS,
tách audit/employee/leave.

## 6. Hệ quả

**Tích cực:**

- Có hai service độc lập thật, kiểm được bằng CI (không import) và bằng PostgreSQL (DB user bị từ chối ở schema khác).
- Lõi giữ một transaction cho duyệt đơn; không có Saga, không có bước bù.
- Lỗi email, lỗi trích tài liệu, LLM chậm không ảnh hưởng thao tác nghiệp vụ của người dùng.
- Có trace đi xuyên API → outbox → queue → service để trình bày và để debug.
- Ranh giới sẵn cho bước tách tiếp nếu sau này cần (contract event đã có).

**Tiêu cực và đánh đổi:**

- Thêm 1 image và 1 task Fargate (assistant) trên AWS, khoảng 9 USD/tháng nếu chạy 24/7, vượt hạn mức 60 USD. Giảm thiểu: tắt
  ngoài giờ demo như các thành phần khác (`infra/README.md` mục 5.3), hoặc chạy notification và assistant chung một task
  Fargate (hai container). TV3 tính lại chi phí trước khi dựng staging.
- Index của trợ lý trễ vài giây sau khi upload (eventual consistency). Phạm vi người dùng vẫn tính đồng bộ nên không lộ dữ liệu.
- Payload event có email người nhận (dữ liệu cá nhân) đi qua queue. Giảm thiểu: SQS mã hóa KMS, RabbitMQ chỉ trong mạng nội bộ.
- Dùng chung một RDS nên database-per-service chỉ ở mức logic: một sự cố RDS vẫn làm ngã cả lõi lẫn hai service. Chấp nhận vì
  mỗi service một RDS vượt ngân sách.
- TV1 có thêm khoảng 7 ngày công. Giảm thiểu: tính năng UC luôn ưu tiên; hạ tầng giao TV3, kịch bản kiểm thử giao TV4.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Việc tách làm trễ UC2 → UC7 | Trung bình | Cao | Tính năng UC luôn ưu tiên; tách theo bước nhỏ (notification trước, assistant sau, tracing cuối); hạ tầng giao TV3 |
| Contract event giữa API và service lệch nhau (thêm, đổi trường) | Trung bình | Trung bình | Contract ghi ở [event-contract](../event-contract.md); message xử lý lỗi vào DLQ thay vì mất |
| Message bị xử lý hai lần (queue giao ít nhất một lần) | Trung bình | Thấp | Consumer idempotent: index ghi đè cả bộ theo tài liệu; email có thể trùng một lần, chấp nhận được |
| Chi phí staging vượt hạn mức thẻ | Trung bình | Trung bình | Tắt ngoài giờ demo, gộp hai container một task; TV3 tính lại trước khi dựng |
| Service vô tình phụ thuộc lại vào code `backend/` | Thấp | Trung bình | Kiểm tra trong CI (tiêu chí nghiệm thu) |

## 8. Tiêu chí nghiệm thu

- `services/notification` và `services/assistant` không import file nào trong `backend/` (kiểm tra trong CI).
- DB user `notification_svc`, `assistant_svc` truy vấn schema khác bị PostgreSQL từ chối.
- Khi tắt notification service, thao tác duyệt đơn vẫn thành công; khi bật lại thì email được gửi bù (giữ tiêu chí [ADR-03](ADR-03-sync-workflow-async-notification.md)).
- Khi upload một tài liệu, cùng một event `DocumentPublished` đến cả hai queue; assistant service cập nhật index, notification
  service nhận và bỏ qua (không gửi email, UC5 D2); hai service không gọi nhau. (Từ 26/11: event `document.*` không tới queue của
  notification service, xem Lịch sử thay đổi.)
- Một trace trên Jaeger (local) và X-Ray (staging) đi từ request duyệt đơn qua outbox, queue tới notification service.
- AC-6.3.2 và AC-6.3.7 đạt khi câu hỏi đi qua assistant service.

## 9. Khi nào xem lại

- Một module trong lõi cần scale hoặc release độc lập.
- Chi phí thực tế vượt ngân sách [ADR-12](ADR-12-cloud-provider.md).
- Nhiều consumer cần đọc lại lịch sử event (cân nhắc event stream theo [ADR-03](ADR-03-sync-workflow-async-notification.md)).
