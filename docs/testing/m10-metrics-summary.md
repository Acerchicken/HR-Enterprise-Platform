# Bảng số đo tổng hợp phục vụ M10 (Câu 3, 6, 7)

> **Người tổng hợp:** TV4 (Duy Vũ Khánh) gửi TV1 | **Ngày cập nhật:** 06/12/2026 | **Môi trường:** Staging (`https://d2lu1u91xvflv5.cloudfront.net/api/v1`)

| Hạng mục / Câu hỏi liên quan | Kịch bản / Điều kiện đo | Chỉ số / Kết quả ghi nhận | Ghi chú đối chiếu |
|---|---|---|---|
| **Câu 3 – Năng lực chịu tải & độ trễ (M5 – Staging)** | `nfr_steady` (`50 req/s × 15m`) | `45.039` req (`50,02/s`), `avg = 382,87ms`, `med = 356,84ms`, `p(95) = 471,91ms`, `max = 5,23s`, lỗi `71,79%` (`32.334`), `dropped = 82` | `p(95) < 1000ms` đạt ở `50 req/s`; tỷ lệ lỗi cao cần đối chiếu rate limit/auth |
| **Câu 3 – Ngưỡng chịu tải cao / Stress (M5 – Staging)** | `stress_ramp` (`10 → 50 → 100 → 250 req/s`, `2m`/bậc) | `30.932` req (`64,39/s` avg; đạt `~250/s` cuối phiên), `avg = 823,70ms`, `med = 369,47ms`, `p(90) = 2,85s`, `p(95) = 3,11s`, `max = 5,42s`, lỗi `72,91%` (`22.554`), `dropped = 3.868` | Trễ tăng rõ ở bậc `100–250 req/s` (`p(95) = 3,11s`); chờ bổ sung ảnh CloudWatch từ TV3 |
| **Câu 6 – Tính sẵn sàng & Failover (M5 + M4)** | `failover_run` (`50 req/s × 5m`) + 6 ca diễn tập sự cố | `14.964` req (`49,80/s`), `avg = 378,32ms`, `med = 355,59ms`, `p(95) = 462,87ms`, `max = 2,41s`, `0` interrupted iterations, lỗi `71,11%` (`10.641`), `dropped = 37` | Đã lập biên bản khung 6 ca (`docs/testing/failure-drill-report.md`); mốc giờ & log/ảnh thực tế chờ TV3 cập nhật |
| **Câu 7 – Đánh giá tổng hợp & xác thực cuối (M8)** | Biên bản tổng hợp nghiệm thu cuối (`docs/testing/final-test-report.md`) | Tổng hợp số liệu từ kiểm thử chức năng, kiểm thử tải Staging (`M5`) và diễn tập sự cố (`M4`) | Sẽ tiếp tục cập nhật nếu có thêm đầu ra từ TV3 và các PR được merge vào `dev` |