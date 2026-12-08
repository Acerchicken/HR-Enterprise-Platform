# Business rules – kho tài liệu và tra cứu

> Đây là phụ lục của [BRD](BRD.md), chứa business rule của kho tài liệu và tra cứu. Mục lục bộ tài liệu nằm ở [`docs/README.md`](../README.md).

Tài liệu này chốt quy tắc nghiệp vụ cho kho tài liệu chính sách (UC5) và trợ lý chính sách (UC6) trong
[`BRD.md`](BRD.md), làm cơ sở cho TV1 triển khai và TV4 viết ca kiểm thử. Các quy tắc truy cập áp dụng đồng nhất cho
danh sách, chi tiết, xem trước, tải xuống và đoạn văn bản trợ lý dùng để trả lời.

**Thuật ngữ thống nhất:** "tài liệu" là một mục nghiệp vụ có tiêu đề, loại, phạm vi xem và một hoặc nhiều phiên bản
file. "Nhân viên đang làm việc" là người dùng đã đăng nhập, gắn với hồ sơ nhân viên chưa ở trạng thái `TERMINATED`.
"Phạm vi" là một tiêu chí cấp quyền được HR gắn vào tài liệu.

## Bảng business rule

| Mã | Quy tắc | Ví dụ |
|---|---|---|
| DR-01 | **Thông tin và file hợp lệ là bắt buộc.** Khi tạo tài liệu, HR phải cung cấp tiêu đề không rỗng, loại tài liệu từ danh mục dùng chung (ví dụ: Chính sách, Quy trình, Hướng dẫn, Biểu mẫu, Thông báo) và ít nhất một phạm vi xem ở DR-02. File mỗi phiên bản chỉ được là PDF hoặc DOCX, tối đa **20 MiB**; phần mở rộng và định dạng thực của file phải khớp. Không chấp nhận file thiếu/không rõ loại hoặc vượt giới hạn. | HR tạo tài liệu "Quy chế làm việc" loại Chính sách, phạm vi toàn công ty và tải lên file PDF 4 MiB: hợp lệ. File ZIP đổi tên thành `.pdf` hoặc file DOCX 21 MiB bị từ chối. |
| DR-02 | **Phạm vi xem xác định theo nhân viên và role hiện tại.** HR có thể chọn toàn công ty, một hay nhiều phòng ban, và/hoặc một hay nhiều role (`EMPLOYEE`, `MANAGER`, `HR`, `ADMIN`). Phạm vi phòng ban bao gồm chính phòng ban được chọn và mọi phòng ban con. Người dùng khớp bất kỳ phạm vi đã chọn nào đều được xem (phép cộng/OR); không yêu cầu đồng thời khớp cả phòng ban lẫn role. "Toàn công ty" cho phép mọi nhân viên đang làm việc, bất kể role. Không có quyền xem ngầm chỉ vì người dùng là người tải lên hoặc có quyền quản trị tài khoản. | Tài liệu gắn phòng ban Kỹ thuật và role HR được xem bởi nhân viên Kỹ thuật (kể cả phòng ban con) **hoặc** bất kỳ nhân viên HR nào; nhân viên Kinh doanh không thuộc hai nhóm thì không xem được. |
| DR-03 | **Chỉ HR quản lý nội dung kho.** Chỉ HR được tạo tài liệu, thêm phiên bản, sửa tiêu đề/loại/phạm vi, ẩn hoặc khôi phục tài liệu. Nhân viên đủ điều kiện theo DR-02 chỉ được xem, tìm kiếm và tải; không được sửa metadata, file hay phạm vi. Quyền quản lý không tự động cấp quyền đọc nội dung nếu HR không thuộc phạm vi xem. | Quản lý có role `MANAGER` nhưng tài liệu chỉ giới hạn cho HR không thể tải tài liệu đó; HR có quyền ẩn tài liệu nhưng không được xem nếu không khớp phạm vi. |
| DR-04 | **Phát hành phiên bản mới không ghi đè lịch sử.** HR đăng file mới như một phiên bản tiếp theo của cùng tài liệu; phiên bản đã phát hành không bị thay thế hoặc sửa nội dung. Mặc định danh sách, chi tiết và kết quả tìm kiếm dùng phiên bản mới nhất. Nhân viên hiện được cấp quyền xem tài liệu cũng được xem/tải các phiên bản cũ. Tiêu đề, loại và phạm vi là metadata của tài liệu, áp dụng cho tất cả phiên bản; khi HR đổi phạm vi, quyền trên toàn bộ lịch sử được tính lại theo phạm vi mới. | Tài liệu có phiên bản 1 và 2: nhân viên đủ phạm vi thấy phiên bản 2 mặc định và có thể tải phiên bản 1. Khi HR đổi phạm vi từ toàn công ty sang Kỹ thuật, nhân viên ngoài Kỹ thuật mất quyền với cả hai phiên bản. |
| DR-05 | **Gỡ tài liệu là ẩn, không xóa hẳn.** HR chỉ có thể ẩn tài liệu; việc này giữ metadata và mọi phiên bản để phục vụ lịch sử/audit, nhưng tài liệu bị loại khỏi danh sách, tìm kiếm, xem trước và tải xuống của tất cả người dùng. Chỉ HR được khôi phục tài liệu; khi khôi phục, hệ thống áp dụng lại phạm vi hiện tại trước khi cho phép truy cập. | HR ẩn một quy trình đã lỗi thời: nhân viên không còn thấy kết quả tìm kiếm hoặc dùng link cũ để tải; HR có thể khôi phục tài liệu nếu ẩn nhầm. |
| DR-06 | **Quyền theo phòng ban thay đổi ngay khi hồ sơ tổ chức đổi.** Mỗi lần kiểm tra quyền dùng phòng ban và role hiện tại, không dùng quyền đã lưu từ lần đăng nhập trước. Khi nhân viên chuyển khỏi phòng ban được cấp quyền, thao tác tiếp theo trên danh sách, tìm kiếm, xem trước hoặc yêu cầu tải phải bị từ chối ngay. Link tải đã cấp cũng phải bị vô hiệu hóa khi quyền bị thu hồi; không dùng presigned URL tải xuống hoặc link bearer khác mà không thể thu hồi tức thì. Luồng tải phải qua API proxy hoặc cơ chế cấp quyền tải có thể thu hồi; upload vẫn có thể dùng presigned URL trực tiếp. | Nhân viên chuyển từ Kỹ thuật sang Kinh doanh lúc 10:00; yêu cầu tìm kiếm, xem trước hoặc tải lúc 10:01 không trả tài liệu chỉ dành cho Kỹ thuật, dù họ vẫn đang đăng nhập. |
| DR-07 | **Tìm trong tiêu đề và nội dung, chỉ trên tài liệu người tìm được phép xem.** Tìm kiếm tài liệu theo từ khóa trong tiêu đề và nội dung file; có thể lọc theo loại. Kết quả xếp theo mức khớp: khớp chính xác tiêu đề, khớp một phần tiêu đề, rồi khớp nội dung; trong cùng mức, phiên bản mới cập nhật hơn đứng trước, sau đó sắp tiêu đề tăng dần. Danh sách tài liệu không qua truy vấn tìm kiếm mặc định xếp theo thời điểm cập nhật mới nhất. | Với từ khóa "nghỉ phép", tài liệu có tiêu đề chính xác đứng trước tài liệu chỉ nhắc cụm từ trong nội dung; hai kết quả cùng mức khớp được phân thứ tự theo ngày cập nhật. |
| DR-08 | **Không để lộ tài liệu ngoài phạm vi, kể cả metadata.** Phải kiểm tra quyền trước khi trả bất kỳ thông tin nào về tài liệu. Tài liệu không được phép xem không xuất hiện trong kết quả/danh sách; tiêu đề, loại, số lượng, snippet, gợi ý tự động, facet lọc, phiên bản, tên file và link tải cũng không được tiết lộ. Truy cập trực tiếp bằng ID/link không hợp lệ hoặc ngoài phạm vi phải bị từ chối theo cách không xác nhận tài liệu có tồn tại hay không. | Người ngoài phạm vi tìm "kỷ luật" nhận kết quả rỗng; hệ thống không hiển thị tên tài liệu, số kết quả bị ẩn hay trích đoạn nội dung. Đoán đúng ID của tài liệu cũng không giúp xem hoặc tải file. |

