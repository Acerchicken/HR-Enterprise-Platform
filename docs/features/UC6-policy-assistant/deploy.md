# UC6 – Trợ lý chính sách: triển khai

> Cách chạy chung, staging và rollback chung được mô tả ở [README](../README.md#môi-trường). File này chỉ ghi phần riêng của UC6.
> Cách làm và lý do nằm ở [ADR-16](../../architecture/adr/ADR-16-policy-assistant.md). Lý do tách service riêng nằm ở [ADR-15](../../architecture/adr/ADR-15-service-extraction.md).

## 1. Thành phần

| Thành phần | Việc |
|---|---|
| API (`backend/`) | `POST /assistant/questions`: kiểm đầu vào, giới hạn tần suất, tính phạm vi người hỏi, gọi nội bộ assistant service |
| Module document (`backend/`) | Ghi event `document.*` vào outbox chung `leave.outbox` (UC5 spec 13.2) |
| Assistant service (`services/assistant/`) | Nhận event từ queue `assistant.document`, trích văn bản PDF, DOCX, chia đoạn, tính embedding, ghi index; trả lời câu hỏi qua adapter của nhà cung cấp ADMIN chọn; giữ cấu hình và khóa API đã mã hóa |
| Web | Khung "Hỏi trợ lý chính sách" trên trang `/documents`; trang "Cấu hình trợ lý" `/admin/assistant` (ADMIN) |
| Database | Schema `assistant` (bảng `document`, `chunk`, `llm_config`), extension `vector` và `unaccent`, DB user `assistant_svc` |
| Dịch vụ ngoài | API của nhà cung cấp LLM: Claude (Anthropic), Google Gemini, DeepSeek; object storage (đọc file) |

## 2. Biến môi trường

Đây là tên đề xuất, được chốt trong PR `feat/assistant-service`, `feat/policy-assistant`, `feat/assistant-config`, rồi thêm vào
[configuration.md](../../development/configuration.md). **API key của nhà cung cấp LLM không nằm trong biến môi trường:** ADMIN
dán khóa trên trang "Cấu hình trợ lý", và khóa được lưu mã hóa trong `assistant.llm_config` (FR-6.4, [ADR-16](../../architecture/adr/ADR-16-policy-assistant.md) mục 7).

| Biến | Nơi đọc | Local | Staging | Thiếu thì sao |
|---|---|---|---|---|
| `ASSISTANT_CONFIG_KEY` | Assistant service | Chuỗi 32 byte base64 trong `.env` cá nhân | Secrets Manager | Service không khởi động (không mã hóa, giải mã được khóa API) |
| `ASSISTANT_EMBEDDING_MODEL` | Assistant service | `embeddinggemma-300m` | `embeddinggemma-300m` | Dùng mặc định; `id` lạ thì service không khởi động |
| `ASSISTANT_LLM_TIMEOUT_MS` | Assistant service | `10000` | `10000` | Dùng mặc định |
| `ASSISTANT_URL`, `ASSISTANT_INTERNAL_TOKEN` | API | `http://localhost:3100`, chuỗi bất kỳ | URL nội bộ, Secrets Manager | API trả `fallback = true`, câu "Trợ lý tạm thời không dùng được" |
| `ASSISTANT_DB_URL` | Assistant service | User `hr` (docker-compose) | User `assistant_svc` | Service không chạy |
| `STORAGE_*` | Assistant service | Như UC5, quyền chỉ đọc | Như UC5, IAM chỉ đọc bucket | Không trích được văn bản; tài liệu mới không vào index |
| Nhóm `assistant` trong `RATE_LIMIT_OVERRIDES` | API | Mặc định 10/phút, 100/ngày | Như local; nâng tạm khi chạy bộ đánh giá | – |

## 3. Hạ tầng

| Môi trường | Tài nguyên | File |
|---|---|---|
| Local | PostgreSQL build từ `infra/postgres-pgvector` (postgres:16-alpine thêm pgvector, giữ volume cũ dùng được); container `assistant` (port 3100), tự khai báo queue `assistant.document`; S3Mock như UC5 | `docker-compose.yml`, `services/assistant/Dockerfile` |
| Staging | RDS bật extension `vector`; SQS `<project>-<env>-assistant-document` + DLQ (API gửi thẳng, chưa có SNS fan-out); Cloud Map `assistant.staging.hr.internal:3100`; task Fargate assistant khoảng 2 GB RAM (EmbeddingGemma q8; đo thật, vượt thì dùng q4); secret `ASSISTANT_CONFIG_KEY`; security group, NAT cho phép gọi HTTPS ra API của ba nhà cung cấp | `infra/staging/` `infra/staging/assistant.tf` (25/11, `terraform validate` qua, chưa apply; danh sách đủ ở [staging-readiness mục 4](../../cloud/staging-readiness.md#4-trợ-lý-chính-sách-trên-staging-f4-chi-tiết)); image build trong `deploy-staging.yml` |

## 4. Các bước

1. Migration tạo schema `assistant`, extension `vector`, `unaccent` (cần quyền `rds_superuser` trên RDS, chạy bằng user migration).
   - **Luôn chạy migration bằng cùng một user.** `AssistantEventOrder` đặt `ALTER DEFAULT PRIVILEGES` để bảng, sequence tạo sau
     trong schema `assistant` tự cấp quyền cho `assistant_svc`, nhưng lệnh này chỉ áp dụng cho đối tượng do **chính user chạy
     migration** tạo ra. Nếu đổi user chạy migration trên RDS, hãy chạy lại lệnh cho user mới:
     `ALTER DEFAULT PRIVILEGES FOR ROLE <user_migration_mới> IN SCHEMA assistant GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO assistant_svc;`
     và `... GRANT USAGE, SELECT ON SEQUENCES TO assistant_svc;`. Để kiểm nhanh, chạy `\ddp assistant` trong `psql`.
   - Với database đã chạy `AssistantSchema` trước bản sửa thứ tự event (máy local từ 23/11), chỉ cần chạy `npm run migration:run`. Hai cột
     mốc `meta_event_id`, `visibility_event_id` của các dòng cũ là 0 nên event kế tiếp vẫn được áp dụng; **không cần** chạy lại
     `npm run assistant:sync`.
2. Tạo API key ở nhà cung cấp định dùng, rồi nạp credit trả trước hoặc đặt giới hạn chi tiêu ở đó. ADMIN dán khóa trên
   `/admin/assistant`, bấm "Kiểm tra kết nối" rồi lưu.
3. Sau khi deploy assistant service, chạy lệnh đồng bộ lần đầu (UC5 13.2) để index tài liệu đã đăng trước đó. Ở local, chạy
   `npm run assistant:sync`; trên staging, chạy task ECS một lần `node dist/database/sync-document-events.js` ([staging-readiness mục 5](../../cloud/staging-readiness.md#5-lệnh-chạy-một-lần-trên-staging)).
   Trên staging còn phải mở đăng nhập cho role: `ALTER ROLE assistant_svc LOGIN PASSWORD '<secret>';` (migration tạo `NOLOGIN`).
4. Chạy bộ đánh giá của TV2 trên staging với từng nhà cung cấp định demo (ưu tiên DeepSeek, dữ liệu giả), ghi tỉ lệ đúng, độ trễ, chi phí mỗi câu vào báo cáo
   tuần 12.

## 4a. Bật, tắt khi demo (tiết kiệm chi phí)

Trên staging, nhóm chỉ cần trợ lý lúc duyệt tính năng, thử nghiệm (khoảng 1 giờ) và demo (khoảng 30 phút). Một task 0,5 vCPU, 2 GB tốn
khoảng 3–4 cent USD mỗi giờ (ước lượng, TV3 kiểm lại theo bảng giá Fargate của region staging), nên nhóm chỉ bật khi dùng.

| Việc | Cách làm | Ghi chú |
|---|---|---|
| Mặc định | Service assistant trên ECS để `desiredCount = 0` (khai báo trong `infra/staging/`) | Không tốn tiền compute khi tắt |
| Bật | `aws ecs update-service --cluster hr-platform-staging-cluster --service hr-platform-staging-assistant --desired-count 1` (tên service: output `assistant_service_name`; Terraform bỏ qua `desired_count` nên apply sau không tắt lại), chờ task `RUNNING` và health check đạt | Mất khoảng 1–2 phút vì nạp model embedding. Bật trước giờ demo ít nhất 5 phút |
| Kiểm nhanh | Hỏi một câu mẫu trên `/documents`; trang `/admin/assistant` bấm "Kiểm tra kết nối" | Lúc task chưa lên, API trả `fallback = true` (E5), không lỗi 5xx |
| Tắt | `aws ecs update-service ... --desired-count 0` ngay sau khi dùng | Index nằm trong RDS, bật lại dùng được ngay, không phải tính lại |
| Tài liệu đăng lúc tắt | Event chờ trong SQS `assistant.document`, task bật lên thì xử lý | Queue đặt thời gian giữ message 14 ngày (tối đa của SQS); DLQ như [ADR-15](../../architecture/adr/ADR-15-service-extraction.md) |
| NAT | Staging đã có NAT instance `t4g.nano` (`network.tf`) cho subnet private: task assistant gọi ra API nhà cung cấp qua đó, không tạo thêm NAT | Tắt staging theo `infra/README.md` mục 5.3 thì dừng cả NAT instance |

Nhóm không dùng auto scaling theo lịch vì lịch demo không cố định, và bật tay rẻ hơn, dễ kiểm hơn.

## 5. Kiểm tra sau deploy

1. Hỏi một câu có trong tài liệu được xem: trợ lý trả lời và trích dẫn đúng tài liệu, phiên bản.
2. Hỏi một câu chỉ có đáp án trong tài liệu ngoài phạm vi: trợ lý trả lời "không tìm thấy".
3. Tắt trợ lý trên `/admin/assistant` hoặc lưu một khóa sai: nhân viên hỏi và nhận danh sách tài liệu, không bị lỗi 5xx.
   Sau khi đổi sang nhà cung cấp khác, câu hỏi kế tiếp dùng nhà cung cấp mới; `GET` cấu hình chỉ trả 4 ký tự cuối của khóa.
4. Hỏi 11 câu trong một phút: câu thứ 11 nhận 429.
5. Grep log của API và assistant service: log không có nội dung câu hỏi và không có API key.

**Kết quả kiểm tra staging (02/12/2026):**
- Đã cấp `LOGIN` cho `assistant_svc` và bật ECS `hr-platform-staging-assistant` (`desiredCount = 1`): task chạy ổn định (`RUNNING`), nạp `embeddinggemma-300m` (`768` dims), nghe SQS và cổng `3100`.
- **Indexing & F7 X-Ray đạt:** Tài liệu `policy-demo.pdf` từ UC5 được lập chỉ mục qua SQS; trace `hr-assistant` `1-4eac3784-c8477b40b6c49860c5807576` (`0.48s`).
- **Mục 3 (API `fallback = true`) đạt:** `POST /api/v1/assistant/questions` trả HTTP 200 với `{"answer":"Trợ lý đang bận, đây là các tài liệu liên quan.","citations":[],"fallback":true,"masked":false,"documents":[{"documentId":"e6f127e1-7a48-4e02-a694-dfd4069248a2","title":"Quy định nghỉ phép năm 2026 (Staging L1)"}]}` (chưa cấu hình LLM API key trong `LLM_CONFIG`). Lỗi React trắng trang (`TypeError: n is not a function`) khi render kết quả đã được TV1 sửa trong [PR #175](https://github.com/Acerchicken/HR-Enterprise-Platform/pull/175) và deploy lên staging (`20cb89c`); mục 1–2 sẽ kiểm tiếp khi dán API key LLM trên `/admin/assistant`.

## 6. Rollback và sự cố

- Rollback assistant service không ảnh hưởng UC5: module document vẫn ghi outbox, event chờ trong queue và được xử lý khi service
  chạy lại.
- Nếu index hỏng, xóa dữ liệu schema `assistant` rồi chạy lại lệnh đồng bộ lần đầu.
- `assistant_svc` báo `permission denied` trên một bảng mới của schema `assistant`: nguyên nhân là bảng đó do user khác user migration thường
  dùng tạo ra (xem bước 1). Hãy cấp tay `GRANT SELECT, INSERT, UPDATE, DELETE ON assistant.<bảng> TO assistant_svc` rồi đặt lại
  `ALTER DEFAULT PRIVILEGES` cho user đó.
- Nếu chi phí bất thường hoặc lộ khóa, ADMIN tắt trợ lý trên `/admin/assistant` và thu hồi khóa ở trang của nhà cung cấp; trợ lý tự
  lùi về danh sách tài liệu (A2 trong spec).
- Nếu mất `ASSISTANT_CONFIG_KEY` thì không giải mã được khóa đã lưu; khi đó tạo khóa mới và ADMIN dán lại API key.
- Để đổi model embedding, chạy `reindex-embeddings --model <id>` (trợ lý vẫn chạy bằng model cũ), đổi `ASSISTANT_EMBEDDING_MODEL`,
  deploy, kiểm câu hỏi mẫu, rồi xóa vector model cũ. Để rollback, đặt lại biến cũ trước khi xóa.
- Nếu phần vector gây lỗi hoặc chậm, tắt nhánh vector bằng cấu hình, chỉ dùng full-text (phương án cắt của [ADR-16](../../architecture/adr/ADR-16-policy-assistant.md)).

## 7. Còn thiếu

Phần index đã có từ `feat/assistant-service` (event, service, schema, Docker, CI; đã cập nhật database-schema.md,
configuration.md mục 2a, event-contract.md). Phần còn lại đã được cập nhật trong `feat/policy-assistant`, `feat/assistant-config`:

- [database-schema.md](../../architecture/database-schema.md): bảng `llm_config`.
- [configuration.md](../../development/configuration.md): `ASSISTANT_CONFIG_KEY`, `ASSISTANT_URL`, `ASSISTANT_INTERNAL_TOKEN`, `ASSISTANT_LLM_TIMEOUT_MS`.
- [openapi.yaml](../../openapi.yaml): API ở spec 9.2.
- [error-codes.md](../../development/error-codes.md): 503 khi nhà cung cấp AI không phản hồi (spec E9).
- ~~event-contract.md mục 7~~: đã chuyển vào mục 4, 6 trong `feat/assistant-service`.
