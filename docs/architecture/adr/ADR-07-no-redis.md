# ADR-07 – Không dùng Redis ở MVP

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 19/10/2026 |
| Thời điểm | Tuần 6 (12/10 – 19/10/2026) |
| Người viết | TV3 (Bảo) |
| Góc nhìn | Phần mềm |
| ADR liên quan | [ADR-02](ADR-02-postgresql.md), [ADR-06](ADR-06-availability-50-rps.md) |
| Nguồn gốc | Mục quyết định trong [tuần 6](../../progress/tuan-06/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

Tải chủ yếu là đọc (~90% đọc) nhưng nhỏ. Dữ liệu tham chiếu (phòng ban, chức danh, loại phép) được đọc ở gần như mọi màn hình
và ít khi đổi. Câu hỏi cần quyết định: có cache không, và nếu có thì cache ở đâu.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- 2 instance API sau load balancer ([ADR-06](ADR-06-availability-50-rps.md)).
- Ngân sách nhỏ; hạn chế thêm thành phần phải vận hành ([ADR-00](ADR-00-managed-services.md)).
- Số dư phép, quyền truy cập, dữ liệu nhạy cảm phải luôn đúng.

**Yếu tố quyết định:**

1. Giảm tải database cho dữ liệu đọc nhiều.
2. Không thêm thành phần và chi phí.
3. Nhất quán giữa các instance.
4. Độ phức tạp code.

## 3. Các phương án

### A. Không cache

Mọi request đọc database.

- **Ưu điểm:**
  - Dữ liệu luôn mới, luôn nhất quán.
  - Không có code cache, không có lỗi xóa cache.
- **Nhược điểm:**
  - Database nhận mọi lượt đọc dữ liệu tham chiếu, kể cả khi dữ liệu không đổi.
  - Không có chiến lược cache để trình bày và đo ở tuần 11.

### B. Cache in-memory

Cache-aside trong từng instance, TTL 10 phút, xóa khi cập nhật.

- **Ưu điểm:**
  - Giảm truy vấn lặp cho dữ liệu tham chiếu, không thêm hạ tầng hay chi phí.
  - Đọc từ bộ nhớ, nhanh nhất.
  - Code đơn giản (map có TTL).
- **Nhược điểm:**
  - Mỗi instance một bản; sửa ở instance này thì instance kia vẫn giữ bản cũ tới khi hết TTL.
  - Cache mất khi instance khởi động lại.
  - Phải chọn đúng dữ liệu được cache; cache nhầm dữ liệu nhạy cảm hay số dư là lỗi nghiệp vụ.

### C. Redis

Cache dùng chung giữa các instance.

- **Ưu điểm:**
  - Một bản cache cho mọi instance, xóa một lần là mọi instance thấy dữ liệu mới.
  - Dùng lại được cho session dùng chung, rate limit dùng chung, khóa phân tán.
- **Nhược điểm:**
  - Thêm một dịch vụ managed phải trả tiền và cấu hình mạng, bảo mật.
  - Thêm một lần gọi mạng mỗi lượt đọc cache; thêm một điểm lỗi.
  - Ở tải nhỏ, lợi ích so với cache trong bộ nhớ không đáng kể.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Giảm tải database cho dữ liệu đọc nhiều | 2 | 4 | 5 | C dùng chung nên ít lượt trượt cache nhất |
| Thêm thành phần phải vận hành và chi phí | 5 | 5 | 2 | Chỉ C thêm dịch vụ |
| Dữ liệu nhất quán giữa các instance | 5 | 3 | 5 | B lệch tối đa bằng TTL giữa hai instance |
| Độ phức tạp code | 5 | 4 | 3 | B thêm cache-aside; C thêm client, xử lý lỗi kết nối |

## 5. Quyết định

**Phương án được chọn:** B, dù tổng điểm của A cao hơn B một điểm.

**Lý do chọn:**

- Tiêu chí quyết định không nằm trong bảng: tuần 11 cần chứng minh được chiến lược cache. A không có gì để chứng minh.
- So với A: dữ liệu cũ tối đa 10 phút là chấp nhận được với phòng ban, chức danh; đổi lại giảm truy vấn lặp mà không thêm hạ tầng.
- So với C: C chỉ hơn ở nhất quán và giảm tải, đổi lại thêm dịch vụ trả phí; ở tải nhỏ không đáng.

**Chi tiết:** chỉ cache dữ liệu tham chiếu ít đổi. Hệ thống không cache số dư phép, quyền truy cập và dữ liệu nhạy cảm.

## 6. Hệ quả

**Tích cực:**

- Giảm truy vấn lặp cho dữ liệu tham chiếu mà không thêm thành phần.
- Các quyết định sau giữ không Redis: cache vai trò trong bộ nhớ nếu cần ([ADR-18](ADR-18-authorization.md)), trợ lý không thêm cache ([ADR-16](ADR-16-policy-assistant.md)).

**Tiêu cực và đánh đổi:**

- Hai instance có thể lệch nhau tối đa 10 phút sau khi HR sửa phòng ban.
- Rate limit, nếu đặt trong bộ nhớ, tính riêng từng instance.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Người dùng thấy tên phòng ban cũ sau khi HR sửa | Trung bình | Thấp | TTL 10 phút; instance nhận lệnh sửa xóa cache ngay |
| Cache nhầm dữ liệu nhạy cảm, số dư, quyền | Thấp | Cao | Quy tắc không cache các loại này; review PR |
| Cần dùng chung trạng thái giữa instance (session, rate limit) | Trung bình | Trung bình | Điều kiện xem lại |

## 8. Tiêu chí nghiệm thu

- Gọi danh sách phòng ban 100 lần liên tiếp chỉ tạo 1 truy vấn database trong 10 phút.
- Sau khi sửa phòng ban thì instance đó trả dữ liệu mới ngay.

## 9. Khi nào xem lại

- Cần session dùng chung hoặc rate limit dùng chung.
- Database CPU > 60% khi load test.
