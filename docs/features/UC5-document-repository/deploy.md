# UC5 – Kho tài liệu chính sách: triển khai

> Cách chạy chung, staging và rollback chung được mô tả ở [README](../README.md#môi-trường). File này chỉ ghi phần riêng của UC5.
> Quyết định thiết kế nằm ở [ADR-13](../../architecture/adr/ADR-13-document-storage.md).

## 1. Thành phần

| Thành phần | Phần của UC5 |
|---|---|
| API | `backend/src/modules/document` (metadata, phạm vi, phiên bản, presigned URL tải lên, stream tải xuống; `object-storage.ts`) |
| Web | Đang làm (nhánh `feat/document-ui`) |
| Database | Schema `document` (`document`, `document_scope`, `document_version`); migration `1731300000000-Documents` |
| Dịch vụ ngoài | Object storage: S3Mock (local), S3 (staging) |
| Queue (sau [ADR-15](../../architecture/adr/ADR-15-service-extraction.md)) | Event `document.*` qua outbox chung cho assistant service của UC6 (spec 13.2, [ADR-16](../../architecture/adr/ADR-16-policy-assistant.md), `feat/assistant-service`); lần đầu chạy `npm run assistant:sync` |

## 2. Biến môi trường

| Biến | Local (S3Mock) | Staging (S3) | Thiếu thì sao |
|---|---|---|---|
| `STORAGE_BUCKET` | `hr-documents` | Bucket do Terraform tạo (`api.tf` / `s3_cloudfront.tf`) | Tạo, thêm phiên bản, xác nhận, tải xuống trả 503; danh sách, chi tiết, quản lý metadata vẫn 200; chức năng khác vẫn chạy |
| `STORAGE_ENDPOINT` | `http://s3mock:9090` (hoặc `http://localhost:9090` khi chạy ngoài Docker) | Để trống | – |
| `STORAGE_PUBLIC_ENDPOINT` | `http://localhost:9090` (trình duyệt PUT file vào đây) | Để trống | Trình duyệt không PUT được |
| `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY` | `test` / `test` (với S3Mock local) | Để trống, dùng ECS task role của API (`api_task_role`) | – |
| `STORAGE_REGION` | Mặc định | `AWS_REGION` | – |

## 3. Hạ tầng

| Môi trường | Tài nguyên | File |
|---|---|---|
| Local | S3Mock trong docker-compose (cổng 9090, tự tạo sẵn bucket `hr-documents` và `hr-profile-files-local`) | `docker-compose.yml` (PR #68) |
| Staging | Bucket S3 tài liệu (`hr-platform-staging-docs-*`): chặn public (NFR-5.19), SSE-KMS + Bucket Key (L1, đã `apply` 2/12), CORS chỉ `PUT` cho domain CloudFront; IAM cho ECS API (`api_task_role`): `GetObject`, `PutObject`, `DeleteObject`, `ListBucket`, `kms:GenerateDataKey`; ECS worker & assistant: `GetObject`, `kms:Decrypt` | `infra/staging/s3_cloudfront.tf`, `api.tf`, `assistant.tf` |

Các điểm từng lệch giữa Terraform và yêu cầu (đã hoàn tất xử lý & `apply` 2/12):

- Về mã hóa, từ 2/12 bucket dùng SSE-KMS (`aws:kms` với `aws_kms_key.main`, `bucket_key_enabled = true`, L1, NFR-5.16); đã `apply` và xác minh `head-object` trả `ServerSideEncryption: aws:kms`. Quyền `kms:GenerateDataKey`, `kms:Decrypt` cho role task API, worker, assistant đã có.
- CORS chỉ cho phép `PUT` từ domain CloudFront ([ADR-13](../../architecture/adr/ADR-13-document-storage.md); tải xuống đi qua API) — đã `apply` 2/12.
- `force_destroy = true` xóa cả file khi `terraform destroy`; điều này chấp nhận được cho staging, và nhóm ghi rõ để không mang lên môi trường thật.
- Bucket file hồ sơ (`PROFILE_STORAGE_BUCKET`, UC1; F3) và queue `assistant.document` / `SQS_ASSISTANT_QUEUE_URL` (F4) đã bổ sung và `apply` đủ trên staging.

## 4. Các bước

- **Local:** docker-compose đã có `s3mock` (cổng 9090) tự khởi tạo bucket `hr-documents` và `hr-profile-files-local`. API tự kết nối qua mạng nội bộ Docker (`http://s3mock:9090`) và cấp presigned URL với `http://localhost:9090` cho trình duyệt.
- **Staging:**
  1. Đã hoàn tất sửa L1, `terraform apply` (2/12) và xác minh `head-object` trả về `ServerSideEncryption: aws:kms`.
  2. Kiểm tra `STORAGE_BUCKET`, `STORAGE_REGION` đã có trong biến môi trường ECS task API sau khi apply.
  3. Kiểm tra CORS của bucket chỉ cho phép `PUT` từ origin CloudFront của web.

## 5. Kiểm tra sau deploy

1. Gọi `GET /documents` bằng tài khoản nhân viên: API trả 200 (không phải 503).
2. HR tạo tài liệu PDF nhỏ, PUT file theo URL nhận được rồi xác nhận: phiên bản chuyển `READY`.
3. Nhân viên trong phạm vi tải được đúng nội dung; nhân viên ngoài phạm vi nhận 404.
4. Mở thẳng URL object trên S3 không kèm chữ ký: S3 từ chối (bucket không public).

**Kết quả kiểm tra staging (02/12/2026):**
- Đạt mục 1–3 & L1: tài khoản `hr@hr.local` tải lên tài liệu `"Quy định nghỉ phép năm 2026 (Staging L1)"` (`policy-demo.pdf`, `v1`, `Đang hiện`, [ảnh uc5-documents-l1.png](../../cloud/evidence/uc5-documents-l1.png)) và tải xuống HTTP 200 (`887 B`).
- `head_object` trên S3 `hr-platform-staging-docs-cvvomt` key `documents/e6f127e1-7a48-4e02-a694-dfd4069248a2/7bdd36d9-aca0-42ea-8801-8fb74c5e829d.pdf` xác nhận `ServerSideEncryption: aws:kms`, `BucketKeyEnabled: True`.

## 6. Rollback và sự cố

- Khi storage lỗi, chỉ API tài liệu bị lỗi, các chức năng khác vẫn chạy tiếp (NFR-3.4).
- Revert migration `Documents` xóa metadata tài liệu nhưng file vẫn còn trong bucket, nên chỉ revert khi chưa có dữ liệu thật.
- Việc rollback image không xóa file trong bucket.

## 7. Còn thiếu

- Bucket tài liệu đã `apply` SSE-KMS và CORS chỉ `PUT` (2/12, L1); tiếp tục xác minh luồng upload/download thực tế qua API/Web trên staging trong M3.
- Hệ thống không dọn phiên bản `PENDING` bỏ dở (đánh đổi [ADR-13](../../architecture/adr/ADR-13-document-storage.md)); nhóm có thể đặt lifecycle rule xóa object chưa xác nhận sau 1 ngày.
