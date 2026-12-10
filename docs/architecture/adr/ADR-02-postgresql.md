# ADR-02 – PostgreSQL thay vì NoSQL

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 19/10/2026 |
| Thời điểm | Tuần 6 (12/10 – 19/10/2026) |
| Người viết | TV2 (Thanh) |
| Góc nhìn | Cả hai |
| ADR liên quan | [ADR-00](ADR-00-managed-services.md), [ADR-07](ADR-07-no-redis.md) |
| Nguồn gốc | Mục quyết định trong [tuần 6](../../progress/tuan-06/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

- Dữ liệu nhiều quan hệ: nhân viên – phòng ban – quản lý – đơn. Phân quyền và phạm vi tài liệu cần đi theo cây đơn vị và quan
  hệ quản lý.
- Số dư phép cần strong consistency: duyệt đơn và trừ số dư phải cùng thành công hoặc cùng thất bại.
- Cần truy vấn audit linh hoạt (theo người, đối tượng, thời gian) và báo cáo.
- Kế hoạch có tìm tài liệu và trợ lý AI (RAG) ở tuần 11 – 12, cần full-text và vector.

Câu hỏi cần quyết định: dùng loại database nào làm kho dữ liệu chính.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Dịch vụ managed ([ADR-00](ADR-00-managed-services.md)).
- Nhóm nhỏ, thời gian ngắn: càng ít thành phần phải vận hành càng tốt.
- Quy mô: 2.000 nhân viên, thiết kế tới khoảng 10.000.

**Yếu tố quyết định:**

1. Quan hệ và JOIN.
2. Transaction ACID cho số dư.
3. Truy vấn linh hoạt cho audit, báo cáo.
4. Ít thành phần (full-text, vector có sẵn).
5. Khả năng scale ngang.
6. Mức quen thuộc của nhóm.

## 3. Các phương án

### A. PostgreSQL (managed)

Relational, ACID, có full-text search và pgvector.

- **Ưu điểm:**
  - Mô hình quan hệ, khóa ngoại, JOIN, truy vấn đệ quy cho cây đơn vị.
  - Transaction ACID đầy đủ cho đơn và số dư.
  - Ràng buộc nghiệp vụ đặt ngay trong database (unique, check, foreign key); trigger chặn sửa audit ([ADR-09](ADR-09-append-only-audit.md)).
  - Full-text và pgvector trong cùng database: không thêm search engine, vector store.
  - Schema riêng cho từng module hợp với modular monolith ([ADR-01](ADR-01-modular-monolith.md)).
  - Có bản managed trên mọi cloud lớn; nhóm đã quen.
- **Nhược điểm:**
  - Scale ngang (sharding) phức tạp; scale chủ yếu theo chiều dọc và bản đọc.
  - Full-text kém hơn search engine chuyên dụng (không có bộ tách từ tiếng Việt sẵn).
  - Đổi schema cần migration có kế hoạch.

### B. MongoDB

Document database, schema linh hoạt.

- **Ưu điểm:**
  - Schema linh hoạt, hợp với hồ sơ có trường thay đổi.
  - Có transaction nhiều document và full-text cơ bản.
  - Scale ngang bằng sharding có sẵn.
- **Nhược điểm:**
  - Quan hệ nhân viên – đơn vị – quản lý phải tự ghép bằng `$lookup` hoặc lặp dữ liệu, dễ lệch khi điều chuyển.
  - Ràng buộc toàn vẹn (khóa ngoại) không có; phải kiểm ở code.
  - Bản managed (Atlas) nằm ngoài cloud chính hoặc cần dịch vụ tương thích riêng; nhóm ít kinh nghiệm hơn.

### C. DynamoDB

Key-value managed, scale gần như vô hạn.

- **Ưu điểm:**
  - Scale gần như không giới hạn, không phải vận hành, tính tiền theo lượt.
  - Độ trễ thấp và ổn định cho truy cập theo khóa.
- **Nhược điểm:**
  - Không JOIN; mọi truy vấn phải thiết kế trước theo khóa và index phụ; truy vấn audit, báo cáo tùy ý rất khó.
  - Transaction có giới hạn số item; mô hình cây đơn vị và quan hệ quản lý khó.
  - Không có full-text, vector; phải thêm dịch vụ khác.
  - Khóa chặt vào AWS; không chạy giống hệt ở local.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Quan hệ và JOIN (tổ chức, quản lý, đơn) | 5 | 3 | 1 | A có JOIN và truy vấn đệ quy; B có `$lookup`; C không có |
| Transaction ACID cho số dư phép | 5 | 3 | 3 | A đầy đủ; B, C có transaction nhưng có giới hạn và ít dùng |
| Truy vấn linh hoạt cho audit, báo cáo | 5 | 4 | 2 | A SQL tùy ý; B aggregation; C phải thiết kế index trước |
| Ít thành phần phải vận hành (full-text, vector có sẵn) | 5 | 3 | 2 | A có full-text và pgvector; C phải thêm dịch vụ tìm kiếm |
| Khả năng scale ngang | 3 | 4 | 5 | C và B scale ngang sẵn; A scale dọc là chính |
| Nhóm đã quen | 5 | 3 | 2 | |

## 5. Quyết định

**Phương án được chọn:** A.

**Lý do chọn:**

- Dữ liệu chủ yếu là quan hệ và số dư cần ACID: A mạnh nhất ở cả hai.
- A có sẵn full-text search và pgvector (cho RAG tuần 12), nên ít thành phần phải vận hành.
- Điểm yếu của A (scale ngang) không phải vấn đề ở quy mô vài nghìn tới 10.000 nhân viên; B, C chỉ hơn ở tiêu chí này.

## 6. Hệ quả

**Tích cực:**

- Ràng buộc nghiệp vụ và audit append-only nằm trong database ([ADR-09](ADR-09-append-only-audit.md)).
- Lọc phân quyền ngay trong SQL ([ADR-13](ADR-13-document-storage.md), [ADR-18](ADR-18-authorization.md)).
- Trợ lý AI dùng full-text và pgvector trong cùng database, không thêm dịch vụ ([ADR-16](ADR-16-policy-assistant.md)).
- Không cần Redis cho nhu cầu hiện tại ([ADR-07](ADR-07-no-redis.md)).

**Tiêu cực và đánh đổi:**

- Scale ngang phức tạp hơn NoSQL, nhưng đó không phải vấn đề ở quy mô 10,000 nhân viên.
- Full-text kém hơn search engine chuyên dụng. Giảm thiểu: kết hợp vector cho trợ lý; điều kiện xem lại nếu tìm tài liệu chậm.
- Một database dùng chung cho mọi module là một điểm lỗi chung. Giảm thiểu: dịch vụ managed có backup, PITR ([ADR-00](ADR-00-managed-services.md)).

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Truy vấn chậm khi dữ liệu lớn (danh bạ, audit) | Thấp | Trung bình | Index theo cột tìm kiếm và đối tượng audit; tiêu chí p95 ở mục 8 |
| Full-text tiếng Việt kém chính xác | Trung bình | Thấp | `unaccent`; trợ lý dùng thêm vector |
| Migration làm hỏng dữ liệu | Thấp | Cao | Migration có `revert`, thử trên local trước |

## 8. Tiêu chí nghiệm thu

- Ràng buộc nghiệp vụ quan trọng nằm ngay trong database (unique, check, foreign key trong schema).
- Tìm danh bạ trên 2,000 nhân viên đạt p95 < 1 s; tra audit theo đối tượng dùng index, không quét cả bảng.

## 9. Khi nào xem lại

- Search tài liệu không đạt p95 < 1 s ở tuần 11: thêm search engine riêng cho tài liệu.
