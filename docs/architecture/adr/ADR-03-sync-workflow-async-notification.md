# ADR-03 – Workflow đồng bộ, thông báo và index bất đồng bộ

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 19/10/2026 |
| Thời điểm | Tuần 6 (12/10 – 19/10/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Cả hai |
| ADR liên quan | [ADR-01](ADR-01-modular-monolith.md), [ADR-12](ADR-12-cloud-provider.md) |
| Nguồn gốc | Mục quyết định trong [tuần 6](../../progress/tuan-06/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

- Chuyển trạng thái đơn (gửi, duyệt, từ chối, hủy) phải chính xác ngay: người duyệt bấm xong phải thấy kết quả, số dư đúng.
- Sau mỗi thao tác có việc phụ: gửi email thông báo, cập nhật index tài liệu. Email provider có thể lỗi hoặc chậm; trích text
  tài liệu tốn thời gian.

Câu hỏi cần quyết định: việc nào chạy đồng bộ trong request, việc nào chạy bất đồng bộ, và bằng cơ chế gì.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Modular monolith với transaction cục bộ ([ADR-01](ADR-01-modular-monolith.md)).
- API p95 < 500 ms.
- Quy mô nhỏ: mỗi event chỉ có 1–2 consumer và vài trăm event/ngày.

**Yếu tố quyết định:**

1. Kết quả duyệt chính xác ngay.
2. Lỗi email, index không làm hỏng quy trình duyệt.
3. Giữ API nhanh.
4. Độ phức tạp vừa phải.
5. Không mất event.

## 3. Các phương án

### A. Toàn bộ sync

API gửi email và index ngay trong request.

- **Ưu điểm:**
  - Đơn giản nhất: không queue, không worker, không outbox.
  - Người dùng biết ngay email có gửi được không.
- **Nhược điểm:**
  - Email provider lỗi thì request lỗi, hoặc phải nuốt lỗi và mất email.
  - Thời gian gửi email, trích text cộng vào thời gian request; khó giữ p95 < 500 ms.
  - Nếu gửi email trong transaction rồi transaction rollback thì email đã gửi cho một thay đổi không tồn tại.

### B. Toàn bộ async

Mọi thao tác, kể cả duyệt đơn, đi qua queue.

- **Ưu điểm:**
  - Request trả về rất nhanh; hệ thống chịu được tải đột biến.
  - Lỗi ở bất kỳ bước nào cũng được thử lại qua queue.
- **Nhược điểm:**
  - Người duyệt bấm xong chưa thấy kết quả; giao diện phải hỏi lại hoặc chờ.
  - Hai lần duyệt cùng đơn có thể cùng được nhận, phải xử lý xung đột ở consumer.
  - Thêm queue, worker cho cả luồng chính; khó debug, khó test.

### C. Kết hợp

Workflow sync trong transaction; thông báo và index qua outbox → queue → worker.

- **Ưu điểm:**
  - Thao tác nghiệp vụ đồng bộ, kết quả đúng ngay.
  - Event ghi vào bảng outbox trong cùng transaction: thao tác thành công thì chắc chắn có event, rollback thì không có event.
  - Lỗi email, index chỉ làm chậm thông báo, không ảnh hưởng thao tác; worker thử lại và đưa vào dead-letter queue.
  - Request không chờ email, giữ được p95.
- **Nhược điểm:**
  - Thêm bảng outbox, relay, queue, worker.
  - Thông báo đến trễ vài giây.
  - Queue giao ít nhất một lần, nên consumer phải idempotent.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Kết quả duyệt chính xác ngay cho người dùng | 5 | 2 | 5 | A, C duyệt trong transaction; B trả kết quả sau |
| Lỗi email/index không làm hỏng quy trình duyệt | 1 | 5 | 5 | A gắn email vào request; B, C tách qua queue |
| Giữ API p95 < 500 ms | 2 | 5 | 5 | A cộng thời gian email, trích text vào request |
| Độ phức tạp (queue, worker, outbox) | 5 | 2 | 3 | A không có gì thêm; B async mọi luồng; C chỉ async phần phụ |
| Không mất event | 2 | 4 | 5 | C có outbox trong cùng transaction; B gửi lên queue có thể lỗi sau khi ghi; A không thử lại |

## 5. Quyết định

**Phương án được chọn:** C.

**Lý do chọn:**

- A đơn giản nhưng để lỗi email làm hỏng hoặc làm chậm thao tác nghiệp vụ.
- B giải quyết lỗi email nhưng hy sinh điều quan trọng nhất là kết quả duyệt đúng ngay.
- C giữ đúng phần cần đúng ngay (workflow) và tách phần được phép trễ (thông báo, index).

**Chi tiết:** hệ thống dùng **queue** (không dùng event stream) vì mỗi event chỉ có 1–2 consumer và vài trăm event/ngày. Queue
(RabbitMQ local, SQS trên AWS) đủ cho giao một lần tới mỗi consumer; event stream (Kafka) chỉ cần khi nhiều consumer đọc lại lịch sử.

## 6. Hệ quả

**Tích cực:**

- Tắt email provider hay worker thì người dùng vẫn làm việc bình thường; email được gửi bù.
- Không có email cho thay đổi bị rollback.
- Nền cho việc tách service qua event về sau ([ADR-15](ADR-15-service-extraction.md)) và vòng đời tài khoản ([ADR-17](ADR-17-authentication.md)).

**Tiêu cực và đánh đổi:**

- Thông báo đến trễ vài giây (eventual consistency).
- Thêm queue, worker và bảng outbox.
- Consumer phải idempotent.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Message bị giao trùng, gửi email hai lần | Trung bình | Thấp | Consumer idempotent (tiêu chí nghiệm thu) |
| Message lỗi lặp vô hạn | Thấp | Trung bình | Sau 5 lần lỗi vào dead-letter queue |
| Relay outbox ngừng, event tồn đọng | Thấp | Trung bình | Event nằm trong bảng outbox nên không mất; relay chạy lại là gửi tiếp |

## 8. Tiêu chí nghiệm thu

- Khi tắt email provider (hoặc worker), người dùng vẫn duyệt đơn được và trạng thái đơn đúng; khi bật lại thì email được gửi bù.
- Nếu một message bị gửi trùng thì email chỉ được gửi một lần.
- Sau 5 lần lỗi, message vào dead-letter queue.

## 9. Khi nào xem lại

- Nhiều consumer cần đọc lại lịch sử event (ví dụ analytics): cân nhắc event stream.
