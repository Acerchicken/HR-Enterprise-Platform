# Hợp đồng event và queue – HRHelper (HR Enterprise Platform)

> Đây là phụ lục của [SAD phần 2](SAD-2-software-architecture.md#7-pattern-đảm-bảo-đúng-nghiệp-vụ). File này mô tả event nghiệp vụ mà API
> phát ra qua transactional outbox và cách notification service, worker nhận chúng: tên event, payload, tên exchange/queue, bảo đảm
> giao nhận và chống trùng. Hợp đồng API đồng bộ (REST) nằm ở [`openapi.yaml`](../openapi.yaml).
>
> Nguồn trong code: `backend/src/modules/leave/outbox/` (event, publisher), `backend/src/messaging/` (driver RabbitMQ, SQS),
> `backend/src/worker/` (worker: event tài khoản), `services/notification/` (gửi email), `infra/staging/sqs_worker.tf` (queue trên AWS).

| Phiên bản | Ngày | Người viết | Nội dung cập nhật |
|---|---|---|---|
| 1.0 | 13/11/2026 | TV1 Duong | Phiên bản đầu tiên: mô tả 5 event nghỉ phép, cấu hình RabbitMQ (local) và SQS (staging). |
| 1.1 | 15/11/2026 | TV1 Duong | Bổ sung mục 7: các thay đổi dự kiến theo [ADR-15](adr/ADR-15-service-extraction.md) (tại thời điểm đó chưa áp dụng). |
| 1.2 | 26/11/2026 | TV1 Duong | Hoàn thành [ADR-15](adr/ADR-15-service-extraction.md) bước 1: bổ sung trường `mail` (danh sách người nhận) vào payload, tách notification service và queue `identity.sync`. |
| 1.3 | 26/11/2026 | TV1 Duong | Hoàn thành [ADR-15](adr/ADR-15-service-extraction.md) bước 4: bổ sung `traceparent` vào bảng outbox (`trace_context`), header của RabbitMQ và attribute của SQS. |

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

| Tên Event (`type`) | Thời điểm phát sinh | API kích hoạt | Chuyển đổi trạng thái | Giá trị `actorId` | Đối tượng nhận email |
|---|---|---|---|---|---|
| `LeaveRequested` | Khi nhân viên tạo mới đơn nghỉ phép | `POST /leave-requests` | → `SUBMITTED` | ID nhân viên tạo đơn | Quản lý trực tiếp của nhân viên |
| `LeaveApproved` | Khi quản lý (hoặc HR đối với đơn của CEO) phê duyệt đơn | `POST /leave-requests/{id}/approve` | `SUBMITTED` → `APPROVED` | ID người phê duyệt | Nhân viên tạo đơn |
| `LeaveRejected` | Khi quản lý (hoặc HR đối với đơn của CEO) từ chối đơn | `POST /leave-requests/{id}/reject` | `SUBMITTED` → `REJECTED` | ID người từ chối | Nhân viên tạo đơn |
| `LeaveCancelled` | Khi nhân viên tự hủy đơn đang ở trạng thái chờ duyệt | `POST /leave-requests/{id}/cancel` | `SUBMITTED` → `CANCELLED` | ID nhân viên | Quản lý trực tiếp |
| `LeaveCompleted` | Khi HR xác nhận hoàn tất đơn nghỉ phép | `POST /leave-requests/{id}/complete` | `APPROVED` → `COMPLETED` | ID nhân viên HR | Nhân viên tạo đơn |

### Event của yêu cầu cập nhật hồ sơ (UC1, từ #86)

Các event dưới đây thuộc aggregate **yêu cầu cập nhật hồ sơ** (`employee.profile_change_request`). Hiện tại, chúng được ghi chung vào bảng `leave.outbox` và đi qua cùng một publisher với routing key dạng `leave.<Event>` (đây là một **nợ kỹ thuật** so với quy tắc 3 ở mục 6 và sẽ được tách sang `employee.outbox` khi triển khai tiếp [ADR-15](adr/ADR-15-service-extraction.md)). Nội dung email chỉ là thông báo chung, tuyệt đối không chứa giá trị hồ sơ, lý do từ chối hay số tài khoản ngân hàng.

| Tên Event (`type`) | Thời điểm phát sinh | API kích hoạt | Đối tượng nhận email |
|---|---|---|---|
| `ProfileChangeSubmitted` | Khi nhân viên gửi yêu cầu cập nhật hồ sơ | `POST /employees/{id}/change-requests` | Tất cả tài khoản có vai trò HR (`iam.role_assignment`), được **gộp tối đa 1 email mỗi giờ** (worker ghi mốc `ProfileHrDigest` vào bảng `processed_event`). |
| `ProfileChangeDecided` | Khi HR phê duyệt hoặc từ chối yêu cầu | `POST /change-requests/{id}/approve`, `/reject` | Chủ hồ sơ |
| `BankAccountChanged` | Khi HR phê duyệt yêu cầu thay đổi tài khoản ngân hàng | `POST /change-requests/{id}/approve` | Chủ hồ sơ (kèm cảnh báo bảo mật nếu người dùng không phải là người thực hiện yêu cầu). |

Payload (`ProfileEventPayload` trong `employee/profile-events.ts`): `requestId`, `employeeId`, `section`, `status`,
`occurredAt`, cộng `mail` (mục 3). Event được nhận dạng bằng `isProfileEvent(type)` (backend và `services/notification/src/templates.ts`).

**Event tài khoản, vai trò (UC8, [ADR-17](adr/ADR-17-authentication.md), [ADR-18](adr/ADR-18-authorization.md))**

Các event này thuộc aggregate **tài khoản** (`iam.user_account`, `aggregate_id` là id tài khoản). Chúng được ghi chung vào `leave.outbox` như event hồ sơ
(cùng nợ kỹ thuật), nhưng dùng routing key `identity.<Event>` (từ 26/11) và đi vào queue `identity.sync` cho worker của backend
(`IdentityWorker` → `identity-sync`, đồng bộ sang IdP), không qua notification service, không gửi email. Danh sách đầy đủ nằm ở
[UC8 spec mục 9.2](../features/UC8-authentication/spec.md#92-hợp-đồng-api); hằng số `IDENTITY_EVENTS` nằm trong
`identity/identity-events.ts`, và worker nhận dạng bằng `isIdentityEvent(type)`.

| Tên Event (`type`) | Thời điểm phát sinh | API kích hoạt | Các trường trong Payload |
|---|---|---|---|
| `RoleGranted` | Khi ADMIN cấp vai trò HR hoặc ADMIN, hoặc khi chạy lệnh `grant-admin` | `POST /admin/role-assignments` | `accountId`, `email`, `role`, `occurredAt` |
| `RoleRevoked` | Khi ADMIN thu hồi vai trò của người dùng | `DELETE /admin/role-assignments/{userId}/{role}` | Tương tự `RoleGranted` |
| `EmployeeCreated` | Khi HR tạo hồ sơ nhân viên mới (tài khoản ở trạng thái `PENDING`) | `POST /employees` | `employeeId`, `accountId`, `email`, `fullName`, `occurredAt` |
| `AccountInviteRequested` | Khi HR gửi (hoặc gửi lại) lời mời kích hoạt tài khoản | `POST /employees/{id}/account/invite` | Tương tự `EmployeeCreated`, bổ sung thêm `previousStatus` (`NONE`, `INVITED`, `FAILED`) |
| `EmployeeTerminated` | Khi trạng thái hồ sơ chuyển sang `TERMINATED` | `PATCH /employees/{id}` | `employeeId`, `accountId`, `email`, `occurredAt` |
| `EmployeeReinstated` | Khi hồ sơ chuyển từ `TERMINATED` về một trạng thái hoạt động khác | `PATCH /employees/{id}` | Tương tự `EmployeeTerminated` |
| `EmployeeEmailChanged` | Khi HR cập nhật email công ty của nhân viên đã có tài khoản | `PATCH /employees/{id}` | Tương tự `EmployeeTerminated`, bổ sung thêm `oldEmail` |

Nếu hồ sơ chưa có tài khoản thì việc nghỉ việc, khôi phục, đổi email không phát event. `IdentityWorker` chuyển các event này sang `IdentitySync`
(`worker/identity-sync.ts`): gọi IdP qua driver `IDP_ADMIN_DRIVER`, cập nhật `idp_status`, rồi đánh dấu `processed_event`. Mọi
thao tác trên IdP đều idempotent (tạo khi đã có thì chỉ gắn, khóa người không còn thì bỏ qua) nên giao hai lần không sinh hai tài khoản,
hai thư mời (AC-8.3.4). Khi IdP lỗi, worker thử lại; hết lượt thì worker ném lỗi và message vào DLQ (UC8 E6).

Ánh xạ hành động → event nằm ở `EVENT_OF_ACTION` trong `leave-events.ts`; nhóm người nhận do `recipientsOf()` tính, còn địa chỉ do
`NotificationRecipients` tính (`leave/outbox/notification-recipients.ts`). Nếu nhân viên không có quản lý trực tiếp thì nhóm
`APPROVERS` là nhóm HR (CEO, hoặc dữ liệu lỗi UC4 E8, có log cảnh báo).

## 3. Payload

Body của message là JSON của `LeaveEventPayload` (`leave-events.ts`). Cả 5 event dùng chung một cấu trúc:

| Tên trường | Kiểu JSON | Bắt buộc | Ý nghĩa & Quy tắc |
|---|---|---|---|
| `requestId` | string (uuid) | Có | ID của đơn nghỉ phép (`leave_request.id`), đồng thời là `aggregate_id` trong bảng outbox. |
| `employeeId` | string (uuid) | Có | ID của nhân viên tạo đơn xin nghỉ. |
| `leaveType` | string | Có | **Mã** loại phép (`leave_type.code`), ví dụ: `ANNUAL`. |
| `startDate` | string `YYYY-MM-DD` | Có | Ngày bắt đầu nghỉ. |
| `endDate` | string `YYYY-MM-DD` | Có | Ngày kết thúc nghỉ. |
| `halfDay` | `"AM"` \| `"PM"` \| null | Có (có thể null) | Chỉ định nghỉ nửa ngày buổi sáng (`AM`) hoặc buổi chiều (`PM`); giá trị `null` nghĩa là nghỉ cả ngày. |
| `days` | number | Có | Tổng số ngày bị trừ phép (luôn là bội số của `0.5`). |
| `actorId` | string (uuid) | Có | ID của người thực hiện hành động (chi tiết xem bảng ở mục 2). |
| `comment` | string \| null | Có (có thể null) | Ghi chú kèm theo khi duyệt, từ chối, hủy hoặc hoàn tất; nhận giá trị `null` đối với event `LeaveRequested`. |
| `occurredAt` | string ISO 8601 (UTC) | Có | Thời điểm phát sinh và ghi nhận event. |
| `mail` | mảng `{ group, to }` | Có trên queue (từ 26/11) | **Không lưu trong bảng outbox** mà được publisher tự động gắn vào lúc đẩy lên queue. Trong đó `group` gồm `OWNER`, `APPROVERS`, `HR`; `to` là danh sách địa chỉ email. Mỗi người chỉ xuất hiện ở nhóm đầu tiên mà họ thuộc về; các nhóm rỗng sẽ bị loại bỏ. Trường này chỉ chứa email, không kèm tên ([ADR-08](adr/ADR-08-field-encryption.md)). Event hồ sơ cũng có trường này, còn event tài khoản và tài liệu thì không. |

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

| Thành phần | Tên định danh | Thuộc tính & Cấu hình |
|---|---|---|
| Exchange | `hr.events` | Loại `topic`, chế độ `durable`. |
| Routing key (nghỉ phép & hồ sơ) | `leave.<type>` | Ví dụ: `leave.LeaveApproved`. |
| Queue của notification service | `notification.leave` | Chế độ `durable`, gắn với `leave.*`, dead letter trỏ về `notification.leave.dlq`; service tự động khai báo khi kết nối. |
| Dead letter queue (notification) | `notification.leave.dlq` | Chế độ `durable`. |
| Routing key (tài khoản) | `identity.<type>` | Ví dụ: `identity.RoleGranted` (áp dụng từ 26/11; trước đó dùng `leave.<type>`). |
| Queue của worker backend | `identity.sync` | Chế độ `durable`, gắn với `identity.*`, dead letter trỏ về `identity.sync.dlq`. |
| Routing key (tài liệu) | `document.<type>` | Ví dụ: `document.DocumentPublished` (theo UC5 13.2, từ nhánh `feat/assistant-service`). |
| Queue của assistant service | `assistant.document` | Chế độ `durable`, gắn với `document.*`, dead letter trỏ về `assistant.document.dlq`; service tự động khai báo khi kết nối (UC6). |

- Publisher dùng **confirm channel**: `publish()` chỉ xong khi broker xác nhận đã nhận.
- Notification service và worker dùng `prefetch(10)`; xử lý xong thì `ack`, nếu lỗi thì `nack` không requeue, và message vào DLQ ngay.
- Exchange, queue, binding do code tự khai báo khi kết nối (`assertExchange`, `assertQueue`), nên không cần tạo tay.
- Người vận hành xem queue ở RabbitMQ Management http://localhost:15672 (`hr` / `hr`).

### Amazon SQS (staging)

| Thành phần | Tên (trong Terraform `infra/staging/sqs_worker.tf`) | Thuộc tính & Cấu hình |
|---|---|---|
| Queue chính | `hr-platform-staging-leave-notifications` | Loại `standard`, visibility timeout 60 giây, lưu giữ message trong 4 ngày, mã hóa bằng KMS. |
| Dead letter queue | `hr-platform-staging-leave-notifications-dlq` | Lưu giữ message tối đa 14 ngày. |
| Chính sách Redrive | `maxReceiveCount = 5` | Nếu xử lý thất bại 5 lần liên tiếp, message sẽ được chuyển sang DLQ. |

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

| Cam kết đảm bảo | Cơ chế thực hiện |
|---|---|
| Không làm mất event khi API hoặc queue gặp sự cố | Ghi bảng outbox trong cùng transaction nghiệp vụ; chỉ đánh dấu đã gửi sau khi broker xác nhận; cấu hình queue ở chế độ `durable`. |
| Giao nhận **ít nhất một lần** (at-least-once) | Cả RabbitMQ và SQS Standard đều có thể giao lại cùng một message trong trường hợp mạng hoặc consumer gián đoạn. |
| Không gửi trùng email | Notification service kiểm tra `notification.processed_event` theo ID event trước khi gửi; mỗi khi gửi xong một nhóm sẽ ghi ngay `<id>#<nhóm>`, và chỉ ghi ID tổng sau khi hoàn tất tất cả các nhóm (`ON CONFLICT DO NOTHING`). Nếu lỗi giữa chừng và được giao lại, hệ thống chỉ gửi bù cho các nhóm chưa nhận. |
| Xử lý lỗi tạm thời từ dịch vụ email (NFR-3.5) | Mỗi lần gọi gửi email có timeout tối đa 10 giây; thử lại tối đa 3 lần với thời gian chờ 1 giây và 2 giây giữa các lần (`MAIL_*`, xem [configuration.md mục 2b](../development/configuration.md)). Riêng SES sẽ chia lô tối đa 49 người nhận và thử lại theo từng lô. |
| Tránh lặp vô hạn khi gặp lỗi | Trên RabbitMQ: `nack` để đẩy thẳng vào DLQ ngay lập tức. Trên SQS: sau 5 lần nhận lỗi sẽ tự động chuyển sang DLQ. |
| Xử lý event thiếu `payload.mail` (từ API bản cũ) hoặc sai loại event (ví dụ event tài khoản phát ra trước khi tách `identity.*`) | Notification service sẽ báo lỗi và đẩy message sang DLQ thay vì âm thầm bỏ qua. Khi triển khai cần deploy API và service đồng thời; nếu còn sót message cũ thì đẩy từ DLQ sang đúng queue xử lý. |
| Thứ tự xử lý event | Publisher luôn gửi theo thứ tự `id` outbox tăng dần, nhưng bản thân queue không cam kết giữ thứ tự tuyệt đối (do đặc tính của SQS Standard, việc giao lại hoặc redrive từ DLQ). Notification worker không phụ thuộc vào thứ tự vì mỗi event gửi email là độc lập. Ngược lại, assistant service **có** phụ thuộc thứ tự nên dùng `id` outbox làm mốc và bỏ qua các event cũ hơn mốc đã áp dụng (UC6 spec 13.2). |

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

| Thay đổi | Quy tắc áp dụng | Ghi chú |
|---|---|---|
| ~~Thêm `recipientEmail`, `recipientName`~~ **Đã hoàn thành ngày 26/11** (`feat/notification-service`) dưới dạng trường `mail` (xem mục 3), chỉ chứa email và không kèm tên. | Quy tắc 1 (thêm trường) | Notification service không được phép đọc `employee.*` hay `iam.*` (chỉ dùng tài khoản `notification_svc`). |
| Tách event tài khoản sang routing key `identity.*` và queue `identity.sync`: **đã hoàn thành ngày 26/11**. | Quy tắc 4 | Worker backend hiện chỉ đảm nhận `identity-sync` và các tác vụ định kỳ. |
| ~~Thêm `document.outbox`~~ **Đã hoàn thành** (`feat/assistant-service`): các event `document.<Event>` được ghi vào bảng `leave.outbox` dùng chung (theo quy tắc 3). | Quy tắc 3 | Assistant service (UC6, [ADR-16](adr/ADR-16-policy-assistant.md)) tiếp nhận các event này để cập nhật chỉ mục tìm kiếm. Chi tiết tên event và payload xem tại [UC5 spec 13.2](../features/UC5-document-repository/spec.md#132-event-cho-trợ-lý-adr-15). |
| Queue `assistant.document` bind `document.*` vào `hr.events` (môi trường local): **đã hoàn thành** (xem mục 4). Riêng SNS topic `hr-events` đứng trước các queue SQS (AWS): hiện chưa làm, API đang gửi trực tiếp vào từng queue. | Quy tắc 4 | Cơ chế fan-out cho phép một event đi đến nhiều consumer khác nhau; khi triển khai cần cập nhật đồng thời Terraform và tài liệu này. |
| ~~Thêm `traceparent`~~ **Đã hoàn thành ngày 26/11** (`feat/tracing-otel`): bổ sung vào header RabbitMQ, message attribute SQS và cột `leave.outbox.trace_context` (xem mục 3). | Quy tắc 1 | Các consumer phiên bản cũ sẽ tự động bỏ qua các header lạ. |

## 8. Event nghỉ phép dự kiến cho UC3, UC4 (thiết kế ngày 18/11/2026, chưa áp dụng)

Các event dưới đây được bổ sung theo quy tắc 3 (thêm loại event mới) ngay trong cùng PR mã nguồn của từng nhánh tính năng ([UC3 spec 13.6](../features/UC3-create-leave-request/spec.md#136-thiết-kế-dữ-liệu-chung-uc3-uc4)).
Cấu trúc payload tuân thủ [UC4 13.2](../features/UC4-approve-leave-request/spec.md#132-riêng-tư-đơn-nghỉ-br-14-br-15): chỉ mang ID và dữ liệu định tuyến; nội dung email chỉ chứa thông báo chung (BR-15).

| Tên Event (`type`) | Thời điểm phát sinh | API hoặc Job kích hoạt | Đối tượng nhận email | Nhánh phát triển |
|---|---|---|---|---|
| `LeaveManagerApproved` | Khi quản lý phê duyệt đơn thuộc diện cần HR duyệt bổ sung | `POST …/approve` | Chủ đơn và nhóm HR | `feat/leave-hr-approval` |
| `LeaveHrApproved`, `LeaveHrRejected` | Khi HR duyệt bổ sung hoặc từ chối đơn | `POST …/hr-approve`, `…/hr-reject` | Chủ đơn (nếu bị từ chối: gửi thêm cho quản lý) | `feat/leave-hr-approval` |
| `LeaveCancelRequested` | Khi chủ đơn gửi đề nghị hủy một đơn đã được duyệt | `POST …/cancel-request` | Người có thẩm quyền xác nhận (quản lý trực tiếp, người duyệt thay; hoặc HR nếu đơn đã qua HR duyệt hay là đơn của CEO) | `feat/leave-cancel-rules` |
| `LeaveCancelled` (bổ sung trường `reason`: `OWNER`, `CANCEL_REQUEST_APPROVED`, `SYSTEM`) | Tương tự hiện tại, cộng thêm trường hợp xác nhận đề nghị hủy và hệ thống tự động hủy khi nhân viên nghỉ việc | `POST …/cancel`, `…/cancel-request/approve`, hoặc job xử lý nghỉ việc của module Leave | Chủ đơn, quản lý trực tiếp; gửi thêm cho nhóm HR nếu đơn đã từng qua bước HR duyệt | `feat/leave-cancel-rules` |
| `LeaveCancelRequestRejected` | Khi người duyệt bác bỏ đề nghị hủy đơn | `POST …/cancel-request/reject` | Chủ đơn | `feat/leave-cancel-rules` |
| `LeaveReminder` (`stage`: `SUBMITTED`, `PENDING_HR`) | Khi đơn chờ duyệt quá một ngày làm việc đầy đủ | Job nhắc duyệt đơn | Người duyệt đang có thẩm quyền hoặc nhóm HR | `feat/leave-reminders` |
| `LeaveRecalculated` | Khi HR tính lại số ngày nghỉ sau khi cập nhật lịch nghỉ lễ | `POST …/recalculate` | Chủ đơn | `feat/leave-holidays` |

Lần kiểm chéo ngày 21/11 đã bỏ dòng `EmployeeTerminated (employeeId, effectiveDate)` đã ghi ở đây vì trùng tên với event của UC8 (mục 3,
payload `employeeId`, `accountId`, `email`, chỉ phát khi hồ sơ có tài khoản). Module Leave xử lý nghỉ việc bằng job quét hồ sơ
`TERMINATED` ([UC3 spec 13.2](../features/UC3-create-leave-request/spec.md#132-cấp-và-tính-phép-năm-br-01-ac-313-ac-315-ac-317)), không cần event.
Các hành động audit đi kèm gồm `LEAVE_CANCEL_REQUEST`, `LEAVE_CANCEL_APPROVED`, `LEAVE_CANCEL_REQUEST_REJECT`, `LEAVE_RECALCULATE`,
`LEAVE_BALANCE_ADJUST`, `LEAVE_BALANCE_OVERDRAWN`, `HOLIDAY_CREATE`, `HOLIDAY_DELETE`.
