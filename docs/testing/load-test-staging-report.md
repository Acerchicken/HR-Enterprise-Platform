# Báo cáo kiểm thử tải môi trường Staging (M5)

> **Mốc:** M5 | **Người thực hiện:** TV4 (Duy Vũ Khánh) phối hợp TV3 (Bảo) | **Ngày chạy:** 07/12/2026 (đối chiếu lần 1: 06/12/2026) | **Nhánh:** `docs/load-test-staging`  
> **Mục tiêu đích:** `https://d2lu1u91xvflv5.cloudfront.net/api/v1` | **Kịch bản:** `tests/load/hrhelper-load.js`  
> **Cấu hình Staging lúc đo:** Commit `875cc875`, 2 ECS API tasks (`512 CPU / 1024 MiB`), RDS `db.t4g.micro`, bật `RATE_LIMIT_OVERRIDES` và `OTEL_TRACES_SAMPLER_ARG=0.1`.

---

## 1. Kết quả chạy lại chính thức (07/12/2026, GMT+7)

### 1.1. Tổng hợp các lượt đo `k6` & server-side (ALB / X-Ray)

| Lượt đo (`LOAD_PROFILE`) | Cấu hình tải & thời gian | Tổng requests / Throughput | Độ trễ Server-side (ALB / X-Ray) | Độ trễ Client E2E (`k6` VN → CloudFront → SG, gồm ~360 ms RTT) | Tỷ lệ lỗi & ghi nhận HTTP | Đánh giá theo ngưỡng SRS |
|---|---|---|---|---|---|---|
| **Smoke (`smoke`)** | `10 req/s × 30s` (`22:25:34–22:26:08`) | `331` req (`200`: `302`, `201`: `26`) | — | Checks `328/328` đạt | `0,00%` (`0` lỗi) | **Đạt** kiểm tra thông tuyến |
| **Lượt A1 (`nfr` — lần 1 ngày 07/12)** | `50 req/s × 15m` (`22:26:48–22:43:23`, chỉ sửa ngày 2027) | `51.916` req (`200`: `43.702`, `201`: `4.363`) | 15m đầu: ALB `p50 = 19,6 ms`, `p95 = 145,7 ms`, ALB `5xx = 0` (`api_cpu` đỉnh `80,8%`, `rds_cpu` đỉnh `22,4%`) | — | `3.811` lỗi `401` từ giây 902 (do `refresh_token` bị ghi đè `null` sau 900s), `32` `409`, `5` `502` (`99,92%` thành công trong 900s đầu) | **Không đạt** toàn phiên do bug làm mới token ở client |
| **Lượt A2 (`nfr` — chuẩn nghiệm thu)** | `50 req/s × 15m` (`23:14:54–23:31:30`, vá giữ `refresh_token`) | `50.814` req `k6` (`50.511` ALB req; `200`: `45.806`, `201`: `2.961`) | **ALB steady (`Period=900s`):** `p50 = 18,5 ms`, **`p95 = 75,9 ms`**, `p99 = 274,6 ms`, `5xx = 0` (`100%` ALB availability)<br>**X-Ray `GET` (`n=4.273`):** `p50 = 16,0 ms`, **`p95 = 48,0 ms`**, `p99 = 216,0 ms`<br>**X-Ray `POST` (`n=816` / `633` 2xx):** `p50 = 45,0 ms`, **`p95 = 164,0 ms`**, `p99 = 477,0 ms` | **Read (`NFR-1.1`):** `p95 = 435,41 ms` (`p99 = 591,77 ms`)<br>**Write (`NFR-1.2`):** `p95 = 554,21 ms` (`p99 = 841,93 ms`)<br>**Search (`NFR-1.3`):** `p95 = 445,66 ms`<br>**Audit (`NFR-2.4`):** `p95 = 458,37 ms` | `0` lỗi `401`, `0` ALB `5xx`, `2` CloudFront `502` (`99,996%` E2E), `8` `409`, `1.734` `400` (do quỹ phép 2027 của `hr@hr.local` còn giữ pending từ Turn A1/B; read `99,994%`, search/audit/cancel `100%`) | **Đạt NFR-1.1** (`GET p95 = 48 ms < 300 ms`)<br>**Đạt NFR-1.2** (`POST p95 = 164 ms < 500 ms`)<br>**Đạt NFR-1.3 & NFR-2.4** (`p95 < 1.000 ms`) |
| **Lượt B (`failover` — kill 1/2 task API)** | `50 req/s × 5m` (`22:44:23–22:50:57`, dừng 1 task lúc `22:45:55`) | `18.171` req (`200`: `15.416`, `201`: `1.085`, `dropped = 467`) | ECS tạo task mới sau `2s` (`22:45:57`), vào ALB `22:46:35`, steady `22:46:44` (**`49,0s < 5 phút`**). Trong ~38s chạy 1 task `0,5 vCPU`, `api_cpu` đạt `93,75%` | — | **`7,46%` lỗi `503/504`** (`1.341` `503` + `15` `504` tại `22:46:30–22:47:59`), ổn định `0` `5xx` từ `22:48:00`; thêm `266` `409`, `45` `400` | **Đạt NFR-3.2** về thời gian thay task (`49,0s < 5m`); **Không đạt** ngưỡng lỗi `< 1%` khi chịu tải 50 rps trên 1 task `0,5 vCPU` |
| **Lượt C (`stage_c` — step-up 5×)** | `10 → 50 → 100 → 250 req/s`, `2m`/bậc (`22:58:16–23:06:41`) | `26.647` req (`200`: `23.664`, `201`: `1.454`, `dropped = 11.485`) | **10 rps:** ALB `p50 = 18,9 ms`, `p95 = 65,3 ms`<br>**250 rps:** trần `~82 req/s`, `api_cpu = 98,3%`, `rds_cpu = 31,4%`, `rds_conn max = 21`, ALB `p95 = 12,07s` | **10 rps:** read `p95 = 429,4 ms`<br>**50 rps:** read `p95 = 430,4 ms`, write `p95 = 530,1 ms`<br>**100 rps:** read `p95 = 784,8 ms`, write `p95 = 1.498,0 ms`<br>**250 rps:** overall `p95 = 11,77s` | **10 rps:** `0,0%` lỗi<br>**50 rps:** `0,18%` (`0` `5xx`)<br>**100 rps:** `1,16%` (`0` `5xx`)<br>**250 rps:** **`12,42%` lỗi** (`668` `503`) | **Không đạt** ở bậc `100–250 req/s` (hệ thống bão hòa CPU API ở `~82 req/s`) |

