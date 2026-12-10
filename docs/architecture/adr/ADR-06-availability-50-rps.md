# ADR-06 – Availability 99.5% và thiết kế cho 50 RPS (không dùng Kubernetes)

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 12/10/2026 |
| Thời điểm | Tuần 5 (5/10 – 12/10/2026) |
| Người viết | Nhóm |
| Góc nhìn | Hệ thống |
| ADR liên quan | [ADR-00](ADR-00-managed-services.md), [ADR-01](ADR-01-modular-monolith.md) |
| Nguồn gốc | Mục quyết định trong [tuần 5](../../progress/tuan-05/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

Hệ thống nhân sự nội bộ, không phải thanh toán: ngừng vài giờ thì nhân viên gửi đơn muộn hơn, không mất tiền. Peak ước tính
≈ 10 RPS. Cần đặt mục tiêu availability và tải thiết kế, vì hai con số này quyết định số instance, kiểu hạ tầng và chi phí.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Ngân sách < 100 USD/tháng.
- Nhóm 4 người, không có người vận hành chuyên trách ([ADR-00](ADR-00-managed-services.md)).
- Database managed có backup, PITR, RTO ≤ 4 giờ.

**Yếu tố quyết định:**

1. Phù hợp nhu cầu thật.
2. Chi phí.
3. Độ phức tạp vận hành.
4. Chịu được một instance lỗi và deploy không downtime.

## 3. Các phương án

### A. 99.9%, multi-AZ, Kubernetes

Cụm Kubernetes trên nhiều AZ, database multi-AZ.

- **Ưu điểm:**
  - Availability cao nhất; chịu được mất cả một AZ.
  - Tự scale, tự thay pod lỗi, rolling update có sẵn.
  - Thể hiện kỹ thuật vận hành hiện đại.
- **Nhược điểm:**
  - Phí control plane, node nhiều AZ và database multi-AZ vượt ngân sách.
  - Kubernetes đòi kiến thức vận hành nhóm không có; nhiều thời gian dựng cụm thay vì làm nghiệp vụ.
  - Năng lực thừa xa so với 10 RPS.

### B. 99.5%, 2 instance sau load balancer

2 instance của app (container service), database single-AZ có backup.

- **Ưu điểm:**
  - Một instance lỗi hoặc đang deploy thì instance còn lại phục vụ; deploy cuốn chiếu không downtime.
  - Container service managed: không vận hành cụm.
  - Chi phí vừa ngân sách.
- **Nhược điểm:**
  - Database single-AZ là điểm lỗi đơn; sự cố database thì ngừng tới khi khôi phục.
  - Hai instance chạy song song nên cache trong bộ nhớ có thể lệch giữa hai bên ([ADR-07](ADR-07-no-redis.md)).
  - Mục tiêu 99.5% cho phép khoảng 3.6 giờ ngừng mỗi tháng.

### C. 99%, 1 instance

1 VM chạy toàn bộ.

- **Ưu điểm:**
  - Rẻ và đơn giản nhất.
  - Không có vấn đề nhất quán giữa instance.
- **Nhược điểm:**
  - Mỗi lần deploy hay máy lỗi là ngừng dịch vụ.
  - Không chứng minh được khả năng chịu lỗi khi bảo vệ.
  - Gộp mọi thứ vào một VM, trái [ADR-00](ADR-00-managed-services.md).

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Phù hợp nhu cầu thật (nội bộ, peak 10 RPS) | 2 | 5 | 3 | A thừa năng lực; C không chịu lỗi |
| Chi phí | 1 | 4 | 5 | A có control plane và multi-AZ |
| Độ phức tạp vận hành cho nhóm 4 người | 1 | 4 | 5 | A cần vận hành Kubernetes; B dùng container service managed |
| Chịu được 1 instance lỗi / deploy không downtime | 5 | 4 | 1 | B chịu được instance lỗi nhưng không chịu được database lỗi |

## 5. Quyết định

**Phương án được chọn:** B.

**Lý do chọn:**

- A chỉ hơn ở khả năng chịu lỗi, đổi lại vượt ngân sách và sức vận hành, cho một hệ thống nội bộ không cần 99.9%.
- C rẻ nhất nhưng mỗi lần deploy là ngừng dịch vụ.
- B đủ cho nhu cầu thật. Hai instance là để đạt availability và deploy cuốn chiếu, không phải để scale.

**Chi tiết:** thiết kế cho 50 RPS (khoảng 5 lần peak ước tính) để có biên khi load test; không dùng Kubernetes.

## 6. Hệ quả

**Tích cực:**

- Deploy không downtime; một instance lỗi không làm ngừng dịch vụ.
- Hạ tầng đơn giản, chi phí vừa ngân sách; các quyết định sau giữ hướng này (không EKS ở [ADR-15](ADR-15-service-extraction.md), compute ở [ADR-19](ADR-19-api-compute-ecs-alb.md)).

**Tiêu cực và đánh đổi:**

- Chấp nhận ≈ 3.6 giờ downtime/tháng.
- Database single-AZ là điểm lỗi đơn, bù bằng backup + PITR, RTO ≤ 4 giờ.
- Hai instance nên mọi trạng thái trong bộ nhớ (cache, rate limit) là riêng từng instance.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Database single-AZ gặp sự cố | Thấp | Cao | Backup tự động, PITR, RTO ≤ 4 giờ ([ADR-00](ADR-00-managed-services.md)) |
| Tải thật vượt 50 RPS | Thấp | Trung bình | Load test xác nhận biên; điều kiện xem lại theo số nhân viên |
| Cache, rate limit lệch giữa hai instance | Trung bình | Thấp | Không cache dữ liệu nhạy cảm, quyền, số dư ([ADR-07](ADR-07-no-redis.md)) |

## 8. Tiêu chí nghiệm thu

- Load test tuần 11 ở 50 RPS đạt p95 < 300 ms (đọc) và < 500 ms (ghi).
- Khi tắt 1 instance trong lúc test thì tỷ lệ lỗi < 1%.

## 9. Khi nào xem lại

- Số nhân viên vượt 10,000.
- Yêu cầu availability lên 99.9%.
