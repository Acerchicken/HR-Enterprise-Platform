# ADR-05 – Phạm vi MVP: một luồng nghiệp vụ nghỉ phép end-to-end

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 5/10/2026 |
| Thời điểm | Tuần 4 (28/9 – 5/10/2026) |
| Người viết | Nhóm |
| Góc nhìn | Nghiệp vụ |
| ADR liên quan | [ADR-12](ADR-12-cloud-provider.md) |
| Nguồn gốc | Mục quyết định trong [kế hoạch tổng](../../progress/ke-hoach-tong.md) |

## Lịch sử thay đổi

- 10/11/2026: tiêu chí "cuối tuần 10 demo được luồng nghỉ phép trên cloud" lùi sang cuối tuần 12, theo quyết định chạy staging ở tuần 12–13 ([tuần 10, mục 3](../../progress/tuan-10/README.md#lùi-thời-điểm-chạy-staging-trên-aws-sang-tuần-1213-10112026)).
- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

Đề tài có 7 use case bắt buộc cộng phần AI mở rộng. Một hệ thống nhân sự thật còn có tính lương, chấm công, tuyển dụng. Môn học
chấm nặng phần kiến trúc, bảo mật, vận hành trên cloud chứ không chỉ số lượng chức năng.

Câu hỏi cần quyết định: làm rộng hay làm sâu, và bỏ những gì.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Nhóm 4 người, 10 tuần.
- 7 use case bắt buộc của đề tài.
- Cần thời gian cho deploy cloud, load test và AI ở các tuần cuối.

**Yếu tố quyết định:**

1. Đáp ứng yêu cầu bắt buộc.
2. Hoàn thành được.
3. Đủ chiều sâu để thể hiện kiến trúc (transaction, async, security).
4. Còn thời gian cho deploy, load test, AI.

## 3. Các phương án

### A. Làm rộng

Làm cả 7 use case + tính lương, chấm công ở mức cơ bản.

- **Ưu điểm:**
  - Nhiều chức năng để trình diễn; gần một sản phẩm nhân sự đầy đủ.
- **Nhược điểm:**
  - Không làm kịp với 4 người trong 10 tuần.
  - Mỗi chức năng chỉ ở mức nông: không đủ thời gian làm kỹ transaction, phân quyền, audit.
  - Tính lương có quy tắc pháp lý phức tạp (thuế, bảo hiểm), dễ sai và không phải trọng tâm môn học.
  - Không còn thời gian cho deploy, load test, AI.

### B. Một luồng end-to-end sâu

Làm đủ 7 use case, trong đó luồng nghỉ phép làm kỹ (workflow, phân quyền, audit, thông báo); bỏ lương, chấm công, tuyển dụng.

- **Ưu điểm:**
  - Đủ yêu cầu bắt buộc.
  - Luồng nghỉ phép chạm đủ các vấn đề kiến trúc: transaction (đơn + số dư), async (thông báo), phân quyền theo quan hệ, audit.
  - Còn thời gian cho cloud, load test, AI.
- **Nhược điểm:**
  - Một số use case (search, document) chỉ ở mức đủ dùng.
  - Không có lương, chấm công, tuyển dụng; Payroll chỉ là file export mô phỏng.

### C. Chỉ phần lõi

Chỉ Employee profile + Leave, bỏ document, search.

- **Ưu điểm:**
  - Chắc chắn làm xong, nhiều thời gian dư.
  - Hai phần làm rất kỹ.
- **Nhược điểm:**
  - Không đáp ứng yêu cầu bắt buộc của đề tài.
  - Thiếu các bài toán kiến trúc của tài liệu (object storage, phạm vi xem) và AI.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Đáp ứng yêu cầu bắt buộc của đề tài | 5 | 5 | 2 | A, B đủ 7 use case; C bỏ document, search |
| Khả năng hoàn thành trong 10 tuần với 4 người | 1 | 4 | 5 | A nhiều nhất; C ít nhất |
| Đủ "chiều sâu" để thể hiện kiến trúc (transaction, async, security) | 2 | 5 | 3 | B có một luồng làm kỹ; A dàn mỏng; C sâu nhưng hẹp |
| Còn thời gian cho deploy, load test, AI | 1 | 4 | 5 | |

## 5. Quyết định

**Phương án được chọn:** B.

**Lý do chọn:**

- C dễ nhất nhưng trượt yêu cầu bắt buộc; không chấp nhận được.
- A đủ yêu cầu nhưng không làm kịp và mỗi phần đều nông, trong khi môn học chấm chiều sâu kiến trúc.
- B giữ đủ yêu cầu và dồn chiều sâu vào một luồng có đủ các bài toán kiến trúc.

## 6. Hệ quả

**Tích cực:**

- Luồng nghỉ phép trở thành luồng demo chính, có transaction, async, phân quyền, audit ([ADR-01](ADR-01-modular-monolith.md), [ADR-03](ADR-03-sync-workflow-async-notification.md), [ADR-09](ADR-09-append-only-audit.md)).
- Còn thời gian cho cloud ([ADR-12](ADR-12-cloud-provider.md)) và trợ lý AI ([ADR-16](ADR-16-policy-assistant.md)).

**Tiêu cực và đánh đổi:**

- Bỏ tính lương, chấm công, tuyển dụng; Payroll chỉ là file export mô phỏng.
- Một số use case (search, document) chỉ được làm ở mức đủ dùng.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Luồng nghỉ phép chưa chạy end-to-end đúng hạn | Trung bình | Cao | Mốc kiểm cuối tuần 8; trễ thì cắt AI assistant |
| Use case làm ở mức đủ dùng bị đánh giá thiếu | Trung bình | Trung bình | Mỗi use case có ít nhất một màn hình hoặc API chạy được |

## 8. Tiêu chí nghiệm thu

- Cuối tuần 10 (lùi sang cuối tuần 12, xem Lịch sử thay đổi), demo được luồng nghỉ phép từ tạo đơn đến hoàn tất trên môi trường
  cloud, có audit từng bước và có ca bị từ chối quyền.
- 7 use case đều có ít nhất một màn hình hoặc API chạy được.

## 9. Khi nào xem lại

- Cuối tuần 8, nếu luồng nghỉ phép chưa chạy end-to-end ở local: cắt AI assistant (tuần 12) để dồn sức.