### 1.2. Trạng thái các chỉ số liên quan (SLI 4 & SLI 5)

* **Hàng đợi Email / SQS (SLI 4):** **Chưa đạt / chưa đo được** trên tải do SES Sandbox từ chối địa chỉ `@hr.local`, khiến `ApproximateAgeOfOldestMessage` tăng tối đa `4.006s` (riêng `OutboxPending ≤ 6`, age tối đa `1s`).
* **Toàn vẹn dữ liệu đơn nghỉ (SLI 5):** **Chưa có số đối chiếu** vì dữ liệu tải đã được dọn trước khi xuất truy vấn SQL độc lập (`SELECT count(*) FROM leave.leave_request`). Ở lần đo sau cần ghi nhận tổng số đơn nhận `HTTP 201` và đối chiếu trực tiếp với `SELECT count(*)` trước khi dọn.

---

## 2. Nhận định kỹ thuật & đối chiếu lần chạy 1 (06/12/2026)

1. **Nguyên nhân lỗi `71%–73%` ở lần chạy 1 (06/12/2026):** Lần đo đầu thực hiện khi Staging chưa mở `RATE_LIMIT_OVERRIDES` (chặn mặc định 100 req/phút gây `HTTP 429`) và kịch bản `hrhelper-load.js` còn 2 lỗi phía client: (a) `requestToken()` ghi đè `refreshToken` thành `null` khi Cognito không trả `refresh_token` mới, gây `401` sau 900s; và (b) `VALID_WORKDAYS` bắt đầu từ `2026-01-05` (quá khứ) khiến `POST /leave-requests/:id/cancel` bị từ chối `409 Conflict`. Cả 2 lỗi đã được khắc phục trên `tests/load/hrhelper-load.js`.
2. **Năng lực chịu tải chuẩn 50 req/s (Turn A2):** Khi tách riêng độ trễ phía server bằng X-Ray và ALB steady (`Period = 900s`), API đọc đạt `p95 = 48,0 ms` (`< 300 ms`, đạt `NFR-1.1`) và API ghi đạt `p95 = 164,0 ms` (`< 500 ms`, đạt `NFR-1.2`). Độ trễ đo từ máy `k6` tại Việt Nam (`435,41 ms` đọc / `554,21 ms` ghi) bao gồm khoảng `~360 ms` RTT mạng đi Singapore.
3. **Điểm nghẽn khi failover 1/2 task và stress 250 req/s:** Với 2 task × `0,5 vCPU`, hệ thống đạt ngưỡng bão hòa CPU API ở khoảng `~82 req/s` (`98,3%` CPU trong khi RDS CPU chỉ `31,4%`), và khi dừng 1 task ở tải `50 req/s` (Turn B) thì 1 task còn lại chịu `93,75%` CPU gây `7,46%` lỗi `503/504` trong ~90 giây chuyển tiếp. Để giữ lỗi `< 1%` khi failover ở `50 req/s`, cấu hình tối thiểu cần `api_min_tasks ≥ 3` hoặc nâng tài nguyên lên `1 vCPU`/task.
4. **Bằng chứng CloudWatch & đồng bộ số liệu M7:** Toàn bộ biểu đồ CloudWatch và đối chiếu chi phí thực tế đã được xuất và lưu tại [docs/cloud/slo-dashboard-cost.md](../cloud/slo-dashboard-cost.md) cùng các ảnh chụp màn hình:
   * [docs/cloud/evidence/slo-1-availability.png](../cloud/evidence/slo-1-availability.png)
   * [docs/cloud/evidence/slo-2-latency.png](../cloud/evidence/slo-2-latency.png)
   * [docs/cloud/evidence/slo-3-4-sqs-dlq.png](../cloud/evidence/slo-3-4-sqs-dlq.png)
   * [docs/cloud/evidence/slo-5-rds-ecs.png](../cloud/evidence/slo-5-rds-ecs.png)
   * [docs/cloud/evidence/slo-6-outbox-sqs-age.png](../cloud/evidence/slo-6-outbox-sqs-age.png)
