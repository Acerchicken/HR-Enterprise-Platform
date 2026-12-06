# Báo cáo kiểm thử tải môi trường Staging (M5)

> **Mốc:** M5 | **Người thực hiện:** TV4 (Duy Vũ Khánh) | **Ngày chạy:** 06/12/2026 | **Nhánh:** `docs/load-test-staging`  
> **Mục tiêu đích:** `https://d2lu1u91xvflv5.cloudfront.net/api/v1` | **Kịch bản:** `tests/load/hrhelper-load.js`

## 1. Bảng tổng hợp 3 lượt kiểm thử tải

| Kịch bản (`LOAD_PROFILE`) | Cấu hình tải | Tổng requests / Throughput | `avg` / `med` / `p(95)` / `max` | `http_req_failed` | `dropped_iterations` | Đánh giá ngưỡng (`p(95) < 1000ms`, `fail < 1%`) |
|---|---|---:|---:|---:|---:|---|
| **A. NFR (`nfr_steady`)** | `50 req/s` × `15m` | `45.039` (`50,02/s`) | `382,87ms` / `356,84ms` / **`471,91ms`** / `5,23s` | **`71,79%`** (`32.334`) | `82` | Độ trễ **Đạt**; tỷ lệ lỗi **Chưa đạt** |
| **B. Failover (`failover_run`)** | `50 req/s` × `5m` | `14.964` (`49,80/s`) | `378,32ms` / `355,59ms` / **`462,87ms`** / `2,41s` | **`71,11%`** (`10.641`) | `37` | Độ trễ **Đạt**; tỷ lệ lỗi **Chưa đạt** |
| **C. Stress (`stress_ramp`)** | `10 → 50 → 100 → 250 req/s` (mỗi bậc `2m`) | `30.932` (`64,39/s` avg; đạt `~250/s` cuối phiên) | `823,70ms` / `369,47ms` / **`3,11s`** / `5,42s` | **`72,91%`** (`22.554`) | `3.868` | Độ trễ **Không đạt** ở tải cao; tỷ lệ lỗi **Chưa đạt** |

## 2. Nhận định kỹ thuật từ kết quả đo

1. **Độ trễ ở mức tải chuẩn 50 req/s ổn định:** Cả lượt NFR (`15m`) và Failover (`5m`) đều giữ `p(95)` quanh mức `462,87ms – 471,91ms` (dưới ngưỡng `1000ms`), với `0` iteration bị ngắt giữa chừng (`0 interrupted iterations`).
2. **Tỷ lệ lỗi ~71% – 73% xuyên suốt cả 3 lượt:** Mức lỗi duy trì đồng đều ở `71,79%` (Lượt A), `71,11%` (Lượt B) và `72,91%` (Lượt C), phản ánh tác động của cơ chế giới hạn tần suất/quota hoặc xác thực token trên Staging khi bắn lưu lượng liên tục từ một nguồn.
3. **Điểm nghẽn khi leo thang lên 100–250 req/s:** Ở Lượt C, `p(90)` tăng lên `2,85s`, `p(95)` lên `3,11s`, `max` đạt `5,42s` và phát sinh `3.868` `dropped_iterations` (`8,05/s`), cho thấy hệ thống Staging bắt đầu xếp hàng/trễ đáng kể khi vượt vùng tải nhẹ-trung bình.
4. **Hạng mục bổ sung từ phía vận hành Staging (TV3):** Ghi chú thao tác dừng task API trong Lượt B và ảnh chụp/chỉ số CloudWatch (CPU/Memory/Latency/HTTP 5xx/429 của ECS/ALB/RDS) trong Lượt B & Lượt C sẽ được đính kèm đối chiếu khi hoàn thiện hồ sơ.