# ADR-13 – Kho tài liệu: tải lên trực tiếp, tải xuống qua API, lọc phạm vi trong truy vấn

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 12/11/2026 |
| Thời điểm | Tuần 10 (9/11 – 16/11/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Phần mềm |
| ADR liên quan | [ADR-00](ADR-00-managed-services.md), [ADR-12](ADR-12-cloud-provider.md) |
| Nguồn gốc | Mục quyết định trong [tuần 10](../../progress/tuan-10/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả, rủi ro và tiêu chí nghiệm thu rút từ nội dung quyết định (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

UC5 cần lưu file PDF/DOCX tối đa 20 MiB, nhiều phiên bản, phạm vi xem theo toàn công ty, phòng ban (gồm phòng ban con) và vai trò
(`document-rules.md` DR-01 → DR-08). Hai quy tắc khó nhất:

- DR-06: mất quyền là không tải được ngay, kể cả bằng link đã cấp.
- DR-08: không lộ tài liệu ngoài phạm vi, kể cả tiêu đề hay số lượng.

Câu hỏi cần quyết định: file đi giữa trình duyệt, API và object storage theo đường nào ở mỗi chiều, và lọc phạm vi ở đâu.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Object storage managed kiểu S3 (MinIO local, S3 staging) ([ADR-00](ADR-00-managed-services.md), [ADR-12](ADR-12-cloud-provider.md)).
- API chạy ít instance nhỏ ([ADR-06](ADR-06-availability-50-rps.md)); không nên giữ file 20 MiB trong bộ nhớ khi tải lên (FR-5.1).
- Phân quyền theo dữ liệu ở API ([ADR-18](ADR-18-authorization.md) ghi lại sau).

**Yếu tố quyết định:**

1. Thu hồi quyền tải có hiệu lực ngay (DR-06).
2. Tải lên không chiếm băng thông, bộ nhớ của API.
3. Độ phức tạp.

## 3. Các phương án

### A. File đi qua API cả hai chiều

- **Ưu điểm:**
  - API kiểm quyền và kiểm nội dung ở mỗi lần đi qua; đáp ứng DR-06.
  - Một đường duy nhất, dễ hiểu, dễ debug.
- **Nhược điểm:**
  - Tải lên 20 MiB đi qua API: chiếm băng thông, bộ nhớ, thời gian request của API, trái FR-5.1.
  - Giới hạn kích thước request của proxy, load balancer phải nới ra.

### B. Tải lên bằng presigned URL PUT; tải xuống qua API (API đọc từ storage và stream về)

- **Ưu điểm:**
  - Tải lên đi thẳng tới storage; API chỉ ký URL và kiểm sau khi xong.
  - Tải xuống luôn qua API nên kiểm quyền ở mỗi lần gọi; không có link nào sống lâu hơn quyền (DR-06).
  - Kiểm được định dạng thực (magic number) trước khi cho tài liệu hiện ra.
- **Nhược điểm:**
  - Hai đường khác nhau cho hai chiều; thêm bước `confirm`.
  - Tải xuống vẫn tốn băng thông API.
  - Phiên bản bỏ dở ở `PENDING` để lại file rác cần dọn.

### C. Presigned URL cả hai chiều

- **Ưu điểm:**
  - API không chạm vào file ở cả hai chiều; nhẹ nhất cho API.
  - Tải xuống nhanh, có thể đi qua CDN.
- **Nhược điểm:**
  - Link tải đã phát còn dùng được tới khi hết hạn, kể cả khi người đó vừa mất quyền: trái DR-06.
  - Link có thể bị chuyển cho người khác trong thời gian còn hạn.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Đáp ứng DR-06 (thu hồi quyền tải ngay) | 5 | 5 | 1 | A, B tải xuống qua API, kiểm quyền mỗi lần; C phát link sống tới khi hết hạn |
| Tải lên không chiếm băng thông, bộ nhớ của API (FR-5.1) | 2 | 5 | 5 | B, C tải lên thẳng storage |
| Độ phức tạp | 4 | 3 | 4 | B có hai đường và bước `confirm` |
| **Tổng** | **11** | **13** | **10** | |

## 5. Quyết định

**Phương án được chọn:** B.

**Lý do chọn:**

- C bị loại vì trái DR-06, một yêu cầu bảo mật, không phải yêu cầu hiệu năng.
- A đạt DR-06 nhưng đẩy file lớn qua API ở chiều tải lên, nơi không cần.
- B lấy phần tốt của mỗi bên: chiều tải lên không cần kiểm quyền liên tục (HR vừa được kiểm khi ký URL) nên đi thẳng storage;
  chiều tải xuống cần kiểm mỗi lần nên đi qua API.

**Chi tiết:**

- Tải lên: HR khai báo tên file, loại, dung lượng → API kiểm DR-01 và ký URL PUT 10 phút; trình duyệt PUT thẳng lên storage
  (MinIO/S3); HR gọi `confirm`, API kiểm file đã có, đúng dung lượng, đúng định dạng thực (magic number) rồi mới cho phiên bản
  thành `READY`. Nếu sai thì API xóa file và phiên bản chuyển thành `REJECTED`.
- Tải xuống: `GET /documents/{id}/download` kiểm quyền ở mỗi lần gọi rồi stream từ storage; không phát link tải.
- Phạm vi xem được tính lại ở mỗi request từ phòng ban hiện tại (kèm phòng ban cha) và vai trò hiện tại; lọc bằng điều kiện SQL ngay
  trong truy vấn danh sách, nên phân trang và số lượng không lộ tài liệu ngoài phạm vi. Nếu ngoài phạm vi thì API trả 404 như khi không tồn tại.
- Tìm kiếm (`feat/document-search`) dùng full-text PostgreSQL trên cùng điều kiện phạm vi, không thêm dịch vụ search riêng.

## 6. Hệ quả

**Tích cực:**

- Mất quyền là không tải được ngay; không có link nào để lộ.
- Danh sách, phân trang, tổng số không lộ tài liệu ngoài phạm vi.
- File sai định dạng không bao giờ thành `READY`.
- Cùng điều kiện phạm vi được dùng lại cho trợ lý ([ADR-15](ADR-15-service-extraction.md), [ADR-16](ADR-16-policy-assistant.md)).

**Tiêu cực và đánh đổi:**

- Tải xuống tốn băng thông API (file ≤ 20 MiB, lượng tải thấp).
- Thêm bước `confirm` sau khi upload.
- Phiên bản `PENDING` bỏ dở cần dọn định kỳ (chưa làm).

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| File độc hại đổi đuôi thành PDF | Trung bình | Trung bình | Kiểm magic number ở `confirm`; sai thì xóa file, `REJECTED` |
| File rác của phiên bản `PENDING` tích tụ | Trung bình | Thấp | Job dọn định kỳ (chưa làm) |
| Tải xuống đồng thời làm chậm API | Thấp | Trung bình | Stream thay vì đọc cả file vào bộ nhớ; điều kiện xem lại theo load test |
| Lộ sự tồn tại của tài liệu qua mã lỗi | Thấp | Trung bình | Ngoài phạm vi trả 404 như không tồn tại |

## 8. Tiêu chí nghiệm thu

- Người dùng mất phạm vi (đổi đơn vị, đổi vai trò) gọi lại `download` thì nhận 404 ngay ở lần gọi kế tiếp (DR-06).
- Danh sách và tổng số của người ngoài phạm vi không chứa tài liệu đó (DR-08).
- File sai định dạng thực khi `confirm` bị xóa và phiên bản ở `REJECTED`.

## 9. Khi nào xem lại

- Việc tải xuống làm API chậm rõ rệt khi load test tuần 11.
- Cần file lớn hơn 20 MiB.
