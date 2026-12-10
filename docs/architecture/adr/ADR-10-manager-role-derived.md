# ADR-10 – Role MANAGER suy ra từ sơ đồ tổ chức

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 26/10/2026 |
| Thời điểm | Tuần 7 (19/10 – 26/10/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Phần mềm |
| ADR liên quan | [ADR-04](ADR-04-tech-stack.md) |
| Nguồn gốc | Mục quyết định trong [tuần 7](../../progress/tuan-07/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Ghi chú các điểm [ADR-18](ADR-18-authorization.md) làm rõ sau này. Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

Khoảng 150 quản lý. Người làm quản lý thay đổi theo sơ đồ tổ chức (bổ nhiệm, điều chuyển, nghỉ việc). Quyền duyệt đơn phải khớp
với quan hệ quản lý thật: nếu vai trò "quản lý" lệch với sơ đồ, người không còn là quản lý vẫn duyệt được, hoặc quản lý mới
không duyệt được.

Câu hỏi cần quyết định: vai trò MANAGER được gán thế nào.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Đăng nhập qua IdP OIDC (Keycloak local, managed trên cloud) ([ADR-04](ADR-04-tech-stack.md)).
- Quyền duyệt từng đơn theo quản lý trực tiếp (BR-05).
- Quy mô 2.000 nhân viên.

**Yếu tố quyết định:**

1. Luôn khớp sơ đồ tổ chức.
2. Ít công quản trị.
3. Dễ hiểu, dễ kiểm tra.
4. Hiệu năng.

## 3. Các phương án

### A. Gán tay trong Keycloak

Admin gán role manager cho từng người.

- **Ưu điểm:**
  - Vai trò nằm sẵn trong token; API không tra thêm.
  - Dùng chức năng có sẵn của IdP.
- **Nhược điểm:**
  - Mỗi lần bổ nhiệm, điều chuyển là một thao tác tay trên IdP; quên là lệch.
  - Vai trò trong token chỉ đổi khi token mới được cấp.
  - Không có audit trong ứng dụng; Keycloak và IdP trên cloud là hai nơi cấu hình khác nhau.

### B. Gán trong bảng `role_assignment`

HR gán role trong hệ thống.

- **Ưu điểm:**
  - Gán trong ứng dụng, có audit.
  - Không phụ thuộc IdP.
- **Nhược điểm:**
  - Vẫn là thao tác tay song song với việc sửa sơ đồ tổ chức; HR sửa quản lý trực tiếp mà quên gán role là lệch.
  - Thêm một truy vấn mỗi request.

### C. Suy ra khi đăng nhập

Ai có nhân viên trực thuộc thì có role MANAGER.

- **Ưu điểm:**
  - Luôn khớp sơ đồ tổ chức: HR đổi quản lý trực tiếp là vai trò đổi theo.
  - Không có thao tác quản trị nào cho MANAGER.
  - Không có trạng thái thứ hai để lệch.
- **Nhược điểm:**
  - Thêm một truy vấn kiểm tra cấp dưới trực tiếp.
  - Không gán MANAGER cho người chưa có cấp dưới (ví dụ quản lý mới chưa có nhân viên).
  - Không diễn tả được ủy quyền duyệt thay.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Luôn khớp với sơ đồ tổ chức | 1 | 2 | 5 | A, B là thao tác tay riêng; C suy từ chính quan hệ quản lý |
| Công quản trị | 1 | 2 | 5 | A làm trên IdP; B làm trong ứng dụng; C không có |
| Dễ hiểu, dễ kiểm tra | 4 | 4 | 4 | Cả ba đều có quy tắc rõ |
| Hiệu năng (truy vấn thêm mỗi request) | 5 | 4 | 3 | A đọc từ token; B, C thêm truy vấn |

## 5. Quyết định

**Phương án được chọn:** C. Role HR và ADMIN vẫn gán rõ ràng (Keycloak hoặc `role_assignment`), không suy ra.

**Lý do chọn:**

- Yếu tố quan trọng nhất là khớp sơ đồ tổ chức, vì đó là điều kiện để quyền duyệt đúng. Chỉ C đạt được mà không dựa vào trí nhớ
  của người quản trị.
- C chỉ thua ở hiệu năng, và chi phí đó nhỏ (một truy vấn có index).
- HR, ADMIN không suy ra được từ dữ liệu nào nên vẫn gán tay.

## 6. Hệ quả

**Tích cực:**

- Điều chuyển, bổ nhiệm chỉ cần sửa quản lý trực tiếp; không có bước gán quyền nào khác.
- Cây đơn vị và trưởng đơn vị ([ADR-14](ADR-14-org-unit-types.md)) không đổi cách tính MANAGER.

**Tiêu cực và đánh đổi:**

- Mỗi request tốn thêm một truy vấn kiểm tra nhân viên trực thuộc (có index `manager_id`, dưới 1 ms ở 2,000 nhân viên).
- Role MANAGER chỉ cho biết "là quản lý"; quyền duyệt từng đơn vẫn kiểm tra "là quản lý trực tiếp của người tạo đơn".
- Về sau [ADR-18](ADR-18-authorization.md) làm rõ: MANAGER suy ra ở mỗi request (không chỉ khi đăng nhập), HR và ADMIN chỉ lấy từ database của
  ứng dụng, role `manager` trên Keycloak và Cognito bị bỏ.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Quản lý nghỉ phép, không ai duyệt thay | Trung bình | Trung bình | Điều kiện xem lại đã được kích hoạt: module Leave có bảng người duyệt thay `leave.approval_delegation` |
| Có role `manager` cấp tay còn sót trên IdP | Trung bình | Trung bình | [ADR-18](ADR-18-authorization.md) bỏ role này và không đọc vai trò từ token |
| Quan hệ quản lý sai làm sai quyền duyệt | Thấp | Cao | Luật toàn vẹn sơ đồ tổ chức ([ADR-14](ADR-14-org-unit-types.md)); HR sửa được ngay |

## 8. Tiêu chí nghiệm thu

- Tài khoản `manager` có role MANAGER, `employee` thì không.
- Khi HR đổi quản lý của một nhân viên thì ở lần đăng nhập sau, role được cập nhật mà không phải sửa gì trong Keycloak.

## 9. Khi nào xem lại

- Cần quản lý ủy quyền (duyệt thay khi quản lý nghỉ): thêm bảng ủy quyền. (Đã làm ở module Leave: `leave.approval_delegation`; MANAGER vẫn suy ra như cũ.)
