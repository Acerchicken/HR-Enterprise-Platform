# UCn – Tên tính năng: triển khai

> Cách chạy chung, staging và rollback chung được mô tả ở [luồng deploy](../cloud/deploy-flow.md). File này chỉ ghi phần riêng của tính năng.

## 1. Thành phần

| Thành phần | Phần của tính năng |
|---|---|
| API (`backend/src/modules/...`) | |
| Worker | |
| Web (`frontend/src/...`, route) | |
| Database (schema, migration) | |
| Dịch vụ ngoài | |

## 2. Biến môi trường

| Biến | Local | Staging | Thiếu thì sao |
|---|---|---|---|

## 3. Hạ tầng

| Môi trường | Tài nguyên | File |
|---|---|---|

## 4. Các bước

Ghi các bước riêng cho local và staging, ngoài quy trình chung (bucket, dữ liệu mẫu, cấu hình IdP…).

## 5. Kiểm tra sau deploy (smoke test)

1. Ghi request hoặc thao tác trên giao diện, kèm kết quả mong đợi.

## 6. Rollback và sự cố

Ghi rõ migration có revert được không, dữ liệu nào không lùi được, và khi tính năng lỗi thì phần khác có chạy tiếp được không.

## 7. Còn thiếu
