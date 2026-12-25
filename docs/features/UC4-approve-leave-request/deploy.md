# UC4 – Duyệt đơn nghỉ: triển khai

> Cách chạy chung, staging và rollback chung được mô tả ở [README](../README.md#môi-trường). File này chỉ ghi phần riêng của UC4.
> UC4 dùng chung module, bảng và migration với [UC3](../UC3-create-leave-request/deploy.md).

## 1. Thành phần

| Thành phần | Phần của UC4 |
|---|---|
| API | `backend/src/modules/leave` (pending-approval, approve, reject, complete, chi tiết và lịch sử) |
| Outbox, queue, notification service | API ghi event vào `leave.outbox` trong cùng giao dịch; publisher gắn email người nhận (`NotificationRecipients`) rồi đẩy lên RabbitMQ hoặc SQS; `services/notification` gửi email, chống gửi trùng bằng `notification.processed_event` (từ 26/11, trước đó là worker của backend) |
| Web | `/approvals?type=leave` (quản lý, HR với đơn CEO), `/approvals?type=leave-complete` (HR hoàn tất), `/leave/:id`; hiện code còn `/leave/approvals`, `/leave/hr` (sẽ chuyển tiếp) |
| Database | `leave.leave_request_history`, `leave.outbox`, `notification.processed_event` |

## 2. Biến môi trường

| Biến | Local | Staging | Thiếu thì sao |
|---|---|---|---|
| `QUEUE_DRIVER` | Suy ra `rabbitmq` | `sqs` | API `none`: event nằm trong outbox |
| `RABBITMQ_URL` / `SQS_QUEUE_URL`, `AWS_REGION` | `amqp://hr:hr@rabbitmq:5672` | URL queue SQS | Event nằm trong outbox |
| Notification service: `NOTIFICATION_DB_URL`, `MAIL_DRIVER`, `SMTP_*`, `MAIL_TIMEOUT_MS`, `MAIL_ATTEMPTS` ([configuration.md mục 2b](../../development/configuration.md)) | Mailpit `1025` | `MAIL_DRIVER=ses`, `SMTP_FROM`, user `notification_svc` | Email lỗi: thử lại 3 lần có giãn cách, rồi vào DLQ |

## 3. Hạ tầng

| Môi trường | Tài nguyên | File |
|---|---|---|
| Local | RabbitMQ (queue `notification.leave`, DLQ `notification.leave.dlq`), service `notification`, Mailpit | `docker-compose.yml` |
| Staging | SQS + DLQ, ECS Fargate cho notification service, SES (identity người gửi, quyền `ses:SendEmail` cho task notification). Terraform cho task notification: PR riêng | `infra/staging/sqs_worker.tf`, `ses_alarms.tf` |

## 4. Các bước

- Notification service có image riêng (`services/notification/Dockerfile`). Cần deploy API và notification **cùng lúc**, vì event từ API bản cũ không có người nhận và sẽ vào DLQ ([README của service](../../../services/notification/README.md#khi-triển-khai-bản-này-lần-đầu)).
- Kiểm DLQ sau mỗi lần deploy: nếu DLQ có message thì đó là email đã hỏng sau các lần thử.

## 5. Kiểm tra sau deploy

1. `manager@hr.local` mở "Đơn chờ duyệt", duyệt đơn vừa tạo ở UC3: đơn chuyển `APPROVED` và nhân viên nhận email.
2. `hr@hr.local` mở "Đơn cần hoàn tất" và hoàn tất đơn: số dư `used` tăng, `pending` giảm.
3. DLQ rỗng, và log notification service không có `Gửi email lỗi`.

**Kết quả kiểm tra staging (02/12/2026):**
- Tạo thành công đơn nghỉ phép `91f07b36-e629-41b9-98ac-71480c1ffe2a` (ngày `10/12/2026`, trạng thái `SUBMITTED`, [ảnh f1-leave-created.png](../../cloud/evidence/f1-leave-created.png)).
- **F7 (X-Ray) đạt:** Trace `1-2767fcd8-f7d67868f4f01648e3bf55c1` (103 segments) nối liên thông `hr-api` (`POST /api/v1/leave-requests`) → Outbox SQS `SendMessage` → `notification` (RDS `SELECT` + gọi SES `POST`).
- **F1 (SES) đạt (`03/12/2026`):** Đã cấp `LOGIN` cho `notification_svc` từ Secrets Manager; sửa `worker_ses_policy` sang `identity/*` kèm condition `ses:FromAddress = var.sender_email` (`infra/staging/ses_alarms.tf`) và `terraform apply` thành công. Identity `<email người gửi staging>` đã đạt `Success`; kiểm chứng gửi event `LeaveApproved` (`verify-f1-69701fe0`) qua SQS `hr-platform-staging-leave-notifications` → ECS `notification` → AWS SESv2 tới hộp thư đã xác minh thành công (`SentLast24Hours = 1.0`). Lưu ý SES còn ở chế độ Sandbox nên các email nhận thử nghiệm thật cũng cần xác minh trước.

## 6. Rollback và sự cố

- Nếu notification service lỗi, quyết định vẫn được lưu và email chờ trong queue. Khi rollback service về image cũ, message được xử lý lại;
  service chống gửi trùng theo id event và nhóm người nhận.
- Với message trong DLQ, người vận hành sửa nguyên nhân rồi đẩy lại vào queue chính (RabbitMQ shovel hoặc SQS redrive).

## 7. Còn thiếu

- Email trên staging: notification service đọc `MAIL_DRIVER=ses` và gửi bằng SES API v2 với task role (F1 trong [staging-readiness](../../cloud/staging-readiness.md), sửa 25/11). SES sandbox: người nhận thử cũng phải xác minh. `QUEUE_DRIVER`, `SQS_QUEUE_URL` đã có ([configuration.md mục 5](../../development/configuration.md#5-điểm-còn-thiếu-trên-staging)).
- Người duyệt thay (FR-4.3) cần bảng phân công mới: người làm thêm migration và ghi vào đây khi làm `feat/leave-delegation`.
