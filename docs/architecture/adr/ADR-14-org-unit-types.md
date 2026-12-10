# ADR-14 – Cây đơn vị tổ chức có loại đơn vị, số cấp linh hoạt

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 15/11/2026 (PR #83) |
| Thời điểm | Tuần 10 (9/11 – 16/11/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Nghiệp vụ |
| ADR liên quan | [ADR-10](ADR-10-manager-role-derived.md) |
| Yêu cầu liên quan | FR-2.2, FR-2.4, FR-2.5, FR-2.9, FR-2.10 ([SRS](../../requirements/SRS.md)); BR-05 |

## Lịch sử thay đổi

- 18/11/2026: đổi trạng thái thành "Đã chấp nhận" (PR #83 merge 15/11, TV2 xác nhận trong `docs/business/org-integrity-rules.md`).
  Bổ sung xử lý ca biên do TV4 nêu ở PR #95 (UC2 AC-2.6.3, AC-2.7.6, AC-2.9.8, AC-2.10.1); không đổi lựa chọn.
- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm, trạng thái hay quy tắc chi tiết.

## 1. Bối cảnh

Duong muốn công ty có cây cấp bậc Công ty → Trung tâm → Phòng ban: công ty có CEO, trung tâm có Giám đốc, phòng ban có trưởng
phòng và phó phòng.

Hiện trạng trước quyết định:

- Bảng `org.department` là một cây không phân loại: gốc "Ban Giám đốc", dưới là các "Khối", dưới nữa là phòng. Một số phòng
  (Marketing, Pháp chế) nằm thẳng dưới gốc.
- Bản vẽ giao diện UC2 đã vẽ thêm cấp Nhóm dưới phòng.
- FR-2.9 chỉ có trưởng, phó cho phòng ban và bắt trưởng phòng phải thuộc chính phòng đó.
- Code đã dựa vào cây: phạm vi tài liệu UC5 tính theo đơn vị và mọi đơn vị cha ([ADR-13](ADR-13-document-storage.md)), quan hệ
  quản lý trực tiếp quyết định quyền duyệt đơn (BR-05, [ADR-10](ADR-10-manager-role-derived.md)).

Ngoài thực tế (doanh nghiệp Việt Nam cỡ 2.000 người):

- Phòng có thể nằm thẳng dưới công ty, không qua trung tâm (Pháp chế, Kiểm soát nội bộ, Văn phòng Tổng Giám đốc).
- Dưới phòng thường có tổ, nhóm.
- Cấp nào cũng có trưởng và phó: Tổng Giám đốc và Phó Tổng Giám đốc, Giám đốc trung tâm và Phó Giám đốc, Trưởng phòng và
  Phó phòng.
- Có "Quyền trưởng phòng" (người phụ trách khi chưa bổ nhiệm chính thức) và kiêm nhiệm (Giám đốc trung tâm kiêm trưởng một
  phòng của trung tâm).
- Giám đốc trung tâm có thể báo cáo Phó Tổng Giám đốc phụ trách, không phải lúc nào cũng báo cáo thẳng CEO.
- Đơn vị có thể bị giải thể, sáp nhập.

Vấn đề cần quyết định: mô hình hóa cấp bậc đơn vị thế nào để vừa khớp tổ chức thật, vừa cho hệ thống biết một đơn vị thuộc cấp
nào (để đặt tên vai trò, kiểm luật cha con), mà không làm hỏng các phần đã dựa vào cây.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Feature freeze 2/12/2026; chỉ TV1 code ([ADR-11](ADR-11-role-adjustment.md)). Thay đổi phải nhỏ, làm chung nhánh
  `fix/employee-org-integrity` đã có kế hoạch.
- Không được làm hỏng API `/departments` và phạm vi tài liệu UC5 đang chạy.
- Quyền duyệt đơn theo quản lý trực tiếp (BR-05) và MANAGER suy ra từ sơ đồ tổ chức ([ADR-10](ADR-10-manager-role-derived.md)) giữ nguyên.

**Yếu tố quyết định:**

1. Khớp hình dạng tổ chức thật (số cấp khác nhau giữa các nhánh).
2. Hệ thống biết loại của đơn vị để hiện đúng tên vai trò và chặn cây sai.
3. Tái dùng code đã có.
4. Ít công sức thêm.

## 3. Các phương án

### A. Cây linh hoạt có loại đơn vị

Giữ một bảng cây `org.department`, thêm cột loại đơn vị (`COMPANY`, `CENTER`, `DEPARTMENT`, `TEAM`) và luật loại cha, loại con.
Số cấp thay đổi theo nhánh. Trưởng và phó áp dụng cho mọi loại.

- **Ưu điểm:**
  - Diễn tả được cả phòng nằm thẳng dưới công ty lẫn nhóm dưới phòng mà không cần đơn vị giả.
  - Hệ thống biết đơn vị là trung tâm hay phòng, nên hiện đúng "Giám đốc trung tâm", "Trưởng phòng", "Trưởng nhóm" và kiểm được
    luật cha con ở service (trả 400 khi sai).
  - Vẫn là một bảng cây và một API: mọi truy vấn đệ quy đang có (đơn vị cha của nhân viên cho UC5, cây trên sơ đồ tổ chức) chạy
    tiếp, chỉ thêm cột.
  - Thêm loại mới sau này (ví dụ chi nhánh) là thêm một giá trị và một dòng luật, không đổi cấu trúc bảng.
- **Nhược điểm:**
  - Luật cha con nằm ở code (hàm thuần trong `unit-rules.ts`), không nằm trong ràng buộc của database, nên phải có test riêng cho từng luật và cho việc đổi loại một đơn vị
    đang có con.
  - Seed phải đổi (gốc thành Công ty, Khối thành Trung tâm, thêm Nhóm), kéo theo sửa e2e của cây.
  - Báo cáo "theo trung tâm" phải đi ngược cây tìm đơn vị `CENTER` gần nhất vì không có cột trung tâm cố định.

### B. Đúng 3 cấp cứng

Mọi phòng phải thuộc một trung tâm, mọi trung tâm thuộc công ty. Phòng đứng riêng phải đặt vào một trung tâm giả.

- **Ưu điểm:**
  - Mô hình đơn giản để hiểu và để kiểm: cấp của đơn vị suy ra từ độ sâu, luật cha con chỉ là "đúng độ sâu".
  - Báo cáo theo trung tâm dễ vì mọi phòng có đúng một trung tâm.
  - Có thể tách ba bảng riêng với khóa ngoại cứng, cơ sở dữ liệu tự chặn cây sai.
- **Nhược điểm:**
  - Không khớp thực tế: Pháp chế, Kiểm soát nội bộ phải đặt vào "trung tâm giả", và người dùng sẽ thấy đơn vị không tồn tại trên
    sơ đồ.
  - Không có chỗ cho Nhóm dưới phòng mà bản vẽ UC2 đã có; muốn thêm phải đổi lại thành 4 cấp cứng.
  - Nếu tách bảng thì phải viết lại truy vấn cây và phạm vi tài liệu UC5 đang dựa vào một bảng `org.department`.
  - Trưởng trung tâm giả là ai không rõ, làm rối gợi ý quản lý trực tiếp.

### C. Giữ nguyên

Cây không phân loại; tên đơn vị tự nói lên cấp ("Khối…", "Phòng…").

- **Ưu điểm:**
  - Không tốn công, không migration, không rủi ro hỏng tính năng đang chạy.
  - Cây không giới hạn nên diễn tả được mọi hình dạng tổ chức.
- **Nhược điểm:**
  - Hệ thống không biết đơn vị thuộc cấp nào: không hiện được đúng tên vai trò trưởng, phó; không chặn được cây vô lý (công ty
    nằm dưới nhóm).
  - Không làm được yêu cầu "công ty có CEO, trung tâm có Giám đốc" ngoài cách đoán từ tên đơn vị, vốn dễ sai khi HR đặt tên khác.
  - Báo cáo theo trung tâm không làm được.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Khớp tổ chức thực tế (phòng thẳng dưới công ty, nhóm dưới phòng) | 5 | 2 | 4 | A và C đều cho số cấp tùy nhánh; C mất điểm vì không phân biệt được Nhóm với Phòng. B phải dùng trung tâm giả và không có Nhóm |
| Hệ thống biết đơn vị thuộc cấp nào (tên vai trò trưởng, phó; luật cha con; báo cáo theo trung tâm) | 5 | 5 | 1 | A có cột loại, B suy từ độ sâu; C chỉ có tên đơn vị |
| Không phải viết lại code đã có (cây, phạm vi tài liệu UC5 theo phòng ban con) | 5 | 3 | 5 | A chỉ thêm cột vào bảng cũ; B buộc đổi dữ liệu (trung tâm giả) và có thể tách bảng |
| Công sức làm thêm | 3 | 3 | 5 | A và B đều cần migration, đổi seed, test luật cha con; C không làm gì |
| **Tổng** | **18** | **13** | **15** | |

## 5. Quyết định

**Phương án được chọn:** A (Duong chọn 15/11/2026).

**Lý do chọn:**

- So với C: C rẻ nhất nhưng không đáp ứng được chính yêu cầu khởi đầu (vai trò theo cấp: CEO, Giám đốc trung tâm, Trưởng phòng).
  Công sức thêm của A chỉ là một migration và các kiểm tra ở service.
- So với B: B có cùng lợi ích "biết cấp" nhưng bắt tổ chức thật phải uốn theo phần mềm (trung tâm giả), và sẽ phải đổi lại khi
  cần cấp Nhóm. A cho cùng khả năng kiểm luật mà không ép hình dạng cây.

**Quy tắc chi tiết:**

1. **Loại đơn vị và luật cha con.**

   | Loại | Tên hiển thị | Cha hợp lệ | Trưởng | Phó (tối đa) |
   |---|---|---|---|---|
   | `COMPANY` | Công ty | Không có, đúng một đơn vị, là gốc | Tổng Giám đốc (CEO) | Phó Tổng Giám đốc (5) |
   | `CENTER` | Trung tâm | `COMPANY` | Giám đốc trung tâm | Phó Giám đốc trung tâm (3) |
   | `DEPARTMENT` | Phòng | `COMPANY` hoặc `CENTER` | Trưởng phòng | Phó phòng (3) |
   | `TEAM` | Nhóm | `DEPARTMENT` | Trưởng nhóm | Không có |

   Việc đổi loại một đơn vị chỉ được phép khi luật cha con của chính nó và của các đơn vị con vẫn đúng.
2. **Trưởng đơn vị là vai trò của đơn vị, quản lý trực tiếp là quan hệ giữa hai người** (giữ quyết định 14/11 của FR-2.9).
   Quyền duyệt đơn nghỉ vẫn theo quản lý trực tiếp (BR-05). Phó không tự có quyền duyệt.
3. **Ai được làm trưởng, phó:** nhân viên đang làm việc, thuộc chính đơn vị đó **hoặc một đơn vị cha của nó** (kiêm nhiệm:
   Giám đốc trung tâm kiêm trưởng phòng). Một người làm trưởng nhiều đơn vị được.
4. **Quyền trưởng:** trưởng đơn vị có cờ `acting` ("Quyền Trưởng phòng", "Phụ trách"). Cờ này chỉ đổi tên hiển thị, không đổi quyền.
5. **CEO** là trưởng của đơn vị `COMPANY` và thuộc đơn vị đó. FR-2.5 giữ nguyên: CEO là người duy nhất không có quản lý trực
   tiếp. Đơn nghỉ của CEO do HR xử lý (UC4 E8).
6. **Gợi ý quản lý trực tiếp mặc định** khi tạo, điều chuyển nhân viên: trưởng của chính đơn vị; nếu người đó là trưởng đơn vị
   thì lấy trưởng của đơn vị cha gần nhất có trưởng. HR đổi được, ví dụ cho Giám đốc trung tâm báo cáo một Phó Tổng Giám đốc.
7. **Ngừng hoạt động đơn vị** thay cho xóa: việc này chỉ được phép khi không còn nhân viên đang làm việc và không còn đơn vị con đang hoạt
   động. Đơn vị ngừng hoạt động ẩn khỏi cây và danh sách chọn, vẫn hiện trong quá trình công tác. Sáp nhập là điều chuyển hết
   người sang đơn vị mới rồi ngừng đơn vị cũ.
8. **Dữ liệu:** giữ tên bảng `org.department` và API `/departments` (tránh đổi code đang chạy). Thêm cột `unit_type`, `status`,
   `head_acting`; bảng phó `org.department_deputy` dùng cho mọi loại. Giao diện gọi chung là "đơn vị".

## 6. Hệ quả

**Tích cực:**

- Sơ đồ tổ chức hiện đúng tên vai trò theo cấp, kể cả "Quyền" và kiêm nhiệm, nên demo sát thực tế doanh nghiệp.
- Tách "trưởng đơn vị" (vai trò của đơn vị) khỏi "quản lý trực tiếp" (quan hệ giữa hai người) giữ nguyên quyền duyệt đơn
  (BR-05) và cách suy ra MANAGER ([ADR-10](ADR-10-manager-role-derived.md)); không phải đổi UC3, UC4.
- Ngừng hoạt động thay cho xóa giữ được lịch sử quá trình công tác và tham chiếu trong audit.

**Tiêu cực và đánh đổi:**

- Thêm một migration và kiểm tra luật cha con ở service; seed phải đổi lại (gốc thành Công ty, Khối thành Trung tâm, thêm Nhóm).
  Giảm thiểu: làm cùng nhánh `fix/employee-org-integrity` đã có kế hoạch, test e2e cây sửa cùng lúc.
- Hệ thống không làm tổ chức ma trận (một người thuộc nhiều đơn vị), trung tâm chi phí, định biên. Một người chỉ thuộc một đơn vị chính.
- Lịch sử đổi tên, đổi cha của đơn vị chỉ có trong audit, không có bảng hiệu lực theo ngày cho đơn vị (chỉ nhân viên có, FR-2.8).
  Muốn xem "cây tổ chức tại ngày X" phải dựng lại từ audit.
- Tên bảng `department` và API `/departments` không còn khớp nghĩa "đơn vị"; người đọc code phải biết quy ước này.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Đổi loại hoặc đổi cha một đơn vị làm cây con vi phạm luật mà không bị chặn | Trung bình | Trung bình | Hàm thuần `checkUnitChange` (`organization/unit-rules.ts`) kiểm chính đơn vị với cha mới và mọi con trực tiếp với loại mới; có unit test, e2e AC-2.4.8 |
| Seed mới làm vỡ e2e của UC1, UC5 đang dựa vào tên đơn vị cũ | Trung bình | Thấp | Sửa e2e cùng PR với migration và seed |
| Gợi ý quản lý trực tiếp sai khi đơn vị cha chưa có trưởng | Trung bình | Thấp | Đi tiếp lên cha gần nhất có trưởng; HR luôn sửa được trước khi lưu |
| Ngừng đơn vị còn người làm mồ côi nhân viên | Thấp | Cao | Chặn ở API (AC-2.10.1), bắt điều chuyển hết người trước |

## 8. Tiêu chí nghiệm thu

- Cây seed có đúng một `COMPANY`; mọi `CENTER` có cha `COMPANY`; phòng nằm dưới công ty hoặc trung tâm; nhóm nằm dưới phòng.
- API trả 400 khi tạo, sửa đơn vị sai luật cha con (AC-2.4.8), gán trưởng, phó sai luật (AC-2.9.1), ngừng đơn vị còn người
  (AC-2.10.1).
- Sơ đồ tổ chức hiện đúng tên vai trò theo loại (Giám đốc trung tâm, Trưởng phòng, Trưởng nhóm) và nhãn "Quyền".

## 9. Khi nào xem lại

- Cần một người thuộc nhiều đơn vị cùng lúc (ma trận, dự án).
- Cần báo cáo chi phí theo đơn vị (trung tâm chi phí) hoặc định biên.
- Công ty có nhiều pháp nhân (công ty con), khi đó luật "đúng một `COMPANY`" không còn đúng.
- Cần xem cây tổ chức tại một ngày trong quá khứ (khi đó cần bảng hiệu lực theo ngày cho đơn vị).
