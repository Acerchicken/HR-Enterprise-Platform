# UC5 – Kho tài liệu chính sách: yêu cầu và tiêu chí chấp nhận

> Người làm cần đọc file này trước khi mở nhánh làm UC5. Luồng chi tiết nằm ở [spec.md](spec.md). Nguồn FR nằm ở [SRS mục 4.5](../../requirements/SRS.md#45-uc5--kho-tài-liệu-chính-sách-fr-5x).
> Quy tắc nằm ở [document-rules.md](../../business/document-rules.md), [ADR-13](../../architecture/adr/ADR-13-document-storage.md).
> Mỗi tiêu chí `AC-x.y.z` là một ca kiểm thử.

## 1. User story

| Mã | Là | Tôi muốn | Để | FR |
|---|---|---|---|---|
| US-5.1 | HR | Đăng tài liệu PDF, DOCX và chọn ai được xem | Đúng người thấy đúng chính sách | FR-5.1 |
| US-5.2 | Nhân viên | Xem và tải tài liệu áp dụng cho mình | Tự tra chính sách, không hỏi HR | FR-5.2 |
| US-5.3 | HR | Đăng bản mới mà vẫn giữ bản cũ | Nhân viên thấy bản mới nhất, vẫn tra lại được bản cũ | FR-5.3 |
| US-5.4 | HR | Ẩn tài liệu thay vì xóa | Gỡ tài liệu sai mà không mất lịch sử | FR-5.2 (DR-05) |
| US-5.5 | Nhân viên | Gõ vài chữ (có dấu hoặc không) để tìm tài liệu | Tự tìm chính sách nhanh, không phải lướt cả danh sách (use case "Employee self-service search" của đề bài) | FR-5.4 |

## 2. Tiêu chí chấp nhận

### FR-5.1 HR đăng tài liệu (M, đã có)

- **AC-5.1.1** Khi HR tạo tài liệu với tiêu đề, loại, ít nhất một phạm vi, file PDF hoặc DOCX từ 1 byte đến 20 MiB. Thì API trả
  tài liệu, phiên bản 1 ở trạng thái `PENDING` và URL tải lên hết hạn sau 10 phút; hệ thống ghi audit `DOCUMENT_CREATE`.
- **AC-5.1.2** Khi trình duyệt PUT file lên storage rồi gọi xác nhận. Thì phiên bản chuyển `READY` và hệ thống ghi audit `DOCUMENT_PUBLISH`; file
  không đi qua API.
- **AC-5.1.3** Khi vai trò khác HR tạo, sửa, ẩn tài liệu. Thì API trả 403.
- **AC-5.1.4** Khi thiếu tiêu đề, phạm vi rỗng, loại sai, đơn vị không tồn tại, file không phải PDF/DOCX hoặc quá 20 MiB. Thì
  API trả 400 kèm `fields` chỉ đúng ô lỗi.
- **AC-5.1.5** Khi HR xác nhận lúc chưa tải file. Thì API trả 400, và phiên bản vẫn ở `PENDING`.
- **AC-5.1.6** Khi file sai dung lượng khai báo hoặc nội dung không khớp đuôi (ZIP đổi đuôi `.pdf`). Thì phiên bản chuyển `REJECTED`,
  file bị xóa và API trả 400. Nếu xác nhận lại phiên bản đó thì API trả 409. Nếu xác nhận lại phiên bản đã `READY` thì API trả
  lại tài liệu và không đổi gì.
- **AC-5.1.7** Khi chưa cấu hình `STORAGE_BUCKET`. Thì các thao tác tạo, thêm phiên bản, xác nhận, tải xuống trả 503; danh sách, chi tiết
  vẫn trả 200; chức năng khác vẫn chạy.
- **AC-5.1.8** HR đăng tài liệu trên giao diện: HR chọn file, nhập metadata, thấy tiến độ tải lên, và lỗi hiện ở đúng ô.
- **AC-5.1.9** *(D3 chốt 22/11)* Khi HR chọn đơn vị `INACTIVE` làm phạm vi lúc tạo hoặc sửa. Thì API trả 400
  `fields.scope.departmentIds`. Phạm vi cũ trỏ tới đơn vị đã ngừng hoạt động vẫn được giữ.

### FR-5.2 Nhân viên xem, tải trong phạm vi (M, đã có)

- **AC-5.2.1** Giả sử tài liệu có phạm vi phòng ban P. Khi nhân viên thuộc phòng ban con của P mở danh sách. Thì nhân viên thấy tài liệu
  (DR-02).
- **AC-5.2.2** Giả sử tài liệu có hai phạm vi (phòng ban P, vai trò `MANAGER`). Khi người khớp một trong hai phạm vi mở. Thì người đó thấy tài liệu (phép
  OR).
- **AC-5.2.3** Khi người ngoài phạm vi gọi chi tiết hoặc tải theo ID. Thì API trả 404 giống hệt ID không tồn tại; danh sách không
  có tiêu đề hay số lượng của tài liệu đó (DR-08).
- **AC-5.2.4** Giả sử nhân viên vừa chuyển khỏi phòng ban P (điều chuyển đã có hiệu lực, UC2 FR-2.7). Khi nhân viên tải ngay tài liệu
  của P. Thì API trả 404 (DR-06). Nếu điều chuyển còn `SCHEDULED` thì quyền chưa đổi.
- **AC-5.2.8** Giả sử tài liệu chỉ có phạm vi vai trò `MANAGER`. Khi người là trưởng đơn vị nhưng không có cấp dưới trực tiếp
  mở. Thì API trả 404; khi người đó được gán cấp dưới trực tiếp thì request kế tiếp thấy tài liệu ([ADR-10](../../architecture/adr/ADR-10-manager-role-derived.md)).
- **AC-5.2.9** Khi tài khoản không gắn hồ sơ (chỉ có vai trò ADMIN hoặc HR, UC8) mở danh sách. Thì danh sách rỗng, kể cả với tài
  liệu có phạm vi vai trò của họ; trang quản lý của HR vẫn dùng được.
- **AC-5.2.5** Khi HR ẩn tài liệu. Thì mọi nhân viên nhận 404; HR vẫn thấy ở trang quản lý; sau khi khôi phục, nhân viên xem lại được (DR-05).
- **AC-5.2.6** Khi người dùng tải file. Thì API kiểm lại phạm vi rồi stream file; response không chứa link storage.
- **AC-5.2.7** Trang "Tra cứu tài liệu" hiện danh sách mới cập nhật trước; người dùng lọc theo loại, mở chi tiết và tải bản mới nhất.

### FR-5.4 Tìm tài liệu theo từ khóa (M, thêm 25/11/2026)

Phần này được thêm sau khi đối chiếu với yêu cầu môn học ([`defense/doi-chieu-yeu-cau-mon-hoc.md`](../../defense/doi-chieu-yeu-cau-mon-hoc.md)):
use case 6 của đề bài "Employee self-service search" cần nhân viên tự tìm được tài liệu; FR-6.2 bị bỏ ngày 22/11 nhưng UC5 chưa có
yêu cầu tìm kiếm.

- **AC-5.2.10** Giả sử có tài liệu "Quy chế nghỉ phép năm 2026" trong phạm vi của nhân viên. Khi nhân viên gõ "nghi phep",
  "nghỉ phép" hoặc "NGHI PHEP" ở trang "Tra cứu tài liệu". Thì tài liệu hiện trong kết quả (`GET /documents?q=`, tìm trong tiêu đề,
  không phân biệt hoa thường và dấu). Tài liệu khớp từ khóa nhưng ngoài phạm vi không hiện (DR-08). Nếu `q` dài hơn 100 ký tự thì API trả 400;
  `%`, `_` được hiểu đúng là ký tự thường. Trang quản lý của HR tìm theo cùng cách.

### FR-5.3 Phiên bản (S, đã có)

- **AC-5.3.1** Khi HR thêm phiên bản. Thì số phiên bản tăng 1, bản cũ giữ nguyên, và thao tác tải mặc định trả bản mới nhất (DR-04).
- **AC-5.3.2** Khi người dùng tải bản cũ qua `versions/{versionId}/download`. Thì người dùng nhận đúng nội dung bản cũ.
- **AC-5.3.3** Khi HR đổi phạm vi. Thì phạm vi mới áp dụng cho mọi phiên bản. Nếu sửa metadata với `version` cũ thì API trả 409.

### Event cho trợ lý (ADR-15, ADR-16, phục vụ UC6 FR-6.3; chưa có)

- **AC-5.4.1** Khi phiên bản thành `READY`. Thì có đúng một dòng `DocumentPublished` trong outbox (`leave.outbox`) cùng transaction,
  payload có phạm vi hiện tại của tài liệu (spec 13.2). Việc xác nhận lại bản đã `READY` không tạo event mới.
- **AC-5.4.2** Khi HR đổi tiêu đề, loại hoặc phạm vi. Thì outbox có `DocumentUpdated` mang cả bộ phạm vi mới; nếu `PATCH` không đổi gì thì
  không có event.
- **AC-5.4.3** Khi HR ẩn, khôi phục. Thì outbox có `DocumentHidden`, `DocumentRestored`; tìm kiếm của UC6 không trả tài liệu đã ẩn.
- **AC-5.4.4** Khi người vận hành chạy lệnh đồng bộ lần đầu. Thì mỗi tài liệu có bản `READY` được phát `DocumentPublished` (và
  `DocumentHidden` nếu đã ẩn), và việc chạy lại không tạo bản trùng ở index.

## 3. Yêu cầu phi chức năng liên quan

NFR-5.16 (mã hóa file khi lưu); NFR-5.19 (bucket chặn public); NFR-5.23 (kiểm loại file theo nội dung); NFR-3.4 (storage lỗi
không ảnh hưởng chức năng khác). Băng thông tải xuống qua API (đánh đổi của [ADR-13](../../architecture/adr/ADR-13-document-storage.md)) được đo trong load test tuần 11.

## 4. Việc còn lại

Lịch làm bám theo [kế hoạch hoàn thành từng chức năng](../../progress/ke-hoach-tong.md#7-kế-hoạch-hoàn-thành-từng-chức-năng-tuần-10--13).

| Việc | Tiêu chí | Người | Nhánh | Tuần |
|---|---|---|---|---|
| S3Mock trong docker-compose (thay MinIO) | AC-5.1.2 chạy được ở local | TV3 | `chore/minio-local` (đã merge #68) | 10 |
| Giao diện kho tài liệu (HR và nhân viên); `fields` cho lỗi 400; chặn đơn vị `INACTIVE` (D3) | AC-5.1.4, AC-5.1.8, AC-5.1.9, AC-5.2.7 | TV1 | Đã làm 22/11 | 11 |
| Event tài liệu qua outbox, lệnh đồng bộ lần đầu (D1) | AC-5.4.1 → AC-5.4.4 | TV1 | `feat/assistant-service` (bước đầu) | 12 |
| Bucket tài liệu, `STORAGE_*` cho staging; đổi SSE-S3 sang KMS, bỏ `GET`/`HEAD` khỏi CORS | AC-5.1.7 trên staging, NFR-5.16 | TV3 | `infra/documents-email` (đã merge #70); KMS và CORS sửa 2/12 (L1) | 10 (code), 13 (KMS, chờ apply) |
| Chạy ca kiểm thử UC5 trên staging | Mọi AC-5.x | TV4 | `docs/test-report-uc2-uc5-uc7` | 12 |
| Dọn phiên bản `PENDING` bỏ dở | – | – | – | Không làm, đánh đổi ghi ở [ADR-13](../../architecture/adr/ADR-13-document-storage.md) |