## Đối chiếu với hiện thực hiện tại

Mục này được cập nhật khi kiểm chéo UC5 ngày 22/11/2026.

- DR-01 → DR-06, DR-08 đã thực thi ở `backend/src/modules/document` (PR #64): tải lên bằng presigned URL PUT, tải xuống qua
  API và lọc phạm vi trong câu SQL ([ADR-13](../architecture/adr/ADR-13-document-storage.md)). Kiến trúc hệ thống đã sửa theo
  [ADR-13](../architecture/adr/ADR-13-document-storage.md). DR-07 (tìm kiếm theo từ khóa) được bỏ khỏi UC6 ngày 22/11/2026 (UC6 thu gọn còn trợ lý; trợ lý truy hồi đoạn văn bản theo
  [ADR-16](../architecture/adr/ADR-16-policy-assistant.md), vẫn chỉ trên tài liệu người hỏi được xem, DR-02, DR-08). Ngày
  26/11/2026, DR-07 được **làm lại một phần** ở UC5 (FR-5.4, `feat/document-search`): nhân viên tìm theo từ khóa **trong tiêu đề**, không
  phân biệt hoa thường và dấu, lọc theo loại, chỉ trên tài liệu trong phạm vi. Phần tìm **trong nội dung file** và thứ tự
  "khớp tiêu đề trước, khớp nội dung sau" của DR-07 vẫn chưa làm; nội dung file chỉ dùng cho trợ lý.
- "Phòng ban" trong DR-02, DR-06 là **đơn vị** mọi loại (Công ty, Trung tâm, Phòng, Nhóm) theo
  [ADR-14](../architecture/adr/ADR-14-org-unit-types.md); "gồm phòng ban con" là mọi đơn vị con cháu.
- Role `MANAGER` trong DR-02 là người **có cấp dưới trực tiếp** ([ADR-10](../architecture/adr/ADR-10-manager-role-derived.md), tính lại mỗi request), không phải trưởng, phó đơn vị
  (UC2 FR-2.9). Nếu trưởng đơn vị không có cấp dưới trực tiếp thì người đó không khớp phạm vi `MANAGER`.
- "Xem trước" ở DR-05, DR-06, DR-08 không làm ở version 1; người dùng chỉ tải về (`Content-Disposition: attachment`). Nếu thêm sau thì
  chức năng này đi cùng đường tải qua API và kiểm quyền như tải xuống.
- Đã chốt 22/11 ([UC5 spec mục 13.4](../features/UC5-document-repository/spec.md#134-điểm-cần-quyết)): phạm vi chỉ nhận đơn vị
  `ACTIVE`; không có phạm vi theo trưởng, phó đơn vị; không gửi email khi có tài liệu mới hoặc bản mới.
