# Kiểm thử hiệu năng và chịu tải (k6)

> Đối chiếu yêu cầu phi chức năng: [SRS mục 6](../../docs/requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr) (`NFR-1.1` → `NFR-1.3`, `NFR-2.1`, `NFR-2.4`).

## 1. Chuẩn bị môi trường

### Local (Docker Compose + Keycloak)
1. Khởi động API ở chế độ nới giới hạn tần suất (`NFR-5.21`) để tránh mã lỗi `429` khi bắn `50 req/s`:
   ```powershell
   docker compose -f docker-compose.yml -f tests/load/docker-compose.loadtest.yml up -d api
   docker exec -it hr-platform-db-1 psql -U hr -d hr -c "DELETE FROM iam.rate_limit_counter;"
   ```
2. Đảm bảo dữ liệu mẫu đã được seed (`employee`, `manager`, `hr` trên Keycloak realm `hr`).

### Staging (AWS CloudFront + ALB + ECS + Cognito)
Do Cognito staging bật MFA bắt buộc và tắt `ALLOW_USER_PASSWORD_AUTH`, truyền sẵn `ACCESS_TOKEN_*` / `REFRESH_TOKEN_*` lấy sau khi đăng nhập trình duyệt:
```powershell
$env:BASE_URL = "[https://d2lu1u91xvflv5.cloudfront.net/api/v1](https://d2lu1u91xvflv5.cloudfront.net/api/v1)"
$env:OIDC_TOKEN_URL = "<COGNITO_DOMAIN>/oauth2/token"
$env:OIDC_CLIENT_ID = "<COGNITO_APP_CLIENT_ID>"
$env:ACCESS_TOKEN_EMPLOYEE = "<access_token>"
$env:REFRESH_TOKEN_EMPLOYEE = "<refresh_token>"
$env:ACCESS_TOKEN_MANAGER = "<access_token>"
$env:REFRESH_TOKEN_MANAGER = "<refresh_token>"
$env:ACCESS_TOKEN_HR = "<access_token>"
$env:REFRESH_TOKEN_HR = "<refresh_token>"
```

## 2. Cách chạy

- **Kiểm tra nhanh (30 giây, 10 req/s):** `k6 run -e LOAD_PROFILE=smoke tests/load/hrhelper-load.js`
- **Chạy chuẩn nghiệm thu NFR-2.1 (15 phút, 50 req/s, tối đa 500 VU):** `k6 run -e LOAD_PROFILE=nfr tests/load/hrhelper-load.js`
- **Chạy tăng tải 5× (10 → 50 → 100 → 250 req/s, mỗi bậc 2 phút):** `k6 run -e LOAD_PROFILE=stage_c tests/load/hrhelper-load.js`
- **Khôi phục giới hạn tần suất mặc định ở local sau khi đo xong:** `docker compose up -d api`

## 3. Kết quả đo nghiệm thu (Local)

- **Ngày chạy:** 06/12/2026
- **Môi trường:** Docker local (Windows, 1 node: NestJS API, PostgreSQL 16 + pgvector, Keycloak, RabbitMQ)
- **Commit:** `65a448f`
- **Kịch bản:** `LOAD_PROFILE=nfr` (1 phút tăng tải lên `50 req/s`, duy trì `50 req/s` trong `15 phút`, `30 giây` hạ tải; tổng `52.502` HTTP requests, `47.291` iterations, `max VUs = 150`).

| Tiêu chí | Chỉ số mục tiêu | Kết quả đo thực tế | Trạng thái |
|---|---|---|---|
| **NFR-1.1** (API đọc) | `p95 < 300 ms`, `p99 < 1.000 ms` | `p95 = 12,18 ms`, `p99 = 26,75 ms` (`avg = 24,12 ms`, `med = 6,42 ms`) | Đạt |
| **NFR-1.2** (API ghi: tạo & hủy đơn nghỉ) | `p95 < 500 ms`, `p99 < 1.500 ms` | `p95 = 29,50 ms`, `p99 = 77,36 ms` (`avg = 25,07 ms`, `med = 13,53 ms`) | Đạt |
| **NFR-1.3** (Tìm kiếm đồng nghiệp) | `p95 < 1.000 ms` | `p95 = 14,88 ms` (`avg = 26,15 ms`, `med = 8,11 ms`) | Đạt |
| **NFR-2.1** (Chịu tải `50 req/s × 15 phút`) | Tỉ lệ lỗi `< 0,1%` | `0,02%` (`12 / 52.502` req lỗi; `99,97%` check nghiệp vụ đạt) | Đạt |
| **NFR-2.4** (Tra cứu audit log) | `p95 < 1.000 ms` | `p95 = 13,94 ms` (`avg = 26,34 ms`, `med = 7,76 ms`) | Đạt |

### Ghi chú kỹ thuật
- Đã chuyển làm mới token sang `grant_type=refresh_token` kèm rải thời điểm làm mới theo từng VU (`jitter` 0–180 giây trước hạn token) nên không còn hiện tượng gọi đồng loạt tới Keycloak ở phút thứ 8 (`0` lỗi OIDC).
- `12` request lỗi (`0,02%`) phát sinh tại `POST /leave-requests` do trùng ngày nghỉ hợp lệ giữa các VU khi cường độ đạt `50 req/s`.
