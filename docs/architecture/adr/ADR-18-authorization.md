# ADR-18 – Phân quyền: RBAC ở controller, kiểm theo dữ liệu ở service, vai trò lấy từ database của ứng dụng

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** 18/11/2026 (PR #100; Duong chọn nguồn vai trò ngày 17/11/2026) |
| Ngày quyết định | Ngày merge PR |
| Thời điểm | Tuần 11 (16/11 – 22/11/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Phần mềm |
| ADR liên quan | [ADR-10](ADR-10-manager-role-derived.md), [ADR-08](ADR-08-field-encryption.md), [ADR-09](ADR-09-append-only-audit.md), [ADR-13](ADR-13-document-storage.md), [ADR-14](ADR-14-org-unit-types.md), [ADR-17](ADR-17-authentication.md) |
| Yêu cầu liên quan | NFR-5.10 → NFR-5.13, FR-8.x ([SRS](../../requirements/SRS.md)); threat model T-03, T-06 |

## Lịch sử thay đổi

- 17/11/2026: bản đề xuất đầu tiên. Hướng dẫn làm theo: [`docs/security/authorization.md`](../../security/authorization.md).
  Hợp đồng từng API vẫn là [ma trận phân quyền](../../security/access-control-matrix.md).
- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án (kể cả từng lựa chọn
  của nguồn vai trò), căn cứ chấm điểm, hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm, trạng thái hay quyết định con.

## 1. Bối cảnh

Xác thực (ai đang gọi) do identity provider lo theo [ADR-17](ADR-17-authentication.md). Phân quyền (người đó được làm gì, trên bản
ghi nào) chạy trong API. Code trên `dev` (17/11/2026) đã làm hai lớp nhưng chưa có quyết định nào ghi lại cách làm:

- `AuthGuard` toàn cục và `@Roles(...)` ở 25 chỗ trong controller.
- Hàm thuần kiểm theo dữ liệu: `employee-access.ts` (`viewLevel`, `forbiddenFields`), `document-rules.ts` (`canView`), điều kiện
  quản lý trực tiếp trong `LeaveService`.

Nhiều quy tắc nghiệp vụ không diễn tả được bằng vai trò: "quản lý chỉ duyệt đơn của cấp dưới trực tiếp" (BR-05), "nhân viên chỉ xem
hồ sơ của mình", "ADMIN không xem trường nhạy cảm" ([ADR-08](ADR-08-field-encryption.md)), "tài liệu theo phạm vi đơn vị" ([ADR-13](ADR-13-document-storage.md)). RBAC thuần không đủ.

Khi rà code, nhóm thấy thêm:

| # | Vấn đề | Ảnh hưởng |
|---|---|---|
| 1 | Vai trò lấy từ **hai nguồn**: claim của token (`realm_access.roles`, `cognito:groups`) và bảng `iam.role_assignment`; kết quả là hợp của hai bên | Không trả lời được "ai cấp HR cho người này, lúc nào" (T-03, T-06); hai nơi dễ lệch |
| 2 | Keycloak có realm role `manager`, Cognito có nhóm `manager` | Trái [ADR-10](ADR-10-manager-role-derived.md): MANAGER phải suy ra từ sơ đồ tổ chức, không cấp tay |
| 3 | `GET /employees/{id}/direct-reports`, `GET /departments/{id}/members` chỉ cần đăng nhập, không kiểm người gọi | Ai cũng liệt kê được cấp dưới, thành viên của bất kỳ ai (đúng với danh bạ, nhưng chưa có quyết định) |
| 4 | Cột `iam.role_assignment.scope_department_id` có nhưng không dùng | Thiết kế HR theo phạm vi bị bỏ dở |
| 5 | Chưa có màn hình, API cấp và thu hồi vai trò; chưa ghi audit | NFR-5.10 chưa đạt |

Hai câu hỏi cần quyết định: (1) quy tắc phân quyền được viết ở đâu và theo mô hình nào; (2) vai trò `HR`, `ADMIN` lấy từ đâu
(token hay database).

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Feature freeze 2/12/2026; một người code ([ADR-11](ADR-11-role-adjustment.md)); đã có 25 chỗ `@Roles(...)` và các hàm kiểm theo dữ liệu.
- MANAGER suy ra từ sơ đồ tổ chức, không cấp tay ([ADR-10](ADR-10-manager-role-derived.md)).
- Mọi thay đổi quyền phải có audit append-only ([ADR-09](ADR-09-append-only-audit.md), NFR-5.10).
- Quy mô 50 RPS ([ADR-06](ADR-06-availability-50-rps.md)); không Redis ([ADR-07](ADR-07-no-redis.md)).
- Giao diện không phải lớp bảo vệ: API phải tự kiểm đủ (NFR-5.12).

**Yếu tố quyết định:**

1. Diễn tả đủ quy tắc theo quan hệ và theo dữ liệu (BR-05, [ADR-08](ADR-08-field-encryption.md), [ADR-13](ADR-13-document-storage.md)).
2. Tái dùng code đã có, kịp thời hạn.
3. Kiểm thử được bằng unit test không cần hạ tầng.
4. Lọc danh sách trong SQL để phân trang đúng và không rò số lượng.
5. Không thêm độ trễ, chi phí mỗi request.
6. Trả lời được "ai cấp quyền này, lúc nào" (T-03, T-06).

## 3. Các phương án

### 3.1. Mô hình phân quyền

#### A. RBAC thuần

Mỗi vai trò một tập quyền; mọi quy tắc theo bản ghi bỏ hoặc gộp vào vai trò mới (ví dụ `MANAGER_OF_X`).

- **Ưu điểm:**
  - Đơn giản, dễ giải thích: nhìn vai trò là biết quyền.
  - Kiểm nhanh, chỉ so danh sách vai trò; không tra dữ liệu.
  - Đã có sẵn `AuthGuard` và `@Roles(...)`.
- **Nhược điểm:**
  - Không diễn tả được "quản lý chỉ duyệt đơn của cấp dưới trực tiếp", "nhân viên chỉ xem hồ sơ của mình", "tài liệu theo phạm vi
    đơn vị". Gộp vào vai trò (`MANAGER_OF_X`) làm số vai trò bùng nổ theo số người và đơn vị, và phải cập nhật mỗi khi sơ đồ tổ chức đổi.
  - Trái [ADR-10](ADR-10-manager-role-derived.md) (MANAGER sẽ thành vai trò cấp tay).
  - Phải bỏ các hàm kiểm theo dữ liệu đã viết và có test.

#### B. RBAC + kiểm theo dữ liệu bằng hàm thuần trong từng module

Giữ cách đang làm và viết thành quy ước: vai trò chặn ở controller; quan hệ (chủ bản ghi, quản lý trực tiếp, phạm vi đơn vị)
kiểm ở service bằng hàm thuần có unit test; danh sách lọc ngay trong truy vấn.

- **Ưu điểm:**
  - Diễn tả đủ mọi quy tắc hiện có bằng TypeScript, cạnh dữ liệu mà quy tắc cần (cây đơn vị, quan hệ quản lý).
  - Hàm thuần nhận `AuthUser` và bản ghi nên unit test không cần database hay dịch vụ ngoài.
  - Danh sách lọc trong cùng câu SQL, nên phân trang và tổng số đúng, không lấy hết rồi lọc.
  - Không thêm thành phần, không thêm lời gọi mạng; gần như không thêm việc vì code đã đi theo hướng này.
- **Nhược điểm:**
  - Chính sách nằm rải trong nhiều file `<module>-access.ts`, không có một nơi duy nhất để đọc toàn bộ.
  - Cùng một quy tắc phải viết hai lần: hàm thuần (một bản ghi) và điều kiện SQL (danh sách); hai bản có thể lệch.
  - Phụ thuộc kỷ luật: một endpoint mới quên gọi hàm kiểm là lỗ hổng. Phải dựa vào review, ma trận phân quyền và test.
  - Đổi quy tắc là đổi code và deploy.

#### C. Policy engine riêng

Viết chính sách bằng ngôn ngữ riêng: Casbin trong process, OPA chạy sidecar, hoặc Amazon Verified Permissions (Cedar).

- **Ưu điểm:**
  - Chính sách tách khỏi code, đọc ở một chỗ, dễ trình bày và kiểm toán.
  - Có công cụ kiểm thử, phân tích chính sách riêng (Cedar có kiểm chứng tĩnh).
  - Dùng chung được cho nhiều ứng dụng; đổi chính sách không cần sửa code nghiệp vụ.
- **Nhược điểm:**
  - Engine cần dữ liệu để quyết định (cây đơn vị, quan hệ quản lý, phạm vi tài liệu): phải nạp vào mỗi lần kiểm hoặc đồng bộ sang
    engine.
  - Lọc danh sách khó: engine trả có hoặc không cho từng bản ghi, không sinh điều kiện SQL; phân trang và tổng số dễ sai.
  - OPA sidecar, Verified Permissions thêm một lần gọi mạng mỗi request; Verified Permissions còn tính tiền theo số lần kiểm.
  - Nhóm phải học thêm một ngôn ngữ chính sách và viết lại các quy tắc đã có, không kịp trước freeze.

### 3.2. Nguồn vai trò `HR`, `ADMIN`

Các lựa chọn cho nguồn vai trò (Duong chọn ngày 17/11/2026):

| Lựa chọn | Ưu điểm | Nhược điểm |
|---|---|---|
| Claim trong token (nhóm Cognito, realm role Keycloak) | Không tra database; IdP dùng luôn để bắt MFA theo vai trò | Cấp quyền phải làm trên console IdP, không có audit trong ứng dụng; thu hồi chỉ có hiệu lực khi token hết hạn; hai IdP hai cách cấu hình |
| Hợp của token và database (cách code đang làm) | Không phải đổi code | Hai nguồn dễ lệch; không trả lời được ai cấp quyền (T-03, T-06); thu hồi ở một nơi chưa đủ |
| **Database của ứng dụng, đồng bộ sang IdP** (được chọn) | Một nguồn sự thật; cấp, thu hồi có audit trong cùng giao dịch; thu hồi có hiệu lực ngay ở request kế tiếp | Mỗi request tra database; nhóm trên IdP chậm vài giây so với database |

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số. Bảng này so sánh mô hình phân quyền (mục 3.1).

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Diễn tả đủ quy tắc nghiệp vụ (BR-05, [ADR-08](ADR-08-field-encryption.md), [ADR-13](ADR-13-document-storage.md)) | 1 | 5 | 5 | A không diễn tả được quan hệ, phạm vi; B và C đều diễn tả được |
| Công sức trước 2/12 với code đã có | 2 | 5 | 2 | B là viết thành quy ước cái đang có; A phải bỏ hàm kiểm theo dữ liệu; C phải viết lại bằng ngôn ngữ mới |
| Dễ kiểm thử (unit test không cần hạ tầng) | 4 | 5 | 3 | B là hàm thuần; A đơn giản nhưng không test được quy tắc theo dữ liệu; C cần engine hoặc sidecar khi test |
| Lọc danh sách ngay trong SQL (phân trang đúng, không rò số lượng) | 3 | 5 | 2 | B viết điều kiện SQL theo cùng quy tắc; C trả quyết định theo từng bản ghi |
| Độ trễ và chi phí mỗi request | 5 | 5 | 3 | A, B chạy trong process; C (OPA, Verified Permissions) thêm lời gọi mạng, có thể tính tiền |
| Tách chính sách khỏi code, dễ trình bày khi bảo vệ | 3 | 3 | 5 | C có file chính sách riêng; A, B dựa vào ma trận phân quyền làm bản tổng hợp |
| **Tổng điểm** | **18** | **28** | **20** | |

C hợp khi chính sách đổi thường xuyên hoặc nhiều ứng dụng dùng chung. Ở đây chỉ có một API, chính sách gắn chặt với dữ liệu (cây đơn vị,
quan hệ quản lý), và lọc danh sách phải nằm trong SQL. Verified Permissions còn tính tiền theo số lần kiểm và thêm một lần gọi mạng
cho mỗi request.

## 5. Quyết định

**Phương án được chọn:** B, nguồn vai trò là database của ứng dụng (Duong chọn 17/11/2026).

**Lý do chọn:**

- So với A: A không đáp ứng yếu tố quyết định số 1, vốn là lý do có quyết định này.
- So với C: C ngang B ở khả năng diễn tả và hơn B ở chỗ tách chính sách, nhưng thua ở lọc danh sách trong SQL, độ trễ và công sức.
  Lợi ích chính của C (chính sách dùng chung, đổi thường xuyên) không có ở dự án một API này.
- Nhược điểm lớn nhất của B (chính sách rải rác, dễ quên kiểm) được bù bằng quy ước tên file, `AuthGuard` mặc định từ chối và
  ma trận phân quyền có test cho từng dòng.

**Chi tiết (các quyết định con):**

1. **Bốn vai trò, hai loại.**
   - `EMPLOYEE`, `MANAGER` **suy ra** lúc mỗi request: có hồ sơ chưa nghỉ việc thì là `EMPLOYEE`; có cấp dưới trực tiếp thì là
     `MANAGER` ([ADR-10](ADR-10-manager-role-derived.md)). Không ai cấp tay.
   - `HR`, `ADMIN` **được cấp** và lưu ở `iam.role_assignment`.
2. **Nguồn chính là database của ứng dụng** (Duong chọn 17/11/2026).
   - API **không đọc vai trò từ claim của token nữa**; token chỉ dùng để biết là ai (`sub`, email).
   - ADMIN cấp và thu hồi `HR`, `ADMIN` trong ứng dụng; mỗi lần ghi audit `ROLE_GRANT`, `ROLE_REVOKE` trong cùng giao dịch
     ([ADR-09](ADR-09-append-only-audit.md)) và event `role.granted`, `role.revoked` vào outbox.
   - Consumer `identity-sync` ([ADR-17](ADR-17-authentication.md) mục 4) đồng bộ sang nhóm trên IdP (`AdminAddUserToGroup`, `AdminRemoveUserFromGroup`;
     Keycloak gán realm role). Nhóm trên IdP chỉ để IdP bắt MFA theo vai trò, không quyết định quyền.
   - Realm role và nhóm `manager` trên Keycloak, Cognito được bỏ.
   - Ràng buộc: không tự cấp, tự thu hồi vai trò của chính mình; luôn còn ít nhất một ADMIN đang hoạt động; ADMIN đầu tiên được tạo bằng
     seed hoặc lệnh `npm run grant-admin -- <email>` chạy tay một lần.
3. **Ba lớp kiểm, theo thứ tự:**
   - **Lớp 1, controller:** `AuthGuard` toàn cục (mặc định từ chối) và `@Roles(...)` cho thao tác chỉ một số vai trò được làm.
   - **Lớp 2, service:** hàm thuần trong file `<module>-access.ts` nhận `AuthUser` và bản ghi, trả quyết định. Mọi điều kiện
     theo chủ bản ghi, quan hệ quản lý, phạm vi đơn vị nằm ở đây.
   - **Lớp 3, truy vấn:** API danh sách lọc trong câu SQL theo cùng quy tắc, không lấy hết rồi lọc trong bộ nhớ.
4. **403 hay 404.** Nếu người gọi không có quyền trên một bản ghi mà họ không được biết là có tồn tại (hồ sơ người khác ở mức riêng tư, tài
   liệu ngoài phạm vi, file hồ sơ) thì trả **404**. Nếu người gọi biết bản ghi có tồn tại nhưng không được làm thao tác (duyệt đơn không phải của cấp dưới) thì API
   trả **403**. Quy tắc này được ghi rõ ở cột "Điều kiện" của ma trận.
5. **Danh bạ mở cho mọi nhân viên** ở mức danh bạ (tên, email, điện thoại công việc, đơn vị, chức danh, quản lý). Vì vậy
   `direct-reports` và `members` giữ mở nhưng chỉ trả trường mức danh bạ; ghi rõ vào ma trận thay vì để "hiện không kiểm".
6. **HR toàn công ty ở version 1.** Cột `scope_department_id` giữ lại, không dùng; HR theo phạm vi đơn vị là hướng mở rộng.
7. **Giao diện chỉ ẩn nút cho gọn**, không phải lớp bảo vệ. API vẫn kiểm đủ (NFR-5.12).

## 6. Hệ quả

**Tích cực:**

- Mọi quy tắc nghiệp vụ hiện có được diễn tả mà không thêm thành phần nào.
- Một nguồn vai trò duy nhất; trả lời được ai cấp, ai thu hồi, lúc nào nhờ audit `ROLE_GRANT`, `ROLE_REVOKE`.
- Thu hồi quyền có hiệu lực ngay ở request kế tiếp, không chờ token hết hạn.
- MANAGER đúng theo [ADR-10](ADR-10-manager-role-derived.md): ai có cấp dưới trực tiếp thì là quản lý, không ai cấp tay.

**Tiêu cực và đánh đổi:**

- Chính sách nằm rải trong code của từng module, không có một file chính sách duy nhất để đọc. Giảm thiểu: quy ước tên
  `<module>-access.ts`, ma trận phân quyền là bản tổng hợp, và mỗi dòng ma trận có test.
- Mỗi request tra database để lấy vai trò và quan hệ quản lý (2 truy vấn nhỏ có chỉ mục). Chi phí này chấp nhận được ở 50 RPS ([ADR-06](ADR-06-availability-50-rps.md)); nếu cần thì
  cache theo `userId` 30 giây ([ADR-07](ADR-07-no-redis.md) không dùng Redis, cache trong bộ nhớ là đủ).
- Thu hồi vai trò có hiệu lực ngay ở API (đọc database mỗi request); nhóm trên IdP chậm vài giây, chỉ ảnh hưởng việc IdP có hỏi
  MFA hay không.
- Một quy tắc viết hai lần (hàm thuần và điều kiện SQL). Giảm thiểu: e2e kiểm cả API chi tiết và API danh sách cho cùng một dòng
  ma trận.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Endpoint mới quên kiểm theo dữ liệu (IDOR) | Trung bình | Cao | `AuthGuard` mặc định từ chối; mỗi API có dòng trong ma trận và test; review theo [`authorization.md`](../../security/authorization.md) |
| Hàm thuần và điều kiện SQL của cùng quy tắc lệch nhau | Trung bình | Trung bình | e2e kiểm cả API chi tiết và danh sách |
| Khóa ADMIN cuối cùng, không ai cấp lại được quyền | Thấp | Cao | Chặn thu hồi ADMIN cuối cùng (409); lệnh `npm run grant-admin` chạy tay |
| Nhóm trên IdP lệch với database (đồng bộ lỗi) | Trung bình | Thấp | Nhóm IdP không quyết định quyền, chỉ ảnh hưởng việc hỏi MFA; consumer có thử lại và DLQ |
| Lộ sự tồn tại của bản ghi qua mã lỗi | Thấp | Trung bình | Quy tắc 403 hay 404 (quyết định con 4), ghi ở cột "Điều kiện" của ma trận |

## 8. Tiêu chí nghiệm thu

- `IdentityService.resolve` không đọc `token.roles`; test kiểm rằng token có nhóm `hr` nhưng database không có thì không có quyền HR.
- Keycloak và Cognito không còn `manager`.
- ADMIN cấp, thu hồi `HR`, `ADMIN` qua API; có audit `ROLE_GRANT`, `ROLE_REVOKE`; tự cấp cho mình bị 403; thu hồi ADMIN cuối cùng bị 409.
- Mọi dòng trong [ma trận phân quyền](../../security/access-control-matrix.md) có e2e hoặc ca kiểm thử bảo mật; không còn ghi chú
  "hiện không kiểm" mà không có quyết định.

## 9. Khi nào xem lại

- Khi cần HR theo phạm vi đơn vị, hoặc vai trò mới (kế toán, trưởng đơn vị có quyền riêng theo [ADR-14](ADR-14-org-unit-types.md)).
- Có thêm ứng dụng khác dùng chung chính sách: cân nhắc phương án C.
- Khi việc kiểm quyền chiếm hơn 10% thời gian xử lý request.
