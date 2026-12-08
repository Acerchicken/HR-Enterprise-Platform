# Hợp đồng event và queue – HRHelper (HR Enterprise Platform)

> Đây là phụ lục của [SAD phần 2](SAD-2-software-architecture.md#7-pattern-đảm-bảo-đúng-nghiệp-vụ). File này mô tả event nghiệp vụ mà API
> phát ra qua transactional outbox và cách notification service, worker nhận chúng: tên event, payload, tên exchange/queue, bảo đảm
> giao nhận và chống trùng. Hợp đồng API đồng bộ (REST) nằm ở [`openapi.yaml`](../openapi.yaml).
>
> Nguồn trong code: `backend/src/modules/leave/outbox/` (event, publisher), `backend/src/messaging/` (driver RabbitMQ, SQS),
> `backend/src/worker/` (worker: event tài khoản), `services/notification/` (gửi email), `infra/staging/sqs_worker.tf` (queue trên AWS).

| Phiên bản | Ngày | Người viết | Nội dung |
|---|---|---|---|
| 1.0 | 13/11/2026 | TV1 Duong | Bản đầu: 5 event nghỉ phép, RabbitMQ (local) và SQS (staging) |
| 1.1 | 15/11/2026 | TV1 Duong | Thêm mục 7: thay đổi dự kiến theo [ADR-15](adr/ADR-15-service-extraction.md) (chưa áp dụng) |
| 1.2 | 26/11/2026 | TV1 Duong | [ADR-15](adr/ADR-15-service-extraction.md) bước 1: payload có `mail` (người nhận), notification service, queue `identity.sync` |
| 1.3 | 26/11/2026 | TV1 Duong | [ADR-15](adr/ADR-15-service-extraction.md) bước 4: `traceparent` trong outbox (`trace_context`), header RabbitMQ, attribute SQS |

## 1. Luồng tổng quát

```mermaid
sequenceDiagram
  autonumber
  participant API as API (LeaveService)
  participant DB as PostgreSQL
  participant PUB as OutboxPublisher (trong process API)
  participant Q as Queue (RabbitMQ / SQS)
  participant W as Notification service
  participant M as SMTP (Mailpit) / Amazon SES

  API->>DB: BEGIN, đổi leave_request, leave_balance, history, audit<br/>INSERT leave.outbox (event), COMMIT
  loop mỗi 1 giây, tối đa 50 dòng
    PUB->>DB: SELECT ... WHERE published_at IS NULL ORDER BY id<br/>FOR UPDATE SKIP LOCKED
    PUB->>DB: tính người nhận theo dữ liệu hiện tại, gắn payload.mail
    PUB->>Q: publish (chờ broker xác nhận)
    PUB->>DB: UPDATE outbox SET published_at = now()
  end
  Q->>W: giao event (ít nhất một lần)
  W->>DB: đã có trong notification.processed_event? → bỏ qua
  loop mỗi nhóm trong payload.mail chưa gửi
    W->>M: gửi email (chờ ≤ 10 s, thử tối đa 3 lần, giãn cách)
    W->>DB: INSERT processed_event "<id>#<nhóm>"
  end
  W->>DB: INSERT notification.processed_event
  W-->>Q: ack / xóa message
```

Các điểm chính:

- **Không mất event:** event được ghi vào `leave.outbox` trong **cùng transaction** với thay đổi trạng thái đơn. Nếu đơn đã đổi
  trạng thái thì chắc chắn có event; nếu transaction rollback thì không có event.
- **Có thể trùng:** publisher chỉ đặt `published_at` sau khi broker xác nhận. Nếu API chết giữa "gửi xong" và "đánh dấu", lượt
  sau sẽ gửi lại event đó. Vì vậy worker phải chống trùng ([mục 5](#5-bảo-đảm-giao-nhận-và-chống-trùng)).
- **Người nhận tính ở API** ([ADR-15](adr/ADR-15-service-extraction.md) bước 1, event-carried state transfer): `NotificationRecipients` trong publisher đọc quản
  lý trực tiếp, người duyệt thay đang hiệu lực, nhóm HR, email chủ đơn lúc đẩy event và gắn vào `payload.mail`. Notification
  service chỉ có quyền trên schema `notification`, không đọc `employee.*`, `iam.*`, `leave.*`.
- **Giữ thứ tự:** publisher gửi theo `id` tăng dần; khi gặp lỗi, publisher dừng lượt đó và thử lại từ chính event lỗi ở lượt sau.
- **Nhiều instance API** chạy song song an toàn nhờ `FOR UPDATE SKIP LOCKED`: mỗi dòng outbox chỉ do một instance gửi.
- **Không cấu hình queue** (`QUEUE_DRIVER=none`, ví dụ khi chạy test): API vẫn ghi outbox, chỉ không đẩy đi. Khi queue được bật,
  các event tồn đọng được gửi bù.

## 2. Danh sách event

Tất cả event dưới đây thuộc aggregate **đơn nghỉ phép** (`leave.leave_request`). Event chỉ được phát khi trạng thái **thực sự đổi**: nếu gửi lại
cùng một quyết định (bấm hai lần, retry) thì API trả kết quả cũ và không tạo event mới.

| Event (`type`) | Phát khi | API gây ra | Chuyển trạng thái | `actorId` là | Email gửi tới |
|---|---|---|---|---|---|
| `LeaveRequested` | Nhân viên tạo đơn | `POST /leave-requests` | → `SUBMITTED` | Nhân viên tạo đơn | Quản lý trực tiếp của nhân viên |
| `LeaveApproved` | Quản lý (hoặc HR với đơn của CEO) duyệt | `POST /leave-requests/{id}/approve` | `SUBMITTED` → `APPROVED` | Người duyệt | Nhân viên |
| `LeaveRejected` | Quản lý (hoặc HR với đơn của CEO) từ chối | `POST /leave-requests/{id}/reject` | `SUBMITTED` → `REJECTED` | Người từ chối | Nhân viên |
| `LeaveCancelled` | Nhân viên tự hủy đơn đang chờ | `POST /leave-requests/{id}/cancel` | `SUBMITTED` → `CANCELLED` | Nhân viên | Quản lý trực tiếp |
| `LeaveCompleted` | HR xác nhận hoàn tất | `POST /leave-requests/{id}/complete` | `APPROVED` → `COMPLETED` | Nhân viên HR | Nhân viên |

### Event của yêu cầu cập nhật hồ sơ (UC1, từ #86)

Các event này thuộc aggregate **yêu cầu cập nhật hồ sơ** (`employee.profile_change_request`). Hiện chúng được ghi chung vào `leave.outbox` và đi qua
cùng publisher, với routing key `leave.<Event>` (**nợ kỹ thuật** so với quy tắc 3 mục 6; chuyển sang `employee.outbox` khi làm
[ADR-15](adr/ADR-15-service-extraction.md)). Email chỉ là thông báo chung, không chứa giá trị hồ sơ, lý do từ chối hay số tài khoản.

| Event (`type`) | Phát khi | API gây ra | Email gửi tới |
|---|---|---|---|
| `ProfileChangeSubmitted` | Nhân viên gửi yêu cầu | `POST /employees/{id}/change-requests` | Mọi tài khoản có role HR (`iam.role_assignment`), **gộp tối đa 1 email mỗi giờ** (worker ghi mốc `ProfileHrDigest` vào `processed_event`) |
| `ProfileChangeDecided` | HR duyệt hoặc từ chối | `POST /change-requests/{id}/approve`, `/reject` | Chủ hồ sơ |
| `BankAccountChanged` | HR duyệt yêu cầu đổi tài khoản ngân hàng | `POST /change-requests/{id}/approve` | Chủ hồ sơ (cảnh báo nếu không phải họ yêu cầu) |

Payload (`ProfileEventPayload` trong `employee/profile-events.ts`): `requestId`, `employeeId`, `section`, `status`,
`occurredAt`, cộng `mail` (mục 3). Event được nhận dạng bằng `isProfileEvent(type)` (backend và `services/notification/src/templates.ts`).

**Event tài khoản, vai trò (UC8, [ADR-17](adr/ADR-17-authentication.md), [ADR-18](adr/ADR-18-authorization.md))**

Các event này thuộc aggregate **tài khoản** (`iam.user_account`, `aggregate_id` là id tài khoản). Chúng được ghi chung vào `leave.outbox` như event hồ sơ
(cùng nợ kỹ thuật), nhưng dùng routing key `identity.<Event>` (từ 26/11) và đi vào queue `identity.sync` cho worker của backend
(`IdentityWorker` → `identity-sync`, đồng bộ sang IdP), không qua notification service, không gửi email. Danh sách đầy đủ nằm ở
[UC8 spec mục 9.2](../features/UC8-authentication/spec.md#92-hợp-đồng-api); hằng số `IDENTITY_EVENTS` nằm trong
`identity/identity-events.ts`, và worker nhận dạng bằng `isIdentityEvent(type)`.

| Event (`type`) | Phát khi | API gây ra | Payload |
|---|---|---|---|
| `RoleGranted` | ADMIN cấp HR, ADMIN; lệnh `grant-admin` | `POST /admin/role-assignments` | `accountId`, `email`, `role`, `occurredAt` |
| `RoleRevoked` | ADMIN thu hồi | `DELETE /admin/role-assignments/{userId}/{role}` | như trên |
| `EmployeeCreated` | HR tạo hồ sơ (tài khoản `PENDING`) | `POST /employees` | `employeeId`, `accountId`, `email`, `fullName`, `occurredAt` |
| `AccountInviteRequested` | HR gửi (lại) lời mời | `POST /employees/{id}/account/invite` | như trên, thêm `previousStatus` (`NONE`, `INVITED`, `FAILED`) |
| `EmployeeTerminated` | Hồ sơ chuyển sang `TERMINATED` | `PATCH /employees/{id}` | `employeeId`, `accountId`, `email`, `occurredAt` |
| `EmployeeReinstated` | Hồ sơ từ `TERMINATED` về trạng thái khác | `PATCH /employees/{id}` | như trên |
| `EmployeeEmailChanged` | HR đổi email công ty của người đã có tài khoản | `PATCH /employees/{id}` | như trên, thêm `oldEmail` |

Nếu hồ sơ chưa có tài khoản thì việc nghỉ việc, khôi phục, đổi email không phát event. `IdentityWorker` chuyển các event này sang `IdentitySync`
(`worker/identity-sync.ts`): gọi IdP qua driver `IDP_ADMIN_DRIVER`, cập nhật `idp_status`, rồi đánh dấu `processed_event`. Mọi
thao tác trên IdP đều idempotent (tạo khi đã có thì chỉ gắn, khóa người không còn thì bỏ qua) nên giao hai lần không sinh hai tài khoản,
hai thư mời (AC-8.3.4). Khi IdP lỗi, worker thử lại; hết lượt thì worker ném lỗi và message vào DLQ (UC8 E6).

Ánh xạ hành động → event nằm ở `EVENT_OF_ACTION` trong `leave-events.ts`; nhóm người nhận do `recipientsOf()` tính, còn địa chỉ do
`NotificationRecipients` tính (`leave/outbox/notification-recipients.ts`). Nếu nhân viên không có quản lý trực tiếp thì nhóm
`APPROVERS` là nhóm HR (CEO, hoặc dữ liệu lỗi UC4 E8, có log cảnh báo).

## 3. Payload

Body của message là JSON của `LeaveEventPayload` (`leave-events.ts`). Cả 5 event dùng chung một cấu trúc:

| Trường | Kiểu JSON | Bắt buộc | Mô tả |
|---|---|---|---|
| `requestId` | string (uuid) | Có | Id đơn nghỉ (`leave_request.id`), cũng là `aggregate_id` trong outbox |
| `employeeId` | string (uuid) | Có | Nhân viên xin nghỉ |
| `leaveType` | string | Có | **Mã** loại phép (`leave_type.code`), ví dụ `ANNUAL` |
| `startDate` | string `YYYY-MM-DD` | Có | Ngày bắt đầu |
| `endDate` | string `YYYY-MM-DD` | Có | Ngày kết thúc |
| `halfDay` | `"AM"` \| `"PM"` \| null | Có (có thể null) | Nghỉ nửa ngày buổi sáng/chiều; null là cả ngày |
| `days` | number | Có | Số ngày trừ phép (bội số 0.5) |
| `actorId` | string (uuid) | Có | Người thực hiện hành động (xem bảng mục 2) |
| `comment` | string \| null | Có (có thể null) | Ghi chú khi duyệt/từ chối/hủy/hoàn tất; null với `LeaveRequested` |
| `occurredAt` | string ISO 8601 (UTC) | Có | Thời điểm ghi event |
| `mail` | mảng `{ group, to }` | Có trên queue (từ 26/11) | **Không lưu trong outbox**, publisher gắn lúc đẩy. `group`: `OWNER`, `APPROVERS`, `HR`; `to`: địa chỉ email. Một người chỉ ở nhóm đầu tiên; nhóm rỗng bị bỏ. Chỉ có email, không tên ([ADR-08](adr/ADR-08-field-encryption.md)). Event hồ sơ cũng có trường này; event tài khoản, tài liệu thì không |

Ví dụ (`LeaveApproved`):

```json
{
  "requestId": "6f1c2c0e-8a1b-4c0e-9d3f-2b7a5e1d9c40",
  "employeeId": "0b8e7f3a-5c2d-4e61-a9f0-3d1c7b2e8a55",
  "leaveType": "ANNUAL",
  "startDate": "2026-11-24",
  "endDate": "2026-11-25",
  "halfDay": null,
  "days": 1,
  "actorId": "9a4d2e1f-7b3c-4d5e-8f6a-1c2b3d4e5f60",
  "comment": "Đồng ý",
  "occurredAt": "2026-11-13T03:30:00.000Z",
  "mail": [{ "group": "OWNER", "to": ["nv01@hr.local"] }]
}
```

Ngày 24/11/2026 là ngày lễ nên khoảng 24–25/11 chỉ trừ 1 ngày.

**Metadata đi kèm message** (không nằm trong body):

| Thông tin | RabbitMQ | SQS |
|---|---|---|
| Id event (= `leave.outbox.id`, dạng chuỗi) | property `messageId` | message attribute `messageId` |
| Loại event | property `type` | message attribute `type` |
| Thời điểm tạo | property `timestamp` (giây Unix) | message attribute `createdAt` (ISO 8601) |
| Kiểu nội dung | `contentType: application/json`, `persistent: true` | – |
| W3C `traceparent` ([ADR-15](adr/ADR-15-service-extraction.md) bước 4, khi API bật tracing) | header `traceparent` | message attribute `traceparent` |

`traceparent` là của span `publish <type>` trên API, span này là con của request đã ghi event (cột `leave.outbox.trace_context`,
ghi bằng `writeOutbox` trong `messaging/outbox.ts`). Consumer tạo span `process <type>` là con của nó, nên trên Jaeger một trace đi
từ request duyệt đơn tới notification service. Nếu không có `traceparent` thì consumer bắt đầu trace mới.

## 4. Exchange, queue và driver

Driver được chọn bằng `QUEUE_DRIVER` ([bảng biến môi trường](../development/configuration.md#queue)). Code nghiệp vụ chỉ biết
interface `EventBus` (publish) và `EventConsumer` (consume) trong `backend/src/messaging/event-bus.ts`.

### RabbitMQ (local, docker-compose)

| Thành phần | Tên | Thuộc tính |
|---|---|---|
| Exchange | `hr.events` | `topic`, durable |
| Routing key | `leave.<type>` | ví dụ `leave.LeaveApproved` |
| Queue của notification service | `notification.leave` | durable, bind `leave.*`, dead letter → `notification.leave.dlq`; service tự khai báo khi kết nối |
| Dead letter queue | `notification.leave.dlq` | durable |
| Routing key tài khoản | `identity.<type>` | ví dụ `identity.RoleGranted` (từ 26/11; trước đó `leave.<type>`) |
| Queue của worker backend | `identity.sync` | durable, bind `identity.*`, dead letter → `identity.sync.dlq` |
| Routing key tài liệu | `document.<type>` | ví dụ `document.DocumentPublished` (UC5 13.2, từ `feat/assistant-service`) |
| Queue của assistant service | `assistant.document` | durable, bind `document.*`, dead letter → `assistant.document.dlq`; service tự khai báo khi kết nối (UC6) |

- Publisher dùng **confirm channel**: `publish()` chỉ xong khi broker xác nhận đã nhận.
- Notification service và worker dùng `prefetch(10)`; xử lý xong thì `ack`, nếu lỗi thì `nack` không requeue, và message vào DLQ ngay.
- Exchange, queue, binding do code tự khai báo khi kết nối (`assertExchange`, `assertQueue`), nên không cần tạo tay.
- Người vận hành xem queue ở RabbitMQ Management http://localhost:15672 (`hr` / `hr`).

### Amazon SQS (staging)

| Thành phần | Tên (Terraform, `infra/staging/sqs_worker.tf`) | Thuộc tính |
|---|---|---|
| Queue chính | `hr-platform-staging-leave-notifications` | standard, visibility timeout 60 giây, giữ 4 ngày, mã hóa KMS |
| Dead letter queue | `hr-platform-staging-leave-notifications-dlq` | giữ 14 ngày |
| Redrive | `maxReceiveCount = 5` | nhận lỗi 5 lần thì chuyển DLQ |

- SQS không có exchange: API gửi thẳng vào queue chính (`SQS_QUEUE_URL`), notification service long polling 20 giây, tối đa 10 message mỗi lần.
- Xử lý xong thì consumer xóa message; nếu lỗi thì **không xóa**, và message hiện lại sau visibility timeout.
- Nếu đổi sang queue FIFO (URL đuôi `.fifo`), code tự đặt `MessageGroupId = leave` và `MessageDeduplicationId` = id event.
- Quyền gửi/nhận được lấy từ IAM role của task ECS (API) và ECS task (notification, worker), không dùng access key.
- Event tài khoản (`identity.*`) được gửi vào queue riêng `SQS_IDENTITY_QUEUE_URL` và worker của backend nghe queue này; với FIFO, `MessageGroupId = identity`.
  Nếu chưa đặt biến này thì API bỏ qua event tài khoản như event tài liệu. Terraform cho queue này nằm ở PR riêng của notification service.
- Event tài liệu (`Document*`) được gửi vào queue riêng `SQS_ASSISTANT_QUEUE_URL` (`backend/src/messaging/routing.ts`); nếu chưa đặt
  biến này thì API bỏ qua event tài liệu (đánh dấu đã gửi, ghi log cảnh báo một lần mỗi process). Với FIFO, `MessageGroupId = document`. Hệ thống chưa có SNS
  fan-out (mục 7), nên mỗi loại event đi đúng một queue.

## 5. Bảo đảm giao nhận và chống trùng

| Bảo đảm | Cách làm |
|---|---|
| Không mất event khi API hoặc queue chết | Outbox trong cùng transaction; chỉ đánh dấu đã gửi sau khi broker xác nhận; queue durable |
| Giao **ít nhất một lần** | Cả RabbitMQ và SQS standard đều có thể giao lại |
| Không gửi email trùng | Notification service tra `notification.processed_event` theo id event trước khi gửi; mỗi nhóm gửi xong ghi `<id>#<nhóm>`, gửi hết mới ghi id (`ON CONFLICT DO NOTHING`). Giao lại sau lỗi giữa chừng chỉ gửi nhóm chưa nhận |
| Lỗi tạm thời của dịch vụ email (NFR-3.5) | Mỗi lần gửi chờ tối đa 10 s; thử tối đa 3 lần, chờ 1 s, 2 s giữa các lần (`MAIL_*`, [configuration.md mục 2b](../development/configuration.md)). SES chia lô 49 người, thử lại theo lô |
| Không lặp vô hạn khi lỗi | RabbitMQ: nack → DLQ ngay. SQS: sau 5 lần nhận → DLQ |
| Event thiếu `payload.mail` (API bản cũ) hoặc không phải event nghỉ phép, hồ sơ (event tài khoản phát trước khi tách `identity.*`) | Notification service báo lỗi → DLQ, không lặng lẽ bỏ. Triển khai API và service cùng lúc; còn sót thì đẩy từ DLQ sang đúng queue |
| Thứ tự | Publisher gửi theo `id` outbox, nhưng queue không bảo đảm giữ thứ tự (SQS Standard, giao lại, đẩy lại từ DLQ). Worker không dựa vào thứ tự (mỗi event độc lập, chỉ để gửi email). Assistant service **có** phụ thuộc thứ tự: dùng id outbox làm mốc, bỏ event cũ hơn mốc đã áp dụng (UC6 spec 13.2) |

Giới hạn hiện tại là: nếu email đã gửi nhưng service chết trước khi ghi dấu nhóm, event được giao lại sẽ gửi email nhóm đó lần
hai. Điều này chấp nhận được với email thông báo.

**Theo dõi và xử lý sự cố:**

- Event chưa gửi được: `SELECT id, event_type, attempts, last_error FROM leave.outbox WHERE published_at IS NULL ORDER BY id;`
- Event đã xử lý: `SELECT * FROM notification.processed_event ORDER BY processed_at DESC LIMIT 20;`
- Message lỗi nằm trong DLQ (`notification.leave.dlq` hoặc SQS `...-dlq`). Người vận hành sửa nguyên nhân rồi chuyển message lại queue chính
  (RabbitMQ: shovel/plugin; SQS: "Start DLQ redrive" trên console).

## 6. Quy tắc khi đổi hợp đồng

1. **Thêm trường** vào payload: được phép, vì worker cũ bỏ qua trường lạ. Người sửa cập nhật `LeaveEventPayload`, mục 3 của file này và test
   `leave-events.spec.ts` trong cùng PR.
2. **Đổi tên, xóa trường hoặc đổi kiểu**: không được sửa tại chỗ. Người sửa thêm event mới (ví dụ `LeaveApprovedV2`) hoặc thêm trường mới,
   chạy song song đến khi worker cũ không còn, rồi mới bỏ cái cũ. Lý do là lúc deploy, outbox và queue có thể còn event dạng cũ.
3. **Thêm loại event mới**: người sửa thêm vào `LeaveEventType`, đặt routing key theo dạng `<module>.<Event>`; thêm consumer nếu cần.
   Thực tế (23/11/2026): mọi module đang ghi chung `leave.outbox` cùng một publisher (identity, employee, và document từ
   `feat/assistant-service`), routing key theo module (`leave.*`, `document.*`) do `messaging/routing.ts` quyết định. Việc tách
   outbox theo schema là **nợ kỹ thuật** và sẽ làm khi tách publisher; không tạo outbox thứ hai trước đó vì sẽ cần thêm publisher.
4. Khi đổi tên exchange/queue, người sửa phải sửa đồng thời code (`rabbitmq.ts`), Terraform (`sqs_worker.tf`) và file này.

## 7. Thay đổi theo ADR-15

[ADR-15](adr/ADR-15-service-extraction.md) tách Notification và Assistant (trước gọi là Search, đổi theo [ADR-16](adr/ADR-16-policy-assistant.md)) thành service riêng. Khi làm, các thay đổi sau đi
cùng PR code, và các mục ở trên được cập nhật lại:

| Thay đổi | Theo quy tắc | Ghi chú |
|---|---|---|
| ~~Thêm `recipientEmail`, `recipientName`~~ **Đã làm 26/11** (`feat/notification-service`) dưới dạng trường `mail` (mục 3), chỉ email, không tên | Quy tắc 1 (thêm trường) | Notification service không đọc `employee.*`, `iam.*` (user `notification_svc`) |
| Event tài khoản tách routing key `identity.*`, queue `identity.sync`: **đã làm 26/11** | Quy tắc 4 | Worker backend chỉ còn identity-sync và job |
| ~~Thêm `document.outbox`~~ **Đã làm** (`feat/assistant-service`): event `document.<Event>` ghi vào `leave.outbox` chung (quy tắc 3) | Quy tắc 3 | Assistant service (UC6, [ADR-16](adr/ADR-16-policy-assistant.md)) nhận để cập nhật index. Tên event, payload: [UC5 spec 13.2](../features/UC5-document-repository/spec.md#132-event-cho-trợ-lý-adr-15) |
| Queue `assistant.document` bind `document.*` vào `hr.events` (local): **đã làm** (mục 4). SNS topic `hr-events` trước các queue SQS (AWS): chưa, hiện API gửi thẳng vào hai queue | Quy tắc 4 | Fan-out: một event đến nhiều consumer; sửa Terraform và file này |
| ~~Thêm `traceparent`~~ **Đã làm 26/11** (`feat/tracing-otel`): header RabbitMQ, message attribute SQS, cột `leave.outbox.trace_context` (mục 3) | Quy tắc 1 | Consumer cũ bỏ qua header lạ |

## 8. Event nghỉ phép dự kiến cho UC3, UC4 (thiết kế 18/11/2026, chưa áp dụng)

Các event này được thêm theo quy tắc 3 (loại event mới) trong cùng PR code của từng nhánh ([UC3 spec 13.6](../features/UC3-create-leave-request/spec.md#136-thiết-kế-dữ-liệu-chung-uc3-uc4)).
Payload làm theo [UC4 13.2](../features/UC4-approve-leave-request/spec.md#132-riêng-tư-đơn-nghỉ-br-14-br-15): chỉ id và dữ liệu định
tuyến; email chỉ chứa câu báo chung (BR-15).

| Event (`type`) | Phát khi | API hoặc job | Email gửi tới | Nhánh |
|---|---|---|---|---|
| `LeaveManagerApproved` | Quản lý duyệt đơn cần HR duyệt thêm | `POST …/approve` | Chủ đơn; nhóm HR | `feat/leave-hr-approval` |
| `LeaveHrApproved`, `LeaveHrRejected` | HR duyệt thêm, từ chối | `POST …/hr-approve`, `…/hr-reject` | Chủ đơn (từ chối: thêm quản lý) | `feat/leave-hr-approval` |
| `LeaveCancelRequested` | Chủ đơn đề nghị hủy đơn đã duyệt | `POST …/cancel-request` | Người có quyền xác nhận (quản lý trực tiếp, người duyệt thay; HR nếu đơn đã qua HR hoặc của CEO) | `feat/leave-cancel-rules` |
| `LeaveCancelled` (thêm trường `reason`: `OWNER`, `CANCEL_REQUEST_APPROVED`, `SYSTEM`) | Như hiện nay, cộng xác nhận đề nghị hủy và hệ thống hủy khi nghỉ việc | `POST …/cancel`, `…/cancel-request/approve`, job nghỉ việc của Leave | Chủ đơn, quản lý trực tiếp; nhóm HR nếu đơn đã qua HR | `feat/leave-cancel-rules` |
| `LeaveCancelRequestRejected` | Người duyệt bác đề nghị hủy | `POST …/cancel-request/reject` | Chủ đơn | `feat/leave-cancel-rules` |
| `LeaveReminder` (`stage`: `SUBMITTED`, `PENDING_HR`) | Đơn chờ quá một ngày làm việc đầy đủ | Job nhắc đơn | Người duyệt đang có quyền hoặc nhóm HR | `feat/leave-reminders` |
| `LeaveRecalculated` | HR tính lại số ngày sau khi sửa lịch lễ | `POST …/recalculate` | Chủ đơn | `feat/leave-holidays` |

Lần kiểm chéo ngày 21/11 đã bỏ dòng `EmployeeTerminated (employeeId, effectiveDate)` đã ghi ở đây vì trùng tên với event của UC8 (mục 3,
payload `employeeId`, `accountId`, `email`, chỉ phát khi hồ sơ có tài khoản). Module Leave xử lý nghỉ việc bằng job quét hồ sơ
`TERMINATED` ([UC3 spec 13.2](../features/UC3-create-leave-request/spec.md#132-cấp-và-tính-phép-năm-br-01-ac-313-ac-315-ac-317)), không cần event.
Các hành động audit đi kèm gồm `LEAVE_CANCEL_REQUEST`, `LEAVE_CANCEL_APPROVED`, `LEAVE_CANCEL_REQUEST_REJECT`, `LEAVE_RECALCULATE`,
`LEAVE_BALANCE_ADJUST`, `LEAVE_BALANCE_OVERDRAWN`, `HOLIDAY_CREATE`, `HOLIDAY_DELETE`.
