# UC2 – Thông tin tổ chức: yêu cầu và tiêu chí chấp nhận

> Người làm cần đọc file này trước khi mở nhánh làm UC2. Luồng chi tiết nằm ở [spec.md](spec.md). Nguồn FR nằm ở [SRS mục 4.2](../../requirements/SRS.md#42-uc2--thông-tin-tổ-chức-fr-2x).
> Mỗi tiêu chí `AC-x.y.z` là một ca kiểm thử. PR làm chức năng phải ghi mã AC đã làm trong mô tả PR.

## 1. User story

| Mã | Là | Tôi muốn | Để | FR |
|---|---|---|---|---|
| US-2.1 | Nhân viên | Tìm đồng nghiệp theo tên, email, mã, lọc theo phòng ban | Liên lạc đúng người | FR-2.1 |
| US-2.2 | Nhân viên | Xem cây tổ chức và thành viên từng phòng ban | Hiểu công ty tổ chức thế nào | FR-2.2 |
| US-2.3 | Nhân viên | Xem quản lý trực tiếp và cấp dưới của một người | Biết ai duyệt việc của ai | FR-2.3 |
| US-2.4 | HR, ADMIN | Tạo, sửa đơn vị (Công ty, Trung tâm, Phòng, Nhóm) | Cây tổ chức luôn đúng thực tế, đúng cấp | FR-2.4 |
| US-2.5 | HR | Mỗi nhân viên có đúng một quản lý trực tiếp, trừ CEO | Đơn nghỉ luôn có người duyệt | FR-2.5 |
| US-2.6 | HR | Quản lý danh mục chức danh và cấp bậc | Chức danh thống nhất, không gõ tự do mỗi người một kiểu | FR-2.6 |
| US-2.7 | HR | Điều chuyển nhân viên sang phòng ban, chức danh, quản lý mới từ một ngày hiệu lực | Đổi đúng ngày, không phải nhớ để sửa tay | FR-2.7 |
| US-2.8 | Nhân viên, quản lý, HR | Xem quá trình công tác: ở phòng nào, chức danh gì, ai quản lý, từ ngày nào | Hồ sơ có lịch sử thật (UC1 mục "Quá trình công tác") | FR-2.8 |
| US-2.9 | HR, nhân viên | Biết trưởng và phó của mỗi đơn vị (Tổng Giám đốc, Giám đốc trung tâm, trưởng phòng, trưởng nhóm) | Biết ai phụ trách đơn vị, ai thay khi trưởng vắng | FR-2.9 |
| US-2.10 | HR | Ngừng hoạt động một đơn vị bị giải thể, sáp nhập | Cây chỉ còn đơn vị đang hoạt động mà lịch sử công tác vẫn đúng | FR-2.10 |

## 2. Tiêu chí chấp nhận

### FR-2.1 Danh bạ (M, đã có)

- **AC-2.1.1** Khi người dùng tìm theo một phần tên, email hoặc mã. Thì API trả các nhân viên khớp, có phân trang.
- **AC-2.1.2** Giả sử nhân viên X đã `TERMINATED`. Khi người dùng tìm đúng tên X. Thì X không có trong kết quả.
- **AC-2.1.3** Khi người dùng lọc theo `dept` (UUID phòng ban). Thì API chỉ trả nhân viên thuộc phòng ban đó.
- **AC-2.1.5** Khi người dùng lọc theo một Trung tâm hoặc Phòng có đơn vị con. Thì API mặc định trả cả nhân viên của các đơn vị con
  (như phạm vi tài liệu UC5); nếu `includeChildren=false` thì API chỉ trả nhân viên của đơn vị đó.
- **AC-2.1.4** Khi client gửi `size` lớn hơn 100. Thì API trả 400.

Ô tìm đồng nghiệp trên nav bar ([giao diện chung 2.1](../frontend.md#21-nav-bar-thanh-trên-cùng-mọi-trang)) dùng lại tìm kiếm
này (đã có trong code, `SearchBox.tsx`).

- **AC-2.1.6** Khi người dùng gõ từ 2 ký tự vào ô trên nav bar và dừng 300 ms. Thì ô tìm kiếm gợi ý tối đa 5 đồng nghiệp; một lần gõ chỉ gọi
  `GET /employees?q=&size=5` một lần, không gọi API tài liệu (frontend AC-0.1.2).
- **AC-2.1.7** Khi người dùng nhấn Enter. Thì ứng dụng mở Danh bạ `/directory?q=` với từ khóa đó.
- **AC-2.1.8** Gợi ý tuân theo AC-2.1.1 → AC-2.1.4 (không có người đã nghỉ việc).
- **AC-2.1.9** Khi người dùng chọn một gợi ý. Thì ứng dụng mở thẻ xem nhanh người đó và chỉ gọi `GET /employees/{id}/summary`.

### FR-2.2 Cây tổ chức (M, đã có)

- **AC-2.2.1** Khi người dùng mở cây tổ chức. Thì cây có đúng một gốc và chứa mọi phòng ban, không cần nhập mã phòng ban (issue #21).
- **AC-2.2.3** Khi người dùng mở cây tổ chức. Thì gốc là đơn vị loại Công ty; mỗi đơn vị hiện loại (Trung tâm, Phòng, Nhóm) và
  trưởng đơn vị với đúng tên vai trò theo loại ([ADR-14](../../architecture/adr/ADR-14-org-unit-types.md)); đơn vị đã ngừng hoạt động không hiện.
- **AC-2.2.2** Khi người dùng mở danh sách thành viên một phòng ban. Thì người dùng chỉ thấy trường danh bạ của từng người.

### FR-2.3 Quản lý và cấp dưới (M, đã có)

- **AC-2.3.1** Khi người dùng xem một nhân viên. Thì người dùng thấy quản lý trực tiếp và danh sách cấp dưới trực tiếp đúng với dữ liệu.

### FR-2.4 Quản lý đơn vị (S)

- **AC-2.4.1** Khi HR hoặc ADMIN tạo phòng ban hợp lệ. Thì API trả 201 và hệ thống ghi audit `CREATE` với `entityType = department`.
- **AC-2.4.2** Khi HR đổi phòng ban cha thành chính nó hoặc một phòng ban con của nó. Thì API trả 400.
- **AC-2.4.3** Khi HR tạo phòng ban với mã đã tồn tại. Thì API trả 409.
- **AC-2.4.4** Khi nhân viên hoặc quản lý tạo, sửa phòng ban. Thì API trả 403.
- **AC-2.4.5** HR, ADMIN tạo và sửa phòng ban trên giao diện, và lỗi hiện ở đúng ô.
- **AC-2.4.6** Khi HR tạo phòng ban không có `parentId`, hoặc sửa `parentId` thành `null`. Thì API trả 400, và cây vẫn giữ
  đúng một gốc.
- **AC-2.4.7** Khi `headEmployeeId` không phải nhân viên đang làm việc. Thì API trả 400.
- **AC-2.4.8** Khi HR tạo hoặc sửa đơn vị sai luật loại cha, loại con ([ADR-14](../../architecture/adr/ADR-14-org-unit-types.md)): Trung tâm không thuộc Công ty; Phòng
  không thuộc Công ty hoặc Trung tâm; Nhóm không thuộc Phòng; tạo đơn vị Công ty thứ hai. Thì API trả 400. Nếu đổi loại một đơn vị
  làm đơn vị con của nó sai luật thì API cũng trả 400.
- **AC-2.4.9** Khi HR tạo Phòng Pháp chế thẳng dưới Công ty (không qua Trung tâm). Thì API trả 201.

### FR-2.5 Một quản lý trực tiếp, trừ CEO (M, đã có, PR #60)

- **AC-2.5.1** Khi HR tạo nhân viên không phải CEO mà thiếu quản lý trực tiếp, hoặc tạo CEO thứ hai. Thì API trả 400 (issue #22).
- **AC-2.5.2** Khi HR gán quản lý tạo thành vòng (A quản lý B, B quản lý A). Thì API trả 400.
- **AC-2.5.3** Khi HR gán quản lý đã `TERMINATED`, gán quản lý cho CEO, hoặc bỏ quản lý của nhân viên không phải CEO. Thì API trả 400.

### FR-2.6 Danh mục chức danh, cấp bậc (S)

- **AC-2.6.1** Khi HR tạo chức danh có mã (duy nhất, không sửa sau khi tạo), tên, cấp bậc 1–10. Thì API trả 201 và
  hệ thống ghi audit. Vai trò khác gọi thì API trả 403.
- **AC-2.6.2** Khi HR ngừng dùng một chức danh. Thì chức danh không còn trong danh sách chọn khi tạo, điều chuyển
  nhân viên; nhân viên đang giữ chức danh đó không bị đổi. Nếu xóa hẳn chức danh đang được dùng (hoặc có trong lịch sử) thì API trả 409.
- **AC-2.6.3** Chức danh `CEO` là chức danh hệ thống (FR-2.5 dựa vào nó). Khi HR ngừng dùng, xóa, hoặc đổi cấp bậc
  của `CEO`. Thì API trả 400. HR vẫn được đổi tên hiển thị (ví dụ "Tổng Giám đốc"), và thao tác có audit.

### FR-2.7 Điều chuyển có ngày hiệu lực (S)

- **AC-2.7.1** Khi HR điều chuyển nhân viên A sang phòng ban, chức danh, quản lý mới, hiệu lực hôm nay. Thì hồ sơ A
  đổi ngay; quá trình công tác có dòng cũ đóng ở hôm qua và dòng mới mở từ hôm nay; hệ thống ghi audit `TRANSFER`.
- **AC-2.7.2** Khi điều chuyển có hiệu lực từ ngày 1 tháng sau. Thì hồ sơ A chưa đổi; quá trình công tác có dòng "Sắp hiệu lực";
  job trong worker (5 phút một lần) áp dụng điều chuyển ngay sau 00:00 ngày đó (giờ Việt Nam); kiểm thử chấp nhận việc áp dụng xong trước 00:15. HR hủy được
  điều chuyển chưa hiệu lực.
- **AC-2.7.3** *(một phần: email cho quản lý mới làm cùng dịch vụ thông báo)* Giả sử A có đơn nghỉ `SUBMITTED`. Khi điều chuyển có hiệu lực và A đổi quản lý. Thì đơn chuyển sang
  danh sách chờ của quản lý mới, quản lý cũ không duyệt được nữa (UC4 AC-4.2.6); quản lý mới nhận email chung.
- **AC-2.7.4** Khi điều chuyển vi phạm FR-2.5 (quản lý đã nghỉ việc, tạo vòng, bỏ quản lý của người không phải
  CEO) hoặc hiệu lực trước ngày vào làm. Thì API trả 400. Ngày hiệu lực ở quá khứ chỉ được lùi tối đa 30 ngày (ghi lại điều chuyển làm muộn).
- **AC-2.7.5** Giả sử A đang là trưởng phòng X. Khi HR điều chuyển A sang phòng khác. Thì HR phải chọn trưởng phòng mới
  cho X hoặc để trống có chủ ý; không để X trỏ tới người không còn trong phòng.
- **AC-2.7.6** Giả sử A còn cấp dưới trực tiếp đang làm việc. Khi HR điều chuyển A. Thì form liệt kê từng cấp dưới
  và HR phải chọn cho mỗi người (chọn hàng loạt được): **giữ A làm quản lý** hoặc **chuyển sang quản lý khác** (điền sẵn trưởng
  đơn vị cũ của A). Nếu HR không chọn thì API trả 400. Các thay đổi quản lý của cấp dưới có cùng ngày hiệu lực, mỗi người một dòng quá
  trình công tác lý do `MANAGER_CHANGE`; đơn nghỉ đang chờ đi theo quản lý mới (AC-2.7.3).
- **AC-2.7.7** Khi đã có điều chuyển, HR gửi `departmentId`, `positionId` hoặc `managerId` qua `PATCH /employees/{id}`
  (UC1 luồng 4.5). Thì API trả 400 và chỉ HR sang "Điều chuyển". Nếu sửa nhầm thì HR làm điều chuyển với lý do `CORRECTION`. Nhờ vậy mọi thay đổi
  tổ chức đều có dòng quá trình công tác và ngày hiệu lực.
- **AC-2.7.8** Khi job áp dụng điều chuyển tương lai. Thì job kiểm lại FR-2.5 tại lúc áp dụng (quản lý mới còn làm
  việc, không tạo vòng, đơn vị đích còn hoạt động); nếu sai thì job không áp dụng, dòng chuyển `FAILED` và HR nhận thông báo. Nếu người được
  điều chuyển đã nghỉ việc thì điều chuyển đã bị hủy từ trước (UC1 AC-1.7.3).

### FR-2.8 Quá trình công tác (S)

> **Liên quan UC1:** mục "Quá trình công tác" của UC1 (#90) trước đây dựng tạm từ audit. Từ `feat/employee-transfer`,
> `ProfileChangeService.computed('career-history')` đọc bảng `employee.employment_assignment` (cộng các dòng HR nhập tay);
> audit chỉ còn được dùng để tra cứu.

- **AC-2.8.1** Khi người dùng mở mục "Quá trình công tác" (UC1). Thì người dùng thấy các dòng gồm phòng ban, chức danh, quản lý trực tiếp,
  từ ngày, đến ngày, lý do (tuyển mới, điều chuyển, thăng chức, đổi quản lý), mới nhất trước.
- **AC-2.8.2** Chủ hồ sơ, quản lý trực tiếp hoặc gián tiếp hiện tại (UC1 AC-1.1.4) và HR xem được; người khác không thấy mục này (UC1 mức QL).
- **AC-2.8.3** Khi HR tạo nhân viên. Thì quá trình công tác có dòng đầu tiên mở từ ngày vào làm với lý do "Tuyển mới". Dòng lịch sử
  không được sửa hay xóa; nếu sai thì HR thêm điều chỉnh có ghi lý do.

### FR-2.9 Trưởng và phó đơn vị mọi cấp (S; ADR-14)

| Loại đơn vị | Trưởng | Phó (tối đa) |
|---|---|---|
| Công ty | Tổng Giám đốc (CEO) | Phó Tổng Giám đốc (5) |
| Trung tâm | Giám đốc trung tâm | Phó Giám đốc trung tâm (3) |
| Phòng | Trưởng phòng | Phó phòng (3) |
| Nhóm | Trưởng nhóm | Không có |

- **AC-2.9.1** Trưởng và phó là nhân viên đang làm việc, thuộc **chính đơn vị đó hoặc một đơn vị cha của nó**
  (kiêm nhiệm, ví dụ Giám đốc trung tâm kiêm trưởng một phòng của trung tâm). Nếu gán người ngoài nhánh, người đã nghỉ việc, hoặc
  quá số phó theo bảng trên thì API trả 400. Một người được làm trưởng nhiều đơn vị.
- **AC-2.9.2** Khi HR tạo nhân viên mới vào đơn vị X. Thì ô "Quản lý trực tiếp" điền sẵn trưởng của X (HR đổi được).
  Nếu người mới là trưởng của X thì ô này điền sẵn trưởng của đơn vị cha gần nhất có trưởng. HR được chọn người khác, ví dụ Giám
  đốc trung tâm báo cáo một Phó Tổng Giám đốc phụ trách.
- **AC-2.9.3** *(chưa có)* Khi HR tạo phân công duyệt thay cho trưởng đơn vị X (UC4 FR-4.3). Thì danh sách chọn người thay đưa
  phó của X lên đầu. Phó **không** tự động có quyền duyệt đơn của cả đơn vị.
- **AC-2.9.4** Trang đơn vị trong sơ đồ tổ chức hiện trưởng, phó trước (đúng tên vai trò theo loại), rồi tới thành
  viên, rồi tới đơn vị con.
- **AC-2.9.5** Việc đổi trưởng, phó có audit và không tự đổi quản lý trực tiếp của ai.
- **AC-2.9.6** Khi HR đánh dấu trưởng X là "Quyền" (`headActing = true`). Thì sơ đồ tổ chức và hồ sơ hiện
  "Quyền Trưởng phòng" (hoặc "Quyền Giám đốc trung tâm"…); quyền hạn không khác trưởng chính thức.
- **AC-2.9.7** CEO là trưởng của đơn vị Công ty và thuộc đơn vị đó. Đơn nghỉ của CEO do HR xử lý (UC4 E8).
- **AC-2.9.8** Giả sử B là trưởng hoặc phó của một hay nhiều đơn vị. Khi HR cho B nghỉ việc (UC1, sau khi đã chuyển
  hết cấp dưới theo AC-1.7.1). Thì hộp xác nhận liệt kê các đơn vị B đang làm trưởng, phó; khi lưu, B được gỡ khỏi các vai trò
  đó trong cùng giao dịch, có audit; đơn vị hiện "Chưa có trưởng" cho tới khi HR gán người mới. Hệ thống không chặn việc nghỉ việc.

**Ca biên (chốt 18/11/2026 theo câu hỏi của TV4 ở PR #95):** vai trò trưởng, phó phụ thuộc vào người và đơn vị, nên được tự gỡ
khi người nghỉ việc (AC-2.9.8) hoặc đơn vị ngừng hoạt động (AC-2.10.1), không bao giờ chặn hai thao tác đó. Ngược lại, quan hệ
quản lý trực tiếp quyết định quyền duyệt, nên không bao giờ tự đổi: HR phải chọn rõ (AC-1.7.1, AC-2.7.6).

**Quy tắc (chốt 14/11/2026, mở rộng cho mọi cấp theo [ADR-14](../../architecture/adr/ADR-14-org-unit-types.md) ngày 15/11/2026; soạn thay TV2, TV1 và TV2 rà lại):** trưởng đơn
vị là **vai trò của đơn vị**, quản lý trực tiếp là **quan hệ giữa hai người**. Hai thứ thường trùng (trưởng phòng quản lý trực
tiếp các thành viên) nhưng không bắt buộc, vì phòng lớn có nhóm do trưởng nhóm quản lý, và Giám đốc trung tâm có thể báo cáo
Phó Tổng Giám đốc. Quyền duyệt đơn nghỉ luôn theo quản lý trực tiếp (BR-05), không theo chức danh trưởng, phó.

### FR-2.10 Ngừng hoạt động đơn vị (C; ADR-14)

- **AC-2.10.1** Giả sử đơn vị X còn nhân viên đang làm việc (người có phòng ban là X) hoặc còn đơn vị con đang hoạt
  động. Khi HR ngừng hoạt động X. Thì API trả 409 và báo rõ còn bao nhiêu người, bao nhiêu đơn vị con. Trưởng, phó kiêm nhiệm từ
  đơn vị cha **không** tính là người của X: khi X đã trống, thao tác ngừng hoạt động thành công và các vai trò trưởng, phó của X được gỡ
  trong cùng giao dịch, có audit.
- **AC-2.10.2** Khi HR ngừng hoạt động đơn vị X đã trống. Thì X không còn trong cây, danh bạ, danh sách chọn khi
  tạo, điều chuyển nhân viên; quá trình công tác cũ vẫn hiện tên X; thao tác có audit. Hệ thống không xóa hẳn đơn vị.
- **AC-2.10.3** Để sáp nhập phòng A vào phòng B, HR điều chuyển hết người của A sang B (FR-2.7, cùng ngày hiệu lực) rồi
  ngừng hoạt động A. Hệ thống không có thao tác "sáp nhập" riêng.

## 3. Yêu cầu phi chức năng liên quan

NFR-1.1 và NFR-1.3 (danh bạ p95 < 1 s với 2.000 nhân viên); NFR-1.6 (phân trang tối đa 100 dòng); NFR-5.11 (mọi API cần
đăng nhập).

## 4. Việc còn lại

Lịch làm bám theo [kế hoạch hoàn thành từng chức năng](../../progress/ke-hoach-tong.md#7-kế-hoạch-hoàn-thành-từng-chức-năng-tuần-10--13).

| Việc | Tiêu chí | Người | Nhánh | Tuần |
|---|---|---|---|---|
| Rà lại quy tắc trưởng, phó đơn vị (FR-2.9) và [ADR-14](../../architecture/adr/ADR-14-org-unit-types.md) | – | TV2 | `docs/org-integrity-rules` | Xong (#96) |
| Chặn gốc thứ hai, kiểm `headEmployeeId` đang làm việc | AC-2.4.6, AC-2.4.7 (một phần) | TV1 | `fix/employee-org-integrity` | Xong (#84) |
| Sơ đồ luồng, bản vẽ, hợp đồng API, thiết kế dữ liệu | – | TV1 | `docs/uc2-design` | 11 |
| Loại đơn vị, luật cha con, seed mới, lọc danh bạ gồm đơn vị con | AC-2.2.3, AC-2.4.8, AC-2.4.9, AC-2.1.5 | TV1 | `feat/org-unit-types` | Code xong, chờ merge |
| Trưởng, phó mọi cấp; chức danh; ngừng hoạt động đơn vị; giao diện quản lý đơn vị | AC-2.4.5, AC-2.4.7, AC-2.6.x, AC-2.9.x, AC-2.10.x | TV1 | `feat/department-admin-ui` | Code xong, chờ merge |
| Quá trình công tác, điều chuyển có ngày hiệu lực, hộp xác nhận nghỉ việc | AC-2.7.x, AC-2.8.x, UC1 AC-1.7.3 | TV1 | `feat/employee-transfer` | Code xong, chờ merge |
| Ca kiểm thử cho các AC mới | AC-2.x | TV4 | theo từng PR code | 11–12 |
