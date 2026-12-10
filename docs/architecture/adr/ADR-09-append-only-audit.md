# ADR-09 – Audit log append-only khóa ở mức database

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 26/10/2026 |
| Thời điểm | Tuần 7 (19/10 – 26/10/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Phần mềm |
| ADR liên quan | [ADR-08](ADR-08-field-encryption.md) |
| Nguồn gốc | Mục quyết định trong [tuần 7](../../progress/tuan-07/README.md) |

## Lịch sử thay đổi

- 25/11/2026: thêm trigger theo câu lệnh chặn `TRUNCATE audit.audit_log` (UC7 E10, NFR-5.14, migration
  `1732900000000-ExceptionGuards`), vì trigger theo dòng không bắt `TRUNCATE`. Không đổi lựa chọn.
- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

UC7 và NFR yêu cầu audit log chỉ được thêm, không ai sửa hay xóa, kể cả khi code có lỗi. Audit ghi lại thao tác nghiệp vụ (duyệt
đơn, xem trường nhạy cảm, đổi vai trò) nên phải phản ánh đúng thao tác đã xảy ra: có thao tác thì có audit, thao tác rollback
thì không có audit.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- PostgreSQL ([ADR-02](ADR-02-postgresql.md)), transaction cục bộ trong modular monolith ([ADR-01](ADR-01-modular-monolith.md)).
- Nhóm nhỏ, thời gian ngắn.

**Yếu tố quyết định:**

1. Chặn sửa, xóa kể cả khi code lỗi.
2. Ghi audit cùng transaction với thao tác.
3. Tra cứu linh hoạt.
4. Công triển khai.

## 3. Các phương án

### A. Chỉ quy ước trong code

Code không bao giờ gọi UPDATE/DELETE trên `audit_log`.

- **Ưu điểm:**
  - Không tốn công; ghi audit trong cùng transaction; tra cứu bằng SQL.
- **Nhược điểm:**
  - Không có gì chặn khi code lỗi, khi một thành viên viết nhầm, hay khi ai đó chạy SQL tay.
  - Không chứng minh được tính append-only khi bảo vệ.

### B. Trigger trong PostgreSQL

Trigger chặn mọi UPDATE/DELETE trên `audit_log`.

- **Ưu điểm:**
  - Database từ chối sửa, xóa dù lệnh đến từ code lỗi hay SQL tay của user ứng dụng.
  - Vẫn ghi audit trong cùng transaction với thao tác; vẫn tra cứu bằng SQL có index.
  - Công nhỏ: một migration.
- **Nhược điểm:**
  - Chủ bảng và superuser của database vẫn tắt được trigger; không chống được người quản trị database.
  - Trigger theo dòng không bắt `TRUNCATE`; phải thêm trigger theo câu lệnh (đã thêm ngày 25/11/2026).
  - Dọn dữ liệu test phải dùng đường riêng (tắt tạm trigger ở dev).

### C. Lưu ra dịch vụ log bất biến

Đẩy audit sang storage dạng WORM / dịch vụ log của cloud.

- **Ưu điểm:**
  - Bất biến thật, chống được cả người quản trị database.
  - Tách khỏi database chính, có chính sách lưu giữ riêng.
- **Nhược điểm:**
  - Không ghi được trong cùng transaction: thao tác thành công mà đẩy log lỗi thì mất audit, hoặc phải thêm outbox.
  - Tra cứu theo đối tượng, người, thời gian kém hơn SQL; giao diện UC7 khó làm.
  - Thêm dịch vụ, thêm chi phí, thêm công.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Chặn được sửa/xóa kể cả khi code lỗi | 1 | 4 | 5 | B chặn mọi user trừ chủ bảng và superuser; C chặn cả họ |
| Ghi audit cùng transaction với thao tác | 5 | 5 | 2 | A, B cùng database; C ngoài database |
| Tra cứu audit linh hoạt (theo đối tượng, người, thời gian) | 5 | 5 | 3 | A, B dùng SQL |
| Công triển khai | 5 | 4 | 2 | B một migration; C thêm dịch vụ và đường đẩy log |

## 5. Quyết định

**Phương án được chọn:** B.

**Lý do chọn:**

- A không chặn được gì khi code lỗi, đúng trường hợp yêu cầu nhắc tới.
- C mạnh nhất về bất biến nhưng mất ghi cùng transaction và tra cứu SQL, hai điều UC7 và luồng nghiệp vụ cần.
- B chặn được mọi trường hợp trừ chủ bảng và superuser, giữ được transaction và tra cứu, với công nhỏ nhất sau A.

## 6. Hệ quả

**Tích cực:**

- Audit ghi trong cùng transaction với duyệt đơn, xem trường nhạy cảm, đổi vai trò ([ADR-08](ADR-08-field-encryption.md), [ADR-18](ADR-18-authorization.md)).
- Code lỗi hay SQL tay của user ứng dụng không xóa được dấu vết.
- UC7 tra cứu audit bằng SQL có index.

**Tiêu cực và đánh đổi:**

- Người có quyền superuser hoặc là chủ bảng vẫn tắt được trigger.
- Việc xóa dữ liệu khi test phải dùng `TRUNCATE` (chỉ dùng trong seed `--reset` ở môi trường dev; từ 25/11 seed tắt tạm trigger
  chặn `TRUNCATE` rồi bật lại).
- Bảng audit chỉ tăng; cần chính sách lưu giữ khi dữ liệu lớn.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Người quản trị database tắt trigger để sửa audit | Thấp | Cao | Tách quyền database trên staging (user ứng dụng không là chủ bảng) là việc hạ tầng riêng; điều kiện xem lại sang C |
| `TRUNCATE` chạy nhầm | Thấp | Cao | Trigger theo câu lệnh chặn `TRUNCATE` (25/11/2026); chỉ seed `--reset` ở dev tắt tạm |
| Bảng audit lớn làm tra cứu chậm | Trung bình | Thấp | Index theo đối tượng, người, thời gian ([ADR-02](ADR-02-postgresql.md)) |

## 8. Tiêu chí nghiệm thu

- Lệnh `DELETE FROM audit.audit_log` bị database từ chối với thông báo "audit_log là append-only".
- Lệnh `TRUNCATE audit.audit_log` cũng bị từ chối (bổ sung 25/11/2026).

## 9. Khi nào xem lại

- Tuần 9 (threat model): nếu có yêu cầu chống cả admin database thì sao chép audit sang storage bất biến (C).
