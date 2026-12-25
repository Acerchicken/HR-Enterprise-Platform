# UC7 – Lịch sử thao tác (audit log)

| Mục | Nội dung |
|---|---|
| Mục tiêu kinh doanh | MT-3 (100% lượt đọc, sửa dữ liệu nhạy cảm và lượt duyệt có audit) |
| Tác nhân chính | HR, ADMIN (tra cứu) |
| Tác nhân phụ, hệ thống ngoài | Các module Employee, Organization, Leave, Document, Identity và worker đồng bộ IdP (ghi audit); database (chặn sửa, xóa) |
| Yêu cầu ([SRS mục 4.7](../../requirements/SRS.md#47-uc7--lịch-sử-thao-tác-fr-7x)) | FR-7.1 → FR-7.3 |
| Quy tắc | [ADR-09](../../architecture/adr/ADR-09-append-only-audit.md), [ADR-08](../../architecture/adr/ADR-08-field-encryption.md), [ADR-18](../../architecture/adr/ADR-18-authorization.md), [BR-13, BR-14](../../business/leave-rules.md), [quy tắc toàn vẹn tổ chức mục 3, 4](../../business/org-integrity-rules.md) |
| Mức ưu tiên | M |
| Trạng thái | Đã code (`feat/audit-ui`, 23/11): ghi audit ở mọi module, API tra cứu, trang `/audit`. Còn audit đăng nhập (AC-7.4.1) |
| Phiên bản | 1.2 – 23/11/2026 (1.2: code `feat/audit-ui`, mục 12, 13 thành hiện trạng; 1.1: kiểm chéo với code UC1 → UC5, UC8, [ADR-14](../../architecture/adr/ADR-14-org-unit-types.md), [ADR-15](../../architecture/adr/ADR-15-service-extraction.md), [ADR-17](../../architecture/adr/ADR-17-authentication.md), [ADR-18](../../architecture/adr/ADR-18-authorization.md), schema, SRS; bảng thao tác đủ theo code; chốt thời gian lưu 5 năm; thêm 12, 13.2, 13.3; Duong chốt D1 → D3 theo đề xuất ngày 23/11) |

## 1. Mô tả ngắn

Mọi thao tác quan trọng được hệ thống tự ghi vào audit log. Audit ghi cùng giao dịch với thao tác nên không có thao tác nào
thành công mà thiếu log. Audit chỉ được thêm mới, và database chặn mọi lệnh sửa, xóa. HR và ADMIN tra cứu audit theo đối tượng,
người thực hiện và khoảng thời gian, để trả lời câu hỏi "ai đã làm gì, lúc nào". UC7 gồm hai phần: phần ghi (tự động) và phần
tra cứu (người dùng).

Audit còn là nguồn dữ liệu của **nhật ký thay đổi hồ sơ** UC1 (FR-1.11, `GET /employees/{id}/history`): API đó đọc audit của
một hồ sơ, chỉ lấy các thao tác về hồ sơ và áp quyền của UC1 (chủ hồ sơ, HR). Đó không phải đường tra cứu audit chung, nên quyền
của UC7 không áp cho API đó.

## 2. Tác nhân và quyền

| Tác nhân | Được làm gì | Giới hạn theo dữ liệu |
|---|---|---|
| HR | Tra cứu audit | Không sửa, không xóa |
| ADMIN | Tra cứu audit | Như HR, **trừ** audit đơn nghỉ và số dư phép (`leave_request`, `leave_balance`): API lọc bỏ khi người gọi không có `HR` (D1, chốt 23/11) |
| Nhân viên, quản lý | Không truy cập `GET /audit-logs` | Chủ hồ sơ vẫn xem nhật ký hồ sơ của mình qua UC1 FR-1.11 |
| Hệ thống (các module) | Ghi audit qua `AuditService.record(entry, manager)` trong cùng giao dịch | Không ghi giá trị nhạy cảm, lý do sức khỏe, ghi chú tự do của đơn |
| Worker, lệnh quản trị | `identity-sync` và `npm run grant-admin` ghi thẳng bằng SQL `INSERT` (không qua `AuditService`), `actor_id` để `NULL` | Chỉ `INSERT`, không có `ip`, `traceId` |

**Các thao tác được ghi (FR-7.1)** được đối chiếu với code ngày 22/11/2026. Cột "Đối tượng" là giá trị `entity_type`, cũng là giá trị
của bộ lọc `entity`.

| Module | Đối tượng (`entityType`), `entityId` | Hành động (`action`) | Khi nào, `changedFields` |
|---|---|---|---|
| Employee | `employee`, id hồ sơ | `CREATE`, `UPDATE` | Tạo, sửa hồ sơ. Trường tổ chức (`departmentId`, `positionId`, `managerId`, `status`, `hireDate`) ghi giá trị cũ và mới; trường cá nhân và nhạy cảm chỉ ghi tên, giá trị `***` ([quy tắc toàn vẹn mục 3](../../business/org-integrity-rules.md#3-nội-dung-audit-theo-nhóm-trường)) |
| Employee | `employee` | `VIEW_SENSITIVE` | HR xem CCCD, số tài khoản, lương; chủ hồ sơ bấm mắt xem lương, tài khoản của mình; HR xem giá trị nhạy cảm của yêu cầu cập nhật. `changedFields`: `fields`, `section` |
| Employee | `employee` | `PROFILE_CHANGE_SUBMIT`, `PROFILE_CHANGE_CANCEL`, `PROFILE_CHANGE_APPROVE`, `PROFILE_CHANGE_REJECT` | Yêu cầu cập nhật hồ sơ (UC1 FR-1.9). Ghi mục, mã yêu cầu, thao tác, tên trường; **không** có giá trị, lý do từ chối |
| Employee | `employee` | `PROFILE_ITEM_CREATE`, `PROFILE_ITEM_UPDATE`, `PROFILE_ITEM_DELETE` | HR sửa thẳng dòng của mục (hợp đồng, lương…) |
| Employee | `employee` | `PROFILE_FILE_UPLOAD`, `PROFILE_FILE_DELETE`, `PROFILE_FILE_DOWNLOAD` | File hồ sơ: mã file, mục, loại, dung lượng, SHA-256; **không** có tên file gốc. Tải xuống chỉ ghi khi HR tải file của người khác |
| Employee (UC2) | `employee` | `TRANSFER_SCHEDULE`, `TRANSFER_CANCEL`, `TRANSFER`, `TRANSFER_FAIL` | Điều chuyển có ngày hiệu lực (FR-2.7): lên lịch, hủy, áp dụng (giá trị cũ, mới của phòng, chức danh, quản lý; mã lý do), job áp dụng lỗi (`actor_id` NULL) |
| Organization (UC2) | `department`, id đơn vị | `CREATE`, `UPDATE` | Tạo, sửa, ngừng hoạt động đơn vị; đổi trưởng, phó; job gỡ trưởng, phó khi nghỉ việc hoặc điều chuyển (`reason`: `HEAD_TRANSFERRED`, `DEPUTY_TRANSFERRED`) |
| Organization (UC2) | `position`, id chức danh | `CREATE`, `UPDATE` | Danh mục chức danh (FR-2.6) |
| Leave (UC3, UC4) | `leave_request`, id đơn | `LEAVE_SUBMIT` | Gửi đơn, kể cả tạo hộ (`onBehalfOf`). Ghi loại phép, ngày, số ngày |
| Leave | `leave_request` | `LEAVE_APPROVE`, `LEAVE_REJECT`, `LEAVE_HR_APPROVE`, `LEAVE_HR_REJECT`, `LEAVE_CANCEL`, `LEAVE_CANCEL_REQUEST`, `LEAVE_CANCEL_APPROVED`, `LEAVE_CANCEL_REQUEST_REJECT`, `LEAVE_COMPLETE`, `LEAVE_SYSTEM_CANCEL` | Mọi bước của đơn. Ghi trạng thái trước và sau, số ngày; hủy do nghỉ việc có `reason: TERMINATED`. **Không** ghi lý do và ghi chú tự do (BR-14) |
| Leave | `leave_request` | `LEAVE_RECALCULATE` | HR tính lại số ngày khi lịch nghỉ lễ đổi (BR-19) |
| Leave | `leave_request` | `VIEW_LEAVE_REASON` | HR đọc lý do đơn nghỉ ốm, thai sản (BR-14). Chỉ ghi `field: reason` |
| Leave | `leave_balance`, id **nhân viên** | `LEAVE_BALANCE_ADJUST`, `LEAVE_BALANCE_OVERDRAWN` | HR chỉnh mức nền, hạn mức (FR-3.8, BR-18), không ghi ghi chú; hệ thống ghi khi số dư tính lại nhỏ hơn đã dùng cộng đang chờ |
| Leave | `holiday`, ngày `YYYY-MM-DD` | `HOLIDAY_CREATE`, `HOLIDAY_DELETE` | Lịch nghỉ lễ |
| Leave | `approval_delegation`, id phân công | `DELEGATION_CREATE`, `DELEGATION_END` | Người duyệt thay (BR-06) |
| Document (UC5) | `document`, id tài liệu | `DOCUMENT_CREATE`, `DOCUMENT_PUBLISH`, `DOCUMENT_UPDATE`, `DOCUMENT_HIDE`, `DOCUMENT_RESTORE` | Quản lý kho tài liệu. Tải xuống không ghi audit ([UC5 spec 9.2](../UC5-document-repository/spec.md)) |
| Identity (UC8) | `user_account`, id tài khoản | `ACCOUNT_INVITE`, `ACCOUNT_SYNC_FAILED` | HR gửi lại lời mời; worker đồng bộ IdP lỗi (`actor_id` NULL) |
| Identity (UC8) | `role_assignment`, id tài khoản | `ROLE_GRANT`, `ROLE_REVOKE` | ADMIN cấp, thu hồi `HR`, `ADMIN` (FR-8.7); nghỉ việc tự thu hồi. Ghi vai trò và **lý do** ADMIN nhập (ngoại lệ có chủ ý của quy tắc "không ghi chữ tự do": lý do cấp quyền là bằng chứng cần giữ, không phải dữ liệu cá nhân) |

Các thao tác chưa được ghi gồm: đăng nhập thành công, thất bại, bị khóa (AC-7.4.1, NFR-5.10, theo [ADR-17](../../architecture/adr/ADR-17-authentication.md) mục 6); HR đổi cấu hình loại phép
(`LEAVE_TYPE_UPDATE`, chưa có màn hình, UC4 spec 12).

Việc ADMIN đổi, kiểm tra cấu hình trợ lý được ghi từ `feat/assistant-config` với `entityType` `assistant_config` và hành động `ASSISTANT_CONFIG_UPDATE`,
`ASSISTANT_CONFIG_TEST`; bản ghi có nhà cung cấp, model, 4 ký tự cuối của khóa, nhưng không có khóa ([UC6 spec](../UC6-policy-assistant/spec.md)).

Mỗi bản ghi có:
- người thực hiện (`actor_id` là id **hồ sơ nhân viên**, không phải id tài khoản; `NULL` với job, worker);
- hành động;
- loại và ID đối tượng;
- thời điểm;
- `traceId` và IP của request (AC-7.1.4; job, worker không có);
- danh sách trường đã đổi.

## 3. Điều kiện

- **Điều kiện trước:** HR hoặc ADMIN đã đăng nhập.
- **Kích hoạt:**
  - Phần ghi: bất kỳ thao tác nào trong bảng trên.
  - Phần tra cứu: HR, ADMIN mở trang "Lịch sử thao tác".
- **Điều kiện sau khi thành công:** tra cứu không thay đổi dữ liệu và không tự ghi audit.
- **Điều kiện sau khi thất bại:** nếu thao tác nghiệp vụ lỗi thì audit cũng không được ghi (cùng giao dịch). Với thao tác chỉ đọc
  (`VIEW_SENSITIVE`, `VIEW_LEAVE_REASON`, `PROFILE_FILE_DOWNLOAD`), nếu ghi audit lỗi thì request cũng lỗi và API không trả dữ liệu.

## 4. Luồng chính: HR tra cứu ai đã xem lương của một nhân viên

| Bước | Tác nhân | Hệ thống |
|---|---|---|
| 1 | HR mở "Lịch sử thao tác", chọn đối tượng "Nhân viên", chọn người, chọn khoảng thời gian | |
| 2 | Bấm Tìm | Gọi `GET /audit-logs?entity=employee&entityId=…&from=…&to=…&page=&size=` |
| 3 | | Kiểm vai trò HR hoặc ADMIN; lọc theo điều kiện; mới nhất trước; phân trang |
| 4 | Xem danh sách: lúc nào, ai, hành động gì (ví dụ `VIEW_SENSITIVE`), `traceId` | Trả danh sách |
| 5 | Lấy `traceId` để đối chiếu log hệ thống nếu cần | |

**Giao diện và sơ đồ luồng**

Người đọc có thể chạy từng bước ở [f2](flows/flows.html#f2), [g1](flows/flows.html#g1) (mở `flows.html` bằng trình duyệt để xem).

*Màn hình: lịch sử thao tác /audit*

![lịch sử thao tác /audit](mockups/uc7-audit.png)

*Sơ đồ f2: tra cứu ai đã làm gì (luồng chính, A1, A2, A4)*

![tra cứu ai đã làm gì (luồng chính, A1, A2, A4)](flows/uc7-f2.png)

*Sơ đồ g1: ai thấy audit nào (D1)*

![ai thấy audit nào (D1)](flows/uc7-g1.png)

## 5. Luồng thay thế

- **A1 (bước 1), tìm theo người thực hiện:** HR lọc `actor` để xem một người đã làm những gì.
- **A2 (bước 1), tìm theo đơn nghỉ:** HR chọn `entity = leave_request` và ID đơn để xem toàn bộ các bước của một đơn. Bộ lọc
  `entity = employee` **không** trả các bước của đơn nghỉ của nhân viên đó (đối tượng khác).
- **A3, phần ghi khi thao tác thất bại:** giao dịch bị hủy, nên không có bản ghi audit và không có thay đổi dữ liệu.
- **A4 (bước 1), chỉ lọc theo thời gian:** HR không chọn đối tượng, người; truy vấn dùng chỉ mục BRIN `ix_audit_at` để đạt NFR-2.4 (mục 13.3, D2).

**Minh họa luồng thay thế: A3 và phần ghi**

Người đọc có thể chạy từng bước ở [f1](flows/flows.html#f1), [f3](flows/flows.html#f3) (mở `flows.html` bằng trình duyệt để xem).

*Sơ đồ f1: ghi audit cùng giao dịch (FR-7.1, A3)*

![ghi audit cùng giao dịch (FR-7.1, A3)](flows/uc7-f1.png)

*Sơ đồ f3: chặn sửa, xóa audit (FR-7.2, E3)*

![chặn sửa, xóa audit (FR-7.2, E3)](flows/uc7-f3.png)

## 6. Ngoại lệ

Ngoại lệ chung của mọi API không được lặp lại ở đây ([error-codes.md](../../development/error-codes.md#lỗi-chung)): 401 chưa đăng nhập hoặc token hết hạn; 403 tài khoản đã nghỉ việc (UC8 E4); 400 khi gửi trường lạ (chống gán hàng loạt) hoặc ID không phải UUID; 413 body quá 64 KiB; 500 kèm `traceId`. Cách rà ngoại lệ nằm ở [README mục "Rà ngoại lệ"](../README.md#rà-ngoại-lệ).

| Mã | Tình huống | Hệ thống phản hồi |
|---|---|---|
| E1 | Nhân viên, quản lý gọi `GET /audit-logs` | 403 `FORBIDDEN` |
| E2 | Ngày sai định dạng, `actor` không phải UUID | 400 `BAD_REQUEST` |
| E3 | Bất kỳ ai, kể cả ứng dụng, chạy UPDATE hoặc DELETE trên bảng audit | Database trigger chặn, giao dịch lỗi (FR-7.2) |
| E4 | `size` lớn hơn 100 hoặc nhỏ hơn 1, `page` nhỏ hơn 1 | 400 `BAD_REQUEST` |

### 6.1 Ngoại lệ bổ sung (rà 24/11/2026)

Phần này được rà theo các nhóm ở [README](../README.md#rà-ngoại-lệ). Cột "Code" là hiện trạng: **Có** nghĩa là đã đối chiếu code hoặc thiết kế đã chốt; **Cần kiểm** nghĩa là chưa đối chiếu và test phải xác nhận; **Chưa đạt** nghĩa là code chưa làm đúng (mục 12); **Đề xuất** nghĩa là TV2 cần chốt nghiệp vụ.

| Mã | Nhóm | Tình huống | Hệ thống phản hồi | Code |
|---|---|---|---|---|
| E5 | Dữ liệu vào | `from` sau `to` | 400 `BAD_REQUEST` | Có (kiểm trong controller, e2e) |
| E6 | Hiệu năng | Chỉ lọc theo thời gian với khoảng dài hơn 366 ngày (tính cả hai đầu) | 400 `BAD_REQUEST`, yêu cầu thu hẹp khoảng hoặc thêm bộ lọc actor/đối tượng; khoảng dài hơn vẫn được phép nếu có actor hoặc entity/entityId cụ thể | Có (e2e) |
| E7 | Hiệu năng | `page × size` vượt 10.000 (phân trang quá sâu) | 400 `BAD_REQUEST`, yêu cầu thu hẹp bộ lọc; đúng 10.000 vẫn được phép | Có (e2e) |
| E8 | Bảo mật | `changedFields`, `entityId` có chữ dạng HTML | Giao diện hiển thị dạng chữ | Có |
| E9 | Hệ thống ngoài | Worker ghi audit khi database mất kết nối | Message chưa xác nhận, queue giao lại; không mất audit, không ghi trùng (`processed_event`) | Cần kiểm |
| E10 | Bảo mật | `TRUNCATE` bảng audit bằng tài khoản ứng dụng | Bị từ chối: trigger theo câu lệnh `trg_audit_no_truncate` (migration `ExceptionGuards`). Chủ bảng vẫn tắt được trigger (seed `--reset` ở dev làm vậy); tách quyền database trên staging còn ở [staging-readiness L3](../../cloud/staging-readiness.md#6-lệch-so-với-yêu-cầu-không-chặn-demo) | Có (trigger, e2e); tách quyền: chưa |

## 7. Quy tắc áp dụng

- [ADR-09](../../architecture/adr/ADR-09-append-only-audit.md): audit là append-only, trigger chặn sửa, xóa, và audit được ghi cùng giao dịch.
- [ADR-08](../../architecture/adr/ADR-08-field-encryption.md): audit ghi tên trường nhạy cảm, không ghi giá trị.
- **BR-13 (đã chốt):** hệ thống giữ mỗi bản ghi audit **5 năm** kể từ lúc ghi, có legal hold (TV2 chốt ở
  [quy tắc toàn vẹn tổ chức mục 4](../../business/org-integrity-rules.md#4-thời-gian-lưu-audit); SRS NFR-6.3 đã sửa theo). Khi hết
  hạn, bản ghi chỉ được archive bất biến hoặc hủy bằng quy trình có phê duyệt, không dùng quyền xóa của ứng dụng. Hiện chưa có quy trình đó.
- BR-14: hệ thống không đưa lý do sức khỏe, ghi chú tự do của đơn vào audit; ADMIN không được thấy lý do qua audit.
- NFR-5.18: hệ thống không được lộ dữ liệu nhạy cảm qua kênh phụ. Loại phép (`leaveType`) trong audit đơn nghỉ là thông tin sức khỏe gián tiếp
  (ốm, thai sản), nên ADMIN không thấy audit đơn nghỉ, số dư phép (D1).

## 8. Dữ liệu vào

| Trường | Bắt buộc | Kiểm tra |
|---|---|---|
| `entity` | Không | Một trong `employee`, `department`, `position`, `leave_request`, `leave_balance`, `holiday`, `approval_delegation`, `document`, `user_account`, `role_assignment` (so khớp chính xác; giá trị khác hiện trả rỗng, đề xuất trả 400 ở mục 13.2) |
| `entityId` | Không | ID đối tượng (với `leave_balance` là id nhân viên, với `holiday` là ngày) |
| `actor` | Không | UUID hồ sơ nhân viên của người thực hiện (không phải ID tài khoản) |
| `from`, `to` | Không | Ngày `YYYY-MM-DD` hoặc ngày giờ ISO 8601. Cả hai tính cả mốc theo giờ Việt Nam: `from=2026-11-01` bắt đầu 00:00 ngày 1/11 giờ Việt Nam, `to=2026-11-01` lấy hết ngày 1/11 |
| `action` | Không | Một hoặc nhiều hành động trong bảng mục 2 (D3); giá trị lạ trả 400 |
| `page`, `size` | Không | `page` ≥ 1; `size` 1 → 100, mặc định 20 |

## 9. Giao diện và API

| Luồng | Màn hình | API |
|---|---|---|
| Tra cứu | `/audit` (ô "Lịch sử thao tác" ở trang chủ của HR, ADMIN; link từ hồ sơ và chi tiết đơn của HR) | `GET /audit-logs` |
| Ghi | Không có màn hình | `AuditService.record` gọi trong cùng giao dịch của từng module |

Response hiện tại có dạng `{ items, page, size, total }`, trong đó mỗi item có `id`, `actorId`, `action`, `entityType`, `entityId`,
`changedFields`, `ip`, `traceId`, `at`, `actorName`. `docs/openapi.yaml` đã có tham số và danh sách `entity`, `action`, nhưng chưa mô tả
response và mã lỗi (mã lỗi chung cho mọi API nằm ở error-codes.md).

### 9.1 Bản vẽ giao diện

Bản vẽ dùng để duyệt bố cục trước khi code (15/11/2026), cùng phong cách với bản vẽ UC1 ở
[giao diện chung mục 10](../frontend.md#10-bản-vẽ-giao-diện). Nguồn nằm ở [`mockups.html`](../mockups/mockups.html), và dữ liệu là người
mẫu. Các ô vàng là ghi chú cho người đọc. Chỗ nào bản vẽ khác phần chữ trong spec thì phần chữ là đúng.

**Lịch sử thao tác `/audit`: bộ lọc theo API, bảng mới nhất trước, mở dòng xem trường đã đổi**

![Trang lịch sử thao tác](mockups/uc7-audit.png)

Những chỗ bản vẽ khác trang đã code (trang làm theo spec):
- Dòng `LEAVE_SUBMIT` "Đơn nghỉ 3c8e…" không được hiện khi đang lọc đối tượng "Nhân viên" (luồng A2).
- Nhãn vai trò "HR" cạnh tên người thực hiện bị bỏ, vì audit không lưu vai trò lúc thao tác (mục 13.2).
- Ô "Tìm đồng nghiệp…" trên nav bar thuộc UC2 ([AC-2.1.6 → AC-2.1.9](../UC2-organization/requirements.md#fr-21-danh-bạ-m-đã-có)), không thuộc UC7.

### 9.2 Sơ đồ luồng

Người đọc bấm "Chạy" trong [`flows/flows.html`](flows/flows.html) để xem từng bước (tải về hoặc mở từ repo đã clone). Ảnh PNG nằm cùng thư mục và được
xuất lại bằng `flows/render.js` (Playwright) hoặc `flows/render.ps1` (Edge, Windows).

| Luồng | Sơ đồ |
|---|---|
| Ghi audit cùng giao dịch (FR-7.1, A3) | [uc7-f1.png](flows/uc7-f1.png) |
| HR, ADMIN tra cứu (luồng chính, A1, A2, A4, E1, E2, E4, D1 → D3) | [uc7-f2.png](flows/uc7-f2.png) |
| Chặn sửa, xóa audit (FR-7.2, E3, NFR-5.14) | [uc7-f3.png](flows/uc7-f3.png) |
| Ai thấy audit nào (mục 2, D1) | [uc7-g1.png](flows/uc7-g1.png) |

## 10. Yêu cầu phi chức năng liên quan

- NFR-6.1 → NFR-6.4: audit đủ, không sửa được, lưu 5 năm, `traceId`.
- NFR-2.4: tra cứu theo đối tượng hoặc thời gian p95 < 1 s với 3 năm dữ liệu (~3,75 triệu bản ghi).
- NFR-5.10: ghi đăng nhập (chưa có) và cấp, thu hồi vai trò (đã có qua UC8 FR-8.7).
- NFR-5.14: tài khoản database của ứng dụng không được sửa, xóa, `TRUNCATE` bảng audit.

## 11. Kiểm thử

Chiến lược, test đã có, bảng phủ tiêu chí và ca còn thiếu nằm ở [test.md](test.md). Cách triển khai nằm ở [deploy.md](deploy.md).

## 12. Hiện trạng và việc còn lại

| Nội dung | Trạng thái | Việc còn lại |
|---|---|---|
| Ghi audit cùng giao dịch, chặn sửa xóa | Đã có ở mọi module trong bảng mục 2 | – |
| API tra cứu | Đã có: `actorName`, lọc `action` (D3), ADMIN không thấy audit đơn nghỉ, số dư (D1), `entity`, `action` sai trả 400 | – |
| Màn hình tra cứu | Đã có: `frontend/src/pages/AuditPage.tsx`, bộ lọc nằm trên URL | – |
| `traceId`, IP trong audit | Đã có ở mọi module: middleware lưu `traceId`, IP vào request context (`common/request-context.ts`), `AuditService.record` tự lấy khi module không truyền | – |
| `employeeCode` trong audit | Đã sửa: chỉ ghi tên, giá trị `***` ([quy tắc toàn vẹn mục 3](../../business/org-integrity-rules.md#3-nội-dung-audit-theo-nhóm-trường)). Bản ghi cũ vẫn giữ giá trị (append-only) | – |
| `from`, `to` theo giờ Việt Nam | Đã sửa (`audit-period.ts`) | – |
| Tra cứu chỉ theo thời gian (NFR-2.4) | Có chỉ mục BRIN `ix_audit_at` (migration `AuditTimeIndex`) | Đo với 3,75 triệu bản ghi (TV4) |
| Audit đăng nhập | Chưa có | TV3, `infra/idp-auth-events`, tuần 13 (AC-7.4.1) |
| Audit cấp, thu hồi vai trò | Đã có (UC8 `feat/uc8-role-admin`) | – (AC-7.4.2) |
| Thời gian lưu | Đã chốt 5 năm (BR-13) | Quy trình archive, legal hold trước production (ngoài MVP) |
| Giới hạn truy vấn audit rộng (E6, E7) | Đã có (nhánh `fix/exceptions-chua-dat`) | 366 ngày khi chỉ lọc thời gian; `page × size` ≤ 10.000 |
| Ngoại lệ bổ sung mục 6.1 (E5 → E10) | Rà 24/11/2026, TV2 chốt E6/E7 ngày 25/11 | E5, E6, E7, E10 đã có (nhánh `fix/exceptions-chua-dat`; E10 còn tách quyền database trên staging); cần kiểm: E9. TV4 viết test cho cả bảng |

## 13. Thiết kế màn hình tra cứu và quyết định

### 13.1 Màn hình tra cứu

> Đã code ở `feat/audit-ui` (23/11/2026).

- **Route** là `/audit`, chỉ hiện trong menu với HR, ADMIN.
- **Bộ lọc:** loại đối tượng (danh sách ở mục 8, hiện tên tiếng Việt), đối tượng cụ thể (với nhân viên là ô tìm theo danh bạ;
  loại khác nhập ID), người thực hiện (ô tìm theo danh bạ, gửi UUID hồ sơ), hành động (chọn nhiều, nhóm theo module, D3), từ ngày, đến ngày
  (tính cả hai ngày).
- **Bảng:** thời điểm (giờ Việt Nam), người thực hiện (tên, "Hệ thống" khi `actorId` NULL), hành động, đối tượng (link tới hồ
  sơ, đơn, tài liệu nếu người xem có quyền), `traceId` (nút sao chép), nút mở `changedFields`.
- **Mở nhanh:** trang hồ sơ nhân viên và trang chi tiết đơn của HR có link "Lịch sử thao tác" mở `/audit` với bộ lọc điền sẵn.
- Trang không có nút sửa, xóa. Trang cũng không có chức năng xuất file, để audit không trở thành đường lộ dữ liệu (BR-14).

### 13.2 Thay đổi API đi kèm (đã code)

Thay đổi không đổi đường dẫn và không phá client cũ.

- Mỗi item thêm `actorName` (tên hồ sơ, `null` với hệ thống), cùng cách UC1 `history` đang làm (một truy vấn `IN` theo trang).
  API không thêm vai trò vì audit không lưu vai trò lúc thao tác.
- `entity` ngoài danh sách mục 8 trả 400 thay vì rỗng, để lỗi gõ không bị hiểu là "không có ai làm gì".
- `from`, `to` nhận `YYYY-MM-DD` là ngày theo giờ Việt Nam (`Asia/Ho_Chi_Minh`); API cộng `to` thêm một ngày rồi so sánh bằng `<`.
- API cho lọc `action` (một hoặc nhiều giá trị, D3).
- Nếu người gọi chỉ có `ADMIN` (không có `HR`), truy vấn luôn thêm `entity_type NOT IN ('leave_request', 'leave_balance')`; khi lọc
  `entity=leave_request` hoặc `leave_balance`, API trả rỗng (D1). Dropdown đối tượng của ADMIN không có hai loại này.
- Migration mới tạo chỉ mục `CREATE INDEX ix_audit_at ON audit.audit_log USING brin (at)` (D2).

### 13.3 Quyết định đã chốt (Duong, 23/11/2026, theo đề xuất)

| Mã | Câu hỏi | Chốt | Lý do |
|---|---|---|---|
| D1 | ADMIN có được thấy audit đơn nghỉ, số dư phép (`leave_request`, `leave_balance`) không? Audit có `leaveType` (`SICK`, `MATERNITY`), số ngày | **Không.** API lọc bỏ hai loại đối tượng này với người chỉ có `ADMIN`; HR thấy đủ | BR-14, NFR-5.18 cấm lộ loại phép ốm, thai sản qua kênh phụ (email đã che); ADMIN là vai trò kỹ thuật, không xử lý đơn (authorization.md). ADMIN vẫn thấy `VIEW_SENSITIVE` của HR để giám sát HR |
| D2 | Thêm chỉ mục cho tra cứu chỉ theo thời gian? | **Có**, migration mới `CREATE INDEX ix_audit_at ON audit.audit_log USING brin (at)` | Hai chỉ mục hiện có đều bắt đầu bằng `entity_type` hoặc `actor_id`; lọc chỉ theo ngày phải quét cả bảng 3,75 triệu dòng, khó đạt NFR-2.4. BRIN nhỏ, hợp bảng chỉ thêm theo thời gian |
| D3 | Có lọc theo hành động không? ([frontend.md 10.8](../frontend.md#108-bản-vẽ-uc2--uc7) đang ghi "chưa lọc") | **Có**, chọn nhiều hành động, nhóm theo module | Đã có gần 45 hành động; câu hỏi thường gặp là "ai đã xem lương" (`VIEW_SENSITIVE`) hay "ai cấp quyền" (`ROLE_GRANT`) trên toàn hệ thống. Chi phí nhỏ, không cần chỉ mục mới nếu đã có D2 |
