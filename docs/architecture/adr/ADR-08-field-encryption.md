# ADR-08 – Mã hóa trường nhạy cảm ở tầng ứng dụng

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 26/10/2026 |
| Thời điểm | Tuần 7 (19/10 – 26/10/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Phần mềm |
| ADR liên quan | [ADR-09](ADR-09-append-only-audit.md) |
| Nguồn gốc | Mục quyết định trong [tuần 7](../../progress/tuan-07/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

NFR yêu cầu CCCD, số tài khoản, lương được mã hóa at rest và chỉ HR xem được. Mức bảo vệ cần đạt: ngay cả người có quyền đọc
database (admin, người cầm bản backup bị lộ) cũng không được thấy giá trị thật.

Câu hỏi cần quyết định: mã hóa ở tầng nào để đạt mức bảo vệ đó.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- PostgreSQL managed ([ADR-02](ADR-02-postgresql.md), [ADR-00](ADR-00-managed-services.md)).
- Mọi lần HR xem trường nhạy cảm phải có audit ([ADR-09](ADR-09-append-only-audit.md)).
- ADMIN (quản trị hệ thống) không được xem trường nhạy cảm.

**Yếu tố quyết định:**

1. Người đọc được database hay backup vẫn không thấy dữ liệu.
2. Khóa không lộ qua log SQL hay database.
3. Phát hiện được dữ liệu bị sửa.
4. Độ phức tạp code.
5. Còn tìm, lọc được trên trường đó hay không.

## 3. Các phương án

### A. Chỉ mã hóa ổ đĩa

Dùng mã hóa at rest có sẵn của managed database.

- **Ưu điểm:**
  - Không phải viết code; bật bằng cấu hình.
  - Tìm, lọc, sắp xếp bình thường.
- **Nhược điểm:**
  - Chỉ chống mất đĩa vật lý. Ai truy vấn được database, hay có bản dump, đều thấy giá trị thật.
  - Không phát hiện được dữ liệu bị sửa.
  - Không đạt yêu cầu "người đọc database cũng không thấy".

### B. Mã hóa trong database (pgcrypto)

Hàm mã hóa của PostgreSQL, khóa truyền vào câu SQL.

- **Ưu điểm:**
  - Dữ liệu lưu dạng mã hóa; người đọc bảng thấy chuỗi mã hóa.
  - Không cần thư viện mã hóa ở ứng dụng.
- **Nhược điểm:**
  - Khóa đi kèm câu SQL nên có thể lộ qua log truy vấn, `pg_stat_statements`, công cụ giám sát.
  - Database xử lý cả dữ liệu rõ lẫn khóa; người quản trị database vẫn có đường thấy.
  - Kiểm toàn vẹn phụ thuộc chế độ mã hóa được chọn, dễ dùng sai.
  - Tìm, lọc trên trường mã hóa gần như không được.

### C. Mã hóa ở tầng ứng dụng (AES-256-GCM)

API mã hóa trước khi ghi, giải mã khi HR xem; khóa nằm ngoài database.

- **Ưu điểm:**
  - Database chỉ thấy chuỗi mã hóa; khóa không bao giờ đi vào database hay câu SQL.
  - GCM có thẻ xác thực: sửa một byte là giải mã báo lỗi.
  - Ứng dụng quyết định ai được giải mã, nên gắn được phân quyền và audit `VIEW_SENSITIVE` ngay chỗ giải mã.
- **Nhược điểm:**
  - Không tìm, lọc, sắp xếp được trong database.
  - Phải quản lý khóa: mất khóa là mất dữ liệu; lộ khóa là lộ hết.
  - Code phải mã hóa, giải mã đúng chỗ; quên là lưu dữ liệu rõ.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Người đọc được database / backup vẫn không thấy dữ liệu | 1 | 3 | 5 | A lưu rõ trong database; B mã hóa nhưng khóa đi qua database |
| Khóa không lộ qua log SQL hay database | 3 | 2 | 5 | B truyền khóa trong câu SQL; C giữ khóa ngoài database |
| Phát hiện dữ liệu bị sửa | 1 | 2 | 5 | C dùng GCM có thẻ xác thực |
| Độ phức tạp code | 5 | 3 | 3 | A không có code; B, C đều phải xử lý ở mỗi lần đọc, ghi |
| Tìm kiếm / lọc trên trường đó | 5 | 2 | 1 | Chỉ A còn tìm được |

## 5. Quyết định

**Phương án được chọn:** C, **kết hợp với** A khi lên cloud (hai lớp). Trường nhạy cảm được tách sang bảng `employee_sensitive`.

**Lý do chọn:**

- A không đạt yêu cầu cốt lõi (người đọc database không được thấy), nên chỉ dùng làm lớp thêm.
- B mã hóa nhưng để khóa đi qua database, nên vẫn hở đúng đối tượng cần chống (người quản trị database, log).
- C đạt cả ba tiêu chí bảo mật; mất khả năng tìm kiếm là chấp nhận được vì không có nghiệp vụ nào cần tìm theo lương hay CCCD.

## 6. Hệ quả

**Tích cực:**

- Dump hay backup bị lộ cũng không lộ CCCD, số tài khoản, lương.
- Giải mã chỉ xảy ra ở API, ngay chỗ kiểm quyền HR và ghi audit.
- Cùng cách làm được dùng lại cho khóa API của trợ lý ([ADR-16](ADR-16-policy-assistant.md), với khóa riêng của assistant service).

**Tiêu cực và đánh đổi:**

- Không tìm kiếm hay sắp xếp được theo lương, CCCD trong database.
- Mất khóa là mất dữ liệu, nên khóa phải được quản lý cẩn thận (tuần 9 chuyển sang secret manager).
- Tách bảng `employee_sensitive` thêm một JOIN khi HR xem.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Mất khóa mã hóa | Thấp | Cao | Khóa trong secret manager, không chỉ trong file môi trường |
| Lộ khóa mã hóa | Thấp | Cao | Không ghi khóa vào log, repo; chỉ API đọc được secret |
| Code mới ghi trường nhạy cảm dạng rõ | Thấp | Cao | Trường nhạy cảm chỉ nằm ở `employee_sensitive`; tiêu chí nghiệm thu đọc thẳng bảng |
| Cần tìm theo CCCD | Trung bình | Thấp | Điều kiện xem lại: thêm cột HMAC |

## 8. Tiêu chí nghiệm thu

- Khi đọc thẳng bảng `employee.employee_sensitive`, người đọc chỉ thấy chuỗi mã hóa.
- Nếu sửa một byte trong chuỗi mã hóa thì bước giải mã báo lỗi.
- Nhân viên, quản lý, admin gọi `?include=sensitive` đều bị 403; HR xem được và có một dòng audit `VIEW_SENSITIVE`.

## 9. Khi nào xem lại

- Cần tìm theo CCCD: thêm cột hash (HMAC) để tra cứu chính xác mà không giải mã.
