# ADR-01 – Modular monolith thay vì microservices

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 19/10/2026 |
| Thời điểm | Tuần 6 (12/10 – 19/10/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Phần mềm |
| ADR liên quan | [ADR-03](ADR-03-sync-workflow-async-notification.md), [ADR-06](ADR-06-availability-50-rps.md) |
| Nguồn gốc | Mục quyết định trong [tuần 6](../../progress/tuan-06/README.md) |

## Lịch sử thay đổi

- 15/11/2026: điều kiện xem lại được kích hoạt một phần: tách Notification và Search thành service riêng theo
  [ADR-15](ADR-15-service-extraction.md). Phần lõi vẫn là modular monolith, lựa chọn B không đổi.
- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

Hệ thống gồm các nhóm nghiệp vụ: tài khoản, hồ sơ nhân viên, tổ chức, nghỉ phép, tài liệu, audit, thông báo, trợ lý. Cần chọn
cách chia ứng dụng thành các đơn vị triển khai.

Điểm khó nhất về dữ liệu: một bước duyệt đơn phải cập nhật đơn, số dư và audit cùng lúc; sai một trong ba là sai số dư phép
của nhân viên.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Nhóm 4 người, 10 tuần.
- Peak ≈ 10 RPS, thiết kế cho 50 RPS ([ADR-06](ADR-06-availability-50-rps.md)).
- Ngân sách hạ tầng nhỏ (dưới 100 USD/tháng, [ADR-00](ADR-00-managed-services.md)).

**Yếu tố quyết định:**

1. Transaction đơn + số dư + audit đơn giản và đúng.
2. Công deploy, debug, vận hành vừa sức 4 người.
3. Ranh giới rõ để sau này tách được.
4. Phù hợp tải thực tế.
5. Chi phí hạ tầng thấp.

## 3. Các phương án

### A. Monolith thường

Một ứng dụng, code không chia ranh giới rõ.

- **Ưu điểm:**
  - Nhanh nhất để bắt đầu; một codebase, một deploy, một database.
  - Transaction cục bộ cho mọi thao tác.
  - Debug bằng một stack trace; chi phí hạ tầng thấp nhất.
- **Nhược điểm:**
  - Module gọi lẫn nhau, đọc bảng của nhau tùy ý; càng về sau càng khó sửa một phần mà không ảnh hưởng phần khác.
  - Không tách được service khi cần (ví dụ trợ lý AI tốn tài nguyên) mà không viết lại.
  - Bốn người làm chung dễ đụng code nhau.

### B. Modular monolith

Một ứng dụng + 1 worker, chia module rõ, mỗi module một schema DB, chỉ gọi nhau qua interface.

- **Ưu điểm:**
  - Giữ transaction cục bộ cho duyệt đơn; không cần Saga.
  - Một deploy, debug dễ; chi phí như monolith.
  - Ranh giới module (schema riêng, interface) giúp chia việc cho từng người và là đường tách service sau này.
  - Worker riêng cho việc chạy nền (email) nên lỗi email không ảnh hưởng request.
- **Nhược điểm:**
  - Ranh giới chỉ được giữ bằng kỷ luật và review; trình biên dịch không cấm module đọc bảng của module khác.
  - Mọi module deploy cùng nhau; một lỗi khởi động làm ngã cả API.
  - Scale là scale cả ứng dụng, không scale riêng một module.

### C. Microservices

Mỗi capability một service riêng, database riêng, giao tiếp qua mạng.

- **Ưu điểm:**
  - Ranh giới cứng; mỗi service deploy, scale độc lập.
  - Lỗi một service ít lan sang service khác nếu thiết kế tốt.
  - Trình diễn được nhiều kỹ thuật phân tán.
- **Nhược điểm:**
  - Duyệt đơn trở thành giao dịch phân tán (Saga, bước bù), dễ sai số dư.
  - Mỗi service một pipeline, một database, một task: công vận hành và chi phí vượt sức nhóm 4 người.
  - Gọi qua mạng thêm độ trễ, thêm điểm lỗi; cần tracing, service discovery, gateway.
  - Ở 10 RPS không có module nào cần scale riêng.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Transaction đơn + số dư + audit đơn giản, đúng | 5 | 5 | 2 | A, B một database, transaction cục bộ; C cần Saga |
| Công deploy, debug, vận hành cho 4 người | 5 | 4 | 1 | B thêm một worker so với A; C nhân theo số service |
| Ranh giới rõ, tách được service khi cần | 1 | 4 | 5 | B có schema và interface theo module; C tách sẵn |
| Phù hợp tải (peak 10 RPS, thiết kế 50 RPS) | 5 | 5 | 3 | Một instance đủ tải; C thừa năng lực, thêm độ trễ mạng |
| Chi phí hạ tầng | 5 | 5 | 2 | A, B một ứng dụng; C nhiều task và database |

## 5. Quyết định

**Phương án được chọn:** B.

**Lý do chọn:**

- So với A: cùng sự đơn giản về transaction, deploy, chi phí, nhưng có ranh giới module để chia việc và để tách khi cần. Cái giá
  là kỷ luật giữ ranh giới, không tốn hạ tầng.
- So với C: C chỉ hơn ở ranh giới cứng, đổi lại mất transaction cục bộ, tăng mạnh công vận hành và chi phí; ở tải này lợi ích
  scale độc lập không dùng tới.

**Chi tiết:**

- Mỗi module một schema PostgreSQL, không foreign key chéo schema.
- Module chỉ gọi nhau qua interface (service được export), không inject repository của module khác.
- Một worker riêng cho việc chạy nền (outbox, email), theo [ADR-03](ADR-03-sync-workflow-async-notification.md).
- Ứng viên tách đầu tiên là Notification và AI assistant.

## 6. Hệ quả

**Tích cực:**

- Duyệt đơn cập nhật đơn, số dư, lịch sử, audit trong một transaction.
- Một lần deploy, một stack trace; nhóm tập trung vào nghiệp vụ.
- Ranh giới module cho phép tách Notification và Assistant về sau mà không đụng lõi ([ADR-15](ADR-15-service-extraction.md)).

**Tiêu cực và đánh đổi:**

- Phải scale cả ứng dụng; các module deploy cùng nhau.
- Cần kỷ luật để không phá ranh giới module. Giảm thiểu: kiểm khi review PR, cấm foreign key chéo schema trong migration.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Module đọc bảng hoặc inject repository của module khác | Trung bình | Trung bình | Kiểm khi review PR (tiêu chí nghiệm thu); schema riêng theo module |
| Một module tốn tài nguyên làm chậm cả API | Thấp | Trung bình | Việc nặng đưa vào worker hoặc tách service (điều kiện xem lại) |
| Lỗi khởi động một module làm ngã cả ứng dụng | Thấp | Cao | e2e và health check trước khi deploy |

## 8. Tiêu chí nghiệm thu

- Không module nào inject repository hay đọc bảng của module khác (kiểm tra khi review PR).
- Không có foreign key chéo schema trong migration.
- Thao tác duyệt đơn cập nhật đơn, số dư, lịch sử và audit trong đúng một transaction: nếu lỗi giữa chừng thì không bảng nào bị thay đổi (e2e test tuần 8).

## 9. Khi nào xem lại

- Một module cần scale hoặc release độc lập (ví dụ AI assistant tốn tài nguyên). Đã kích hoạt một phần ngày 15/11/2026, xem
  [ADR-15](ADR-15-service-extraction.md).
- Nhóm lớn hơn 8 người.
