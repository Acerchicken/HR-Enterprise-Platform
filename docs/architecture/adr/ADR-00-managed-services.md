# ADR-00 – Dùng managed services cho database, storage và identity

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 12/10/2026 |
| Thời điểm | Tuần 5 (5/10 – 12/10/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Hệ thống |
| ADR liên quan | [ADR-06](ADR-06-availability-50-rps.md), [ADR-12](ADR-12-cloud-provider.md) |
| Nguồn gốc | Mục quyết định trong [tuần 5](../../progress/tuan-05/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

Hệ thống cần ba thành phần lưu trữ và bảo mật nền: database quan hệ, object storage cho file (tài liệu, hồ sơ) và identity
provider cho đăng nhập. Ba thành phần này đều chứa dữ liệu nhân sự nhạy cảm và phải có backup, mã hóa, vá bảo mật.

Câu hỏi cần quyết định: nhóm tự cài và vận hành ba thành phần này, hay dùng dịch vụ managed của cloud.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Nhóm 4 người, 10 tuần, không có người vận hành chuyên trách.
- NFR: backup, mã hóa at rest, RPO ≤ 1 giờ, RTO ≤ 4 giờ.
- Ngân sách < 100 USD/tháng.

**Yếu tố quyết định:**

1. Đạt RPO, RTO mà không tự viết quy trình backup, khôi phục.
2. Ít công vận hành, để dồn sức vào nghiệp vụ.
3. Bảo mật nền (mã hóa, TLS, vá lỗi) có sẵn.
4. Chi phí trong ngân sách.
5. Không bị khóa chặt vào một nhà cung cấp.

## 3. Các phương án

### A. Tự cài trên VM

PostgreSQL, MinIO (object storage), Keycloak cài trên 1–2 máy ảo.

- **Ưu điểm:**
  - Toàn quyền cấu hình và phiên bản; giống hệt môi trường local chạy Docker.
  - Ít phụ thuộc nhà cung cấp: chuyển cloud là chuyển máy ảo.
  - Chi phí cố định thấp khi chỉ cần một, hai máy ảo nhỏ.
- **Nhược điểm:**
  - Nhóm tự lo backup, point-in-time recovery, kiểm thử khôi phục; khó chứng minh RPO ≤ 1 giờ.
  - Tự vá hệ điều hành, PostgreSQL, Keycloak; tự cấu hình TLS, mã hóa đĩa.
  - Một máy ảo hỏng là mất cả ba dịch vụ; muốn sẵn sàng cao phải tự dựng bản sao.
  - Ăn thời gian của nhóm 4 người không có người vận hành.

### B. Managed services

Managed PostgreSQL, object storage, managed identity provider của cloud.

- **Ưu điểm:**
  - Backup tự động và point-in-time recovery có sẵn, đáp ứng RPO, RTO bằng cấu hình.
  - Mã hóa at rest, TLS, vá bảo mật do nhà cung cấp lo.
  - Gần như không có công vận hành; nhóm dồn sức vào workflow, phân quyền, audit.
  - Thể hiện được kiến trúc cloud khi bảo vệ.
- **Nhược điểm:**
  - Phụ thuộc nhà cung cấp; một số tính năng riêng (cấu hình IdP, chính sách IAM) không mang sang cloud khác được.
  - Ít quyền tùy biến (phiên bản, extension, cấu hình IdP theo giới hạn của dịch vụ).
  - Chi phí cố định cao hơn máy ảo tự quản; chạy 24/7 chiếm phần lớn ngân sách.
  - Local (Docker) và cloud là hai cài đặt khác nhau, có thể lệch hành vi.

### C. Kết hợp

Managed database + object storage, tự chạy Keycloak trên VM.

- **Ưu điểm:**
  - Dữ liệu quan trọng nhất (database, file) có backup managed.
  - Keycloak giống hệt giữa local và cloud, tùy biến sâu.
- **Nhược điểm:**
  - Vẫn phải vận hành một máy ảo cho thành phần nhạy cảm nhất (đăng nhập): vá lỗi, backup database của Keycloak.
  - Keycloak ngừng là không ai đăng nhập được; nhóm phải tự giám sát.
  - Trả cả chi phí managed lẫn chi phí máy ảo.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Đáp ứng RPO ≤ 1 giờ, RTO ≤ 4 giờ (backup, point-in-time recovery) | 2 | 5 | 4 | B có PITR sẵn cho cả database; C có cho database nhưng Keycloak tự lo; A tự làm hết |
| Công vận hành của nhóm (vá lỗi, backup, giám sát) | 1 | 5 | 3 | A vận hành ba dịch vụ; C một dịch vụ; B không có |
| Bảo mật có sẵn (mã hóa at rest, TLS, vá bảo mật) | 2 | 5 | 4 | B có sẵn cho cả ba; C thiếu ở Keycloak |
| Chi phí hàng tháng trong ngân sách | 4 | 3 | 3 | A rẻ nhất về hạ tầng; B, C có chi phí cố định của dịch vụ managed |
| Mức phụ thuộc vào vendor (lock-in) | 5 | 2 | 3 | A chạy ở đâu cũng được; B gắn với dịch vụ của một cloud |

## 5. Quyết định

**Phương án được chọn:** B.

**Lý do chọn:**

- A rẻ và độc lập nhất nhưng thua ở đúng ba yếu tố quyết định đầu (RPO/RTO, công vận hành, bảo mật nền), vốn là rủi ro lớn nhất
  với nhóm không có người vận hành.
- C chỉ tiết kiệm phần identity nhưng giữ lại phần vận hành nhạy cảm nhất; lợi ích "giống local" không đủ bù.
- B thua ở chi phí và lock-in; lock-in được giảm bằng cách chỉ dùng chuẩn mở (mục 6). Nhóm dồn effort vào business logic
  (workflow, phân quyền, audit), là phần tạo ra giá trị và được chấm điểm.

## 6. Hệ quả

**Tích cực:**

- Backup, PITR, mã hóa, vá lỗi có sẵn; nhóm không phải viết quy trình vận hành.
- Các quyết định sau dựa trên nền này: identity managed ([ADR-17](ADR-17-authentication.md)), lưu tài liệu trên object storage ([ADR-13](ADR-13-document-storage.md)), chọn cloud ([ADR-12](ADR-12-cloud-provider.md)).

**Tiêu cực và đánh đổi:**

- Phụ thuộc vendor, ít quyền tùy biến, chi phí cố định cao hơn VM tự quản. Giảm thiểu lock-in bằng cách chỉ dùng chuẩn mở:
  OIDC cho đăng nhập, PostgreSQL cho database, API kiểu S3 cho object storage.
- Local chạy Keycloak, MinIO; cloud chạy dịch vụ managed. Một số khác biệt hành vi phải ghi lại và kiểm thử ở cả hai nơi (ví dụ
  khác biệt Keycloak và Cognito ở [ADR-17](ADR-17-authentication.md)).

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Chi phí managed vượt ngân sách | Trung bình | Trung bình | Chọn tier nhỏ nhất; tắt ngoài giờ demo; điều kiện xem lại chuyển sang C |
| Hành vi dịch vụ managed khác bản local | Trung bình | Trung bình | Chỉ dùng chuẩn mở; ca kiểm thử chạy trên cả local và staging |
| Khóa chặt vào tính năng riêng của một cloud | Trung bình | Thấp | Truy cập qua chuẩn mở và lớp driver (đổi bằng biến môi trường) |

## 8. Tiêu chí nghiệm thu

- Bật được backup tự động và khôi phục thử về một thời điểm trong quá khứ (point-in-time) trong vòng 4 giờ.
- Ứng dụng đổi từ môi trường local (PostgreSQL, Keycloak, MinIO chạy bằng Docker) sang dịch vụ managed chỉ bằng cách đổi biến môi trường, không sửa code.
- Chi phí ước tính cho cả 3 dịch vụ ở tier nhỏ nhất < 60 USD/tháng, chừa phần còn lại cho compute.

## 9. Khi nào xem lại

- Credit sinh viên không đủ cho managed database: chuyển sang phương án C cho môi trường staging.
