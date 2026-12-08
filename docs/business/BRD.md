# Business Requirement Description (BRD) – HRHelper (HR Enterprise Platform)

| Mục | Nội dung |
|---|---|
| Dự án | HRHelper – HR Enterprise Platform (trước tuần 9 có tên Enterprise HR Platform), thuộc môn Cloud Application Development |
| Phiên bản tài liệu | 2.3 |
| Ngày | 8/12/2026 (tuần 14) |
| Người soạn | TV1 (Dương), tổng hợp từ tài liệu của cả nhóm từ tuần 4 đến tuần 9 |
| Trạng thái | Bản nộp, đang chờ nhóm và giảng viên góp ý |
| Tài liệu tiếp theo | [SRS – đặc tả yêu cầu phần mềm](../requirements/SRS.md) → [Kiến trúc hệ thống](../architecture/SAD-1-system-architecture.md) · [Kiến trúc phần mềm](../architecture/SAD-2-software-architecture.md) |
| Tài liệu liên quan | [Business rule nghỉ phép](leave-rules.md) · [Danh mục loại phép, ngày lễ](leave-types-holidays.md) · [Quy tắc kho tài liệu](document-rules.md) · [Quy tắc toàn vẹn tổ chức và hồ sơ](org-integrity-rules.md) · [Ma trận phân quyền](../security/access-control-matrix.md) · [Ca kiểm thử](leave-test-cases.md) · [API](../openapi.yaml) |

**Lịch sử thay đổi**

| Phiên bản | Ngày | Nội dung |
|---|---|---|
| 1.0 | 6/11/2026 | Bản đầu tiên. Tài liệu gom problem statement, yêu cầu chức năng, NFR (tuần 5), mô hình dữ liệu (tuần 6) và business rule (tuần 8–9) về một chỗ. |
| 1.1 | 11/11/2026 | Chốt thời hạn lưu (retention) đơn nghỉ và audit, quyền xem lý do nghỉ ốm, thai sản và nội dung email (BR-13 → BR-15). |
| 2.0 | 12/11/2026 | Chuyển yêu cầu chức năng (mục 7), yêu cầu dữ liệu (mục 9), yêu cầu phi chức năng (mục 10) và ma trận truy vết (mục 14) sang [SRS](../requirements/SRS.md) theo ISO/IEC/IEEE 29148. Từ phiên bản này, BRD chỉ giữ yêu cầu ở mức nghiệp vụ; số mục được giữ nguyên để các link cũ không bị gãy. |
| 2.1 | 26/11/2026 | UC5 có thêm FR-5.4: nhân viên tìm tài liệu theo từ khóa (use case "Employee self-service search" của đề bài). |
| 2.2 | 3/12/2026 | Đối chiếu với SRS 2.1, [ADR-14](../architecture/adr/ADR-14-org-unit-types.md) → [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md) và code trên `dev`. Bản này đưa UC8 (đăng nhập và tài khoản) vào phạm vi; ghi nhận việc hủy đơn đã duyệt theo đề nghị (BR-08) và bước HR duyệt thêm (BR-16) đã thuộc phạm vi, đồng thời cập nhật quy trình TO-BE; cập nhật số FR theo SRS (57); ghi rõ nhân viên sửa hồ sơ qua yêu cầu cập nhật; bổ sung ràng buộc chi phí theo NFR-7.1; chốt cloud provider, dịch vụ email và nhà cung cấp AI; thêm rủi ro về email trên staging. |
| 2.3 | 8/12/2026 | Viết lại câu chữ toàn tài liệu cho mạch lạc và đầy đủ thành phần câu. Nội dung nghiệp vụ, số liệu, mã truy vết và link không thay đổi. |

**Cách đọc tài liệu.** BRD trả lời câu hỏi **doanh nghiệp cần gì và vì sao**. Tài liệu trình bày bối cảnh, mục tiêu, phạm vi,
người dùng, quy trình nghiệp vụ, business rule, rủi ro và tiêu chí nghiệm thu. Câu hỏi **hệ thống phải làm gì và đo bằng cách nào**
được trả lời trong [SRS](../requirements/SRS.md), còn câu hỏi **hệ thống được xây dựng ra sao** được trả lời trong tài liệu kiến trúc
hệ thống và kiến trúc phần mềm ([SAD](../architecture/SAD.md)). Tài liệu dùng các mã truy vết sau: `MT-n` là mục tiêu kinh doanh (định nghĩa trong tài liệu này),
`BR-nn` là business rule (định nghĩa trong [`leave-rules.md`](leave-rules.md)), còn `FR-x.y` và `NFR-n` lần lượt là yêu cầu chức năng
và yêu cầu phi chức năng (định nghĩa trong [SRS](../requirements/SRS.md)).

---

## 1. Tóm tắt

Một doanh nghiệp (giả định) có khoảng 2.000 nhân viên hiện đang quản lý hồ sơ nhân sự bằng Excel và duyệt đơn nghỉ phép qua email.
Cách làm này khiến hồ sơ bị phân tán, đơn từ dễ thất lạc và việc duyệt diễn ra chậm. Ngoài ra, doanh nghiệp không thể truy vết
ai đã xem hoặc sửa dữ liệu nhạy cảm.

HRHelper (HR Enterprise Platform) là ứng dụng web nội bộ chạy trên cloud. Ứng dụng tập trung **hồ sơ nhân viên, sơ đồ tổ chức,
quy trình nghỉ phép, kho tài liệu chính sách và lịch sử thao tác** về một nơi duy nhất. Hệ thống phân quyền theo vai trò và theo
quan hệ quản lý, mã hóa dữ liệu nhạy cảm và ghi audit cho mọi thao tác quan trọng.

Bản MVP (version 1) gồm 8 use case: UC1 đến UC7 theo đề bài, cộng thêm UC8 (đăng nhập và tài khoản) được bổ sung từ ngày 17/11/2026.
Trong đó, **luồng nghỉ phép được làm sâu từ đầu đến cuối** ([ADR-05](../architecture/adr/ADR-05-mvp-scope.md)). Các chức năng tính lương, chấm công và tuyển dụng nằm ngoài
phạm vi của bản này.

## 2. Bối cảnh và vấn đề

### 2.1 Doanh nghiệp (giả định)

| Chỉ số | Giá trị |
|---|---|
| Số nhân viên | Khoảng 2.000 người, dự phòng tăng tới 10.000 người |
| Đơn vị tổ chức | 25 đơn vị, tổ chức thành cây có phân loại đơn vị ([ADR-14](../architecture/adr/ADR-14-org-unit-types.md)): Công ty (CEO) → Trung tâm (Giám đốc) → Phòng (Trưởng phòng, Phó phòng) → Nhóm (Trưởng nhóm). Một phòng có thể trực thuộc thẳng Công ty. |
| Văn phòng | 3 văn phòng: Hà Nội, Đà Nẵng, TP.HCM |
| Quản lý trực tiếp | Khoảng 150 người |
| Nhân sự HR | Khoảng 15 người |

### 2.2 Hiện trạng (AS-IS)

Hiện nay, một đơn nghỉ phép đi qua bốn bước thủ công: nhân viên gửi email xin nghỉ, quản lý trả lời email, nhân viên chuyển tiếp
email cho HR, và HR tự cập nhật số ngày phép trong Excel.

```mermaid
flowchart LR
  A[Nhân viên gửi email xin nghỉ] --> B[Quản lý đọc email, trả lời đồng ý/không]
  B --> C[Nhân viên chuyển tiếp cho HR]
  C --> D[HR cập nhật số ngày phép trong Excel]
```

Bảng dưới đây tóm tắt các vấn đề của cách làm hiện tại và hậu quả của từng vấn đề.

| Vấn đề | Hậu quả |
|---|---|
| Hồ sơ nhân viên nằm rải rác ở nhiều file Excel do nhiều người giữ. | Dữ liệu lệch nhau và không ai biết bản nào là bản đúng. |
| Đơn nghỉ được gửi và duyệt qua email. | Đơn bị thất lạc, mỗi lần duyệt mất khoảng 3 ngày và không ai biết đơn đang ở bước nào. |
| Số dư phép được tính tay. | Số dư bị sai, dẫn tới việc nhân viên nghỉ vượt quỹ phép. |
| Dữ liệu nhạy cảm (CCCD, tài khoản ngân hàng, lương) nằm trong file dùng chung. | Doanh nghiệp không kiểm soát được ai đã xem dữ liệu và không có lịch sử truy cập. |
| Tài liệu chính sách được gửi qua email. | Nhân viên không biết đâu là bản mới nhất và phải hỏi lại HR. |

## 3. Mục tiêu kinh doanh

Dự án hướng tới bốn mục tiêu kinh doanh. Mỗi mục tiêu có chỉ số đo, giá trị hiện tại, giá trị cần đạt và cách đo cụ thể.

| Mã | Mục tiêu | Chỉ số đo | Hiện tại | Mục tiêu | Cách đo |
|---|---|---|---|---|---|
| MT-1 | Tập trung hồ sơ và thông tin tổ chức | Tỷ lệ nhân viên có hồ sơ trên hệ thống và có đúng một quản lý trực tiếp | Không đo được (dữ liệu nằm trong Excel) | 100% | Truy vấn dữ liệu nhân viên ở trạng thái `ACTIVE` |
| MT-2 | Rút ngắn thời gian duyệt đơn nghỉ phép | Thời gian từ khi gửi đơn tới khi có quyết định | Khoảng 3 ngày | Dưới 1 ngày làm việc | Đo trên `leave_request_history`, từ thời điểm `SUBMITTED` tới `APPROVED/REJECTED` |
| MT-3 | Kiểm soát dữ liệu nhạy cảm | Tỷ lệ lượt đọc, lượt sửa trường nhạy cảm và lượt duyệt được ghi audit | 0% | 100% | Đối chiếu audit log với e2e test |
| MT-4 | Tăng khả năng tự phục vụ của nhân viên | Số câu hỏi về thông tin và chính sách mà nhân viên phải gửi HR | Chưa đo | Giảm rõ rệt (đo khi đã có kho tài liệu) | Đếm số lượt tra cứu danh bạ, tài liệu và trợ lý |

## 4. Phạm vi

### 4.1 Trong phạm vi version 1 (MVP, đến tuần 13 – 7/12/2026)

| Use case | Nội dung | Mục tiêu |
|---|---|---|
| UC1 Hồ sơ nhân viên | Người dùng xem hồ sơ theo ba mức: danh bạ, cá nhân và đầy đủ. Nhân viên đề xuất cập nhật hồ sơ, HR duyệt đề xuất. Hệ thống quản lý file hồ sơ; chỉ HR được xem trường nhạy cảm. | MT-1, MT-3 |
| UC2 Thông tin tổ chức | Hệ thống quản lý cây đơn vị gồm Công ty, Trung tâm, Phòng và Nhóm; sơ đồ tổ chức; quản lý trực tiếp; chức danh; điều chuyển; quá trình công tác; trưởng và phó ở mọi cấp. | MT-1 |
| UC3 Tạo đơn nghỉ | Nhân viên tạo, gửi và hủy đơn, đồng thời xem số dư phép (kể cả phép năm chuyển sang). HR và quản lý có thể tạo đơn hộ nhân viên. | MT-2 |
| UC4 Duyệt đơn | Quản lý trực tiếp hoặc người duyệt thay duyệt hay từ chối đơn. Với một số loại phép, HR duyệt thêm một bước. Đơn đã duyệt có thể được hủy theo đề nghị của chủ đơn. HR là người hoàn tất đơn. | MT-2 |
| UC5 Kho tài liệu | HR đăng tài liệu chính sách, phân phạm vi xem và quản lý phiên bản. Nhân viên tìm tài liệu theo tiêu đề. | MT-4 |
| UC6 Trợ lý chính sách | Nhân viên đặt câu hỏi bằng ngôn ngữ tự nhiên; câu trả lời kèm trích dẫn từ những tài liệu mà nhân viên đó được xem (phạm vi thu gọn ngày 22/11/2026). | MT-4 |
| UC7 Lịch sử thao tác | Hệ thống ghi audit log theo kiểu chỉ thêm (append-only); HR và Admin tra cứu được audit log. | MT-3 |
| UC8 Đăng nhập và tài khoản | Người dùng đăng nhập một lần (single sign-on) và tự khôi phục khi quên mật khẩu; MFA là bắt buộc với HR và ADMIN. Tài khoản được tạo khi HR tạo hồ sơ và bị khóa khi nhân viên nghỉ việc. ADMIN cấp và thu hồi vai trò HR, ADMIN (bổ sung ngày 17/11/2026). | MT-3 |

### 4.2 Ngoài phạm vi version 1

Version 1 không bao gồm các nội dung sau:

- Hệ thống không thực hiện tính lương, chấm công, tuyển dụng hay đánh giá năng lực ([ADR-05](../architecture/adr/ADR-05-mvp-scope.md)).
- Hệ thống không xuất dữ liệu nghỉ phép sang hệ thống Payroll. Nếu còn thời gian, nhóm chỉ mô phỏng việc này bằng file.
- Hệ thống không điều chỉnh số dư khi nhân viên thực tế nghỉ ít hơn số ngày trong đơn đã duyệt sau ngày bắt đầu; trường hợp này
  do HR xác minh thực tế nghỉ (BR-07, BR-08). Ngược lại, việc hủy đơn đã duyệt **trước** ngày bắt đầu theo đề nghị của chủ đơn
  đã thuộc phạm vi (BR-08, chốt ngày 21/11/2026).
- Hệ thống không thanh toán tiền cho số ngày phép chưa nghỉ khi nhân viên nghỉ việc (BR-01).
- Nhóm không phát triển ứng dụng di động riêng và không hỗ trợ đa ngôn ngữ hay đa doanh nghiệp.
- Nhóm không triển khai môi trường production trên nhiều vùng sẵn sàng (multi-AZ); version 1 chạy môi trường staging trên một vùng ([ADR-06](../architecture/adr/ADR-06-availability-50-rps.md)).

## 5. Stakeholder và người dùng

| Vai trò | Số lượng | Nhu cầu chính | Phạm vi dữ liệu được xem |
|---|---|---|---|
| Nhân viên (EMPLOYEE) | Khoảng 2.000 | Xem hồ sơ của mình và đề xuất cập nhật (thông tin liên hệ, thân nhân, chuyên môn, tài khoản ngân hàng…), đề xuất do HR duyệt. Tạo, theo dõi và hủy đơn nghỉ. Tra cứu danh bạ, tài liệu và hỏi trợ lý chính sách. | Dữ liệu của chính mình và danh bạ |
| Quản lý trực tiếp (MANAGER) | Khoảng 150 | Duyệt đơn của cấp dưới và xem thông tin cá nhân của cấp dưới. | Thêm thông tin cá nhân của cấp dưới trực tiếp, không gồm trường nhạy cảm |
| HR | Khoảng 15 | Quản lý hồ sơ; duyệt yêu cầu cập nhật; quản lý điều chuyển, đơn vị và chức danh; duyệt thêm và hoàn tất đơn; đăng tài liệu; xem audit. | Toàn bộ hồ sơ, kể cả trường nhạy cảm (mỗi lượt xem đều được ghi audit) |
| Quản trị hệ thống (ADMIN) | 2–3 | Cấp và thu hồi vai trò HR, ADMIN; quản lý đơn vị tổ chức; cấu hình trợ lý AI (nhà cung cấp, API key); xem audit. | Không được xem hồ sơ cá nhân hay trường nhạy cảm của người khác |
| Ban giám đốc | – | Xem báo cáo tổng hợp. | Ngoài phạm vi version 1 |
| Bộ phận Payroll | – | Nhận dữ liệu nghỉ phép. | Ngoài phạm vi version 1 |

Vai trò MANAGER không được gán thủ công mà được **suy ra từ sơ đồ tổ chức**: người nào có ít nhất một cấp dưới đang làm việc thì
là MANAGER ([ADR-10](../architecture/adr/ADR-10-manager-role-derived.md)). Ngược lại, vai trò HR và ADMIN do ADMIN gán trong ứng dụng; mỗi lần gán đều phải có lý do và được ghi audit ([ADR-18](../architecture/adr/ADR-18-authorization.md)).

## 6. Quy trình nghiệp vụ mục tiêu (TO-BE): nghỉ phép

Sơ đồ dưới đây mô tả vòng đời của một đơn nghỉ phép trên HRHelper, từ lúc nhân viên tạo đơn tới khi HR hoàn tất.

```mermaid
flowchart TD
  A[Nhân viên xem số dư và tạo đơn] --> B{Đủ số dư, không trùng lịch, có ngày làm việc?}
  B -- Không --> X[Báo lỗi, không tạo đơn]
  B -- Có --> C[SUBMITTED: giữ chỗ số ngày]
  C --> M[Email báo quản lý]
  C --> G{Nhân viên hủy trước ngày bắt đầu, khi chưa có quyết định cuối?}
  G -- Có --> H[CANCELLED: trả số ngày]
  G -- Không --> D{Quản lý trực tiếp hoặc người duyệt thay quyết định<br/>đơn của CEO do HR quyết định}
  D -- Từ chối --> R[REJECTED: trả số ngày, email báo nhân viên]
  D -- Duyệt --> K{Loại phép cần HR duyệt thêm?}
  K -- Có --> PH[PENDING_HR: vẫn giữ số ngày]
  PH -- HR từ chối, có lý do --> R
  PH -- HR duyệt --> F
  K -- Không --> F[APPROVED: email báo nhân viên]
  F -. Nhân viên đề nghị hủy trước ngày bắt đầu, người duyệt hoặc HR xác nhận .-> H
  F --> I[Sau ngày kết thúc: HR kiểm giấy tờ, hoàn tất]
  I --> J[COMPLETED: số ngày giữ chỗ chuyển thành đã dùng]
```

Khi nhân viên tạo đơn, hệ thống kiểm tra số dư, trùng lịch và ngày làm việc. Nếu đơn hợp lệ, đơn chuyển sang trạng thái `SUBMITTED`,
số ngày xin nghỉ được giữ chỗ và quản lý nhận email thông báo. Trước ngày bắt đầu và khi chưa có quyết định cuối cùng, nhân viên có
thể tự hủy đơn để được trả lại số ngày. Quản lý trực tiếp hoặc người duyệt thay sẽ duyệt hay từ chối đơn; riêng đơn của CEO do HR
quyết định. Với những loại phép cần HR duyệt thêm, đơn chuyển sang `PENDING_HR` và vẫn giữ số ngày cho tới khi HR quyết định. Sau
ngày kết thúc nghỉ, HR kiểm tra giấy tờ và hoàn tất đơn; lúc đó số ngày giữ chỗ được chuyển thành số ngày đã dùng.

Mỗi bước chuyển trạng thái đều được ghi vào lịch sử đơn (ai thực hiện, vào lúc nào, chuyển từ trạng thái nào sang trạng thái nào,
kèm ghi chú) và vào audit log, trong cùng một giao dịch với thay đổi dữ liệu. Các business rule chi tiết, từ BR-01 đến BR-19, được
mô tả trong [`leave-rules.md`](leave-rules.md).

## 7. Yêu cầu chức năng

Nội dung mục này đã được chuyển sang [SRS mục 4](../requirements/SRS.md#4-yêu-cầu-chức-năng-fr). SRS 2.1 (26/11/2026) có 57 yêu cầu
`FR-x.y` còn hiệu lực; mỗi yêu cầu có mức ưu tiên MoSCoW, tiêu chí chấp nhận và trạng thái thực hiện trên `dev`. Bảng dưới đây cho
biết mỗi use case ở mục 4.1 ứng với những yêu cầu nào trong SRS.

| Use case (mục 4.1) | Yêu cầu trong SRS |
|---|---|
| UC1 Hồ sơ nhân viên | FR-1.1 → FR-1.14 |
| UC2 Thông tin tổ chức | FR-2.1 → FR-2.10 |
| UC3 Tạo đơn nghỉ | FR-3.1 → FR-3.8 |
| UC4 Duyệt đơn | FR-4.1 → FR-4.9 |
| UC5 Kho tài liệu chính sách | FR-5.1 → FR-5.4 |
| UC6 Trợ lý chính sách | FR-6.3, FR-6.4 (FR-6.1 và FR-6.2 đã bỏ ngày 22/11/2026) |
| UC7 Lịch sử thao tác | FR-7.1 → FR-7.3 |
| UC8 Đăng nhập và tài khoản | FR-8.1 → FR-8.7 |

## 8. Business rule

Business rule được nhóm theo lĩnh vực nghiệp vụ. Bảng dưới đây tóm tắt từng nhóm và chỉ ra tài liệu nguồn mô tả chi tiết.

| Nhóm | Quy tắc | Nguồn |
|---|---|---|
| Nghỉ phép | BR-01: số dư, phép năm và chuyển phép sang năm sau. BR-02: trùng lịch. BR-03: ngày làm việc và ngày lễ. BR-04: nghỉ nửa ngày. BR-05: người duyệt hợp lệ. BR-06: người duyệt thay. BR-07, BR-08: hủy đơn. BR-09: từ chối đơn. BR-10: HR hoàn tất đơn. BR-11: lịch sử và thao tác lặp. BR-12: tạo đơn hộ. BR-13: thời hạn lưu (retention). BR-14: quyền xem lý do sức khỏe. BR-15: nội dung email tối thiểu. BR-16: HR duyệt thêm. BR-17: nhắc đơn chờ duyệt. BR-18: hạn mức nghỉ ốm. BR-19: thay đổi lịch nghỉ lễ. | [`leave-rules.md`](leave-rules.md) |
| Loại phép | Có 8 loại phép: phép năm, nghỉ ốm, nghỉ cưới, con cưới, nghỉ tang, thai sản (nữ, nam) và nghỉ không lương. Mỗi loại quy định số ngày, có hưởng lương hay không và giấy tờ cần nộp. | [`leave-types-holidays.md`](leave-types-holidays.md) |
| Ngày lễ | Danh sách ngày lễ năm 2026 được lập theo Bộ luật Lao động và thông báo của Bộ Nội vụ. Ngày lễ không bị trừ vào số ngày phép. | [`leave-types-holidays.md`](leave-types-holidays.md) |
| Hồ sơ | Nhân viên không sửa trực tiếp hồ sơ mà gửi yêu cầu cập nhật cho một số mục; HR duyệt yêu cầu trong 2 ngày làm việc. Chỉ HR được xem trường nhạy cảm. Nhân viên còn cấp dưới thì chưa được cho nghỉ việc. Audit trên trường cá nhân chỉ ghi tên trường, không ghi giá trị. | [Quy tắc toàn vẹn tổ chức và hồ sơ](org-integrity-rules.md) |
| Tổ chức | Cây đơn vị gồm Công ty → Trung tâm → Phòng → Nhóm, có trưởng và phó ở mọi cấp. Đơn vị được chuyển sang ngừng hoạt động thay vì bị xóa. Mỗi nhân viên có đúng một quản lý trực tiếp, trừ CEO. | [Quy tắc toàn vẹn tổ chức](org-integrity-rules.md), [ADR-14](../architecture/adr/ADR-14-org-unit-types.md), issue #22 |
| Kho tài liệu | DR-01 → DR-08 quy định file hợp lệ, phạm vi xem theo đơn vị và vai trò, quyền quản lý chỉ thuộc về HR, quản lý phiên bản, ẩn tài liệu thay vì xóa, và không để lộ tài liệu ngoài phạm vi xem (kể cả qua trợ lý). | [`document-rules.md`](document-rules.md) |
| Phân quyền | Hệ thống có 4 vai trò. Mỗi API được mô tả bằng một dòng trong ma trận, kèm điều kiện theo dữ liệu. | [Ma trận phân quyền](../security/access-control-matrix.md) |

## 9. Yêu cầu dữ liệu

Nội dung mục này đã được chuyển sang [SRS mục 5](../requirements/SRS.md#5-yêu-cầu-dữ-liệu), bao gồm nhóm dữ liệu, phân loại dữ liệu
và quy mô. Ở mức nghiệp vụ, CCCD, số tài khoản ngân hàng và lương được xem là dữ liệu nhạy cảm: chỉ HR được xem các dữ liệu này
và mọi lượt xem đều phải truy vết được (MT-3).

## 10. Yêu cầu phi chức năng

Nội dung mục này đã được chuyển sang [SRS mục 6](../requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr), gồm các yêu cầu từ `NFR-1`
đến `NFR-11`: hiệu năng, khả năng mở rộng, tính sẵn sàng, khả năng phục hồi, bảo mật, truy vết, chi phí, vận hành, bảo trì, khả
dụng và tuân thủ, kèm SLI/SLO/SLA và các kịch bản lỗi. Các con số trong NFR được suy ra từ quy mô doanh nghiệp ở mục 2.1 và các
mục tiêu ở mục 3.

## 11. Giả định, ràng buộc, phụ thuộc

**Giả định**

- Các con số về doanh nghiệp (2.000 nhân viên, 25 đơn vị, độ sẵn sàng 99,5%, chi phí staging không quá 50 USD/tháng theo NFR-7.1)
  là giả định của nhóm và cần được giảng viên xác nhận.
- Mỗi nhân viên có một email công ty duy nhất. Hệ thống dùng email này để khớp tài khoản đăng nhập với hồ sơ nhân viên.
- Doanh nghiệp áp dụng lịch nghỉ lễ giống khu vực công (Tết 5 ngày, Quốc khánh 1–2/9).

**Ràng buộc**

- Nhóm có 4 thành viên và làm dự án trong 10 tuần (28/9 – 7/12/2026). Từ tuần 7, chỉ TV1 viết code ứng dụng ([ADR-11](../architecture/adr/ADR-11-role-adjustment.md)).
- Nhóm dùng dịch vụ managed cho cơ sở dữ liệu, lưu trữ file và đăng nhập ([ADR-00](../architecture/adr/ADR-00-managed-services.md)), và không dùng Kubernetes ([ADR-06](../architecture/adr/ADR-06-availability-50-rps.md)). Lõi nghiệp vụ
  là một ứng dụng duy nhất theo kiến trúc modular monolith ([ADR-01](../architecture/adr/ADR-01-modular-monolith.md)); chỉ chức năng gửi thông báo và trợ lý chính sách được tách
  thành service riêng ([ADR-15](../architecture/adr/ADR-15-service-extraction.md)).
- Về ngân sách cloud, thẻ thanh toán của TV3 có hạn mức khoảng 60 USD (1.500.000 VNĐ). AWS Budgets được cấu hình để cảnh báo ở các
  mốc 25, 40 và 50 USD ([ADR-12](../architecture/adr/ADR-12-cloud-provider.md)).
- Việc xử lý dữ liệu cá nhân phải tuân thủ quy định về bảo vệ dữ liệu cá nhân của Việt Nam (Nghị định 13/2023/NĐ-CP và luật bảo vệ
  dữ liệu cá nhân mới). Nhóm cần đối chiếu các điều khoản cụ thể trước khi demo với dữ liệu thật; version 1 chỉ dùng dữ liệu giả lập.

**Phụ thuộc**

- Cloud provider là AWS, chạy trên tài khoản và thẻ thanh toán của TV3 ([ADR-12](../architecture/adr/ADR-12-cloud-provider.md)). API chạy trên ECS Fargate, vì AWS đã ngừng nhận
  tài khoản mới cho App Runner ([ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md)).
- Dịch vụ gửi email trên cloud là Amazon SES. Địa chỉ gửi phải được xác minh thì email mới tới được người nhận.
- Đối với nhà cung cấp AI cho trợ lý, ADMIN chọn Claude, Google Gemini hoặc DeepSeek và dán API key ngay trong ứng dụng (FR-6.4).
  Khi demo, nhóm cần một key còn hạn mức sử dụng. Nếu không có key, trợ lý chỉ trả về danh sách tài liệu liên quan.

## 12. Rủi ro

| Rủi ro | Ảnh hưởng | Cách giảm thiểu |
|---|---|---|
| Chỉ một người (TV1) viết code. | Cả nhóm bị chậm khi TV1 bận. | Chia nhỏ công việc; các thành viên khác phụ trách hạ tầng, kiểm thử và tài liệu. |
| Chi phí cloud vượt hạn mức thẻ. | Tài khoản bị khóa và nhóm mất môi trường staging. | Dùng AWS Budgets để cảnh báo; tắt tài nguyên ngoài giờ demo; chuẩn bị phương án dự phòng trên Azure. |
| Dữ liệu nhạy cảm bị lộ. | Doanh nghiệp vi phạm quy định và mất uy tín. | Mã hóa ở tầng ứng dụng, phân quyền hai lớp, ghi audit và lập threat model. |
| Biên bản kiểm thử không phản ánh lần chạy thật. | Lỗi lọt tới buổi demo. | Áp dụng quy tắc chỉ ghi kết quả của lần chạy thật, kèm ngày và commit; review trước khi merge. |
| Phạm vi công việc tuần 10–12 lớn (kho tài liệu, AI). | Không kịp hoàn thành trong tuần 13. | Ưu tiên các yêu cầu mức M trước. UC6 được thu gọn chỉ còn trợ lý (22/11), chức năng tìm tài liệu theo tiêu đề chuyển về UC5 (FR-5.4). Trợ lý có phương án dự phòng chỉ dùng tìm kiếm full-text ([ADR-16](../architecture/adr/ADR-16-policy-assistant.md)). Feature freeze ngày 2/12. |
| Email trên staging không tới người nhận vì địa chỉ gửi trên SES chưa được xác minh. | Không chứng minh được tiêu chí nghiệm thu 1 ("có gửi email") trên staging. | Xác minh địa chỉ gửi trước buổi demo. Trạng thái đơn không phụ thuộc vào email vì thông báo được gửi bất đồng bộ ([ADR-03](../architecture/adr/ADR-03-sync-workflow-async-notification.md)). Đặt cảnh báo DLQ trên CloudWatch. |
| Chi phí AI và tracing tăng ngoài dự kiến. | Vượt ngân sách. | ADMIN quản lý API key và giới hạn tần suất gọi trợ lý (NFR-5.21); theo dõi hóa đơn hằng ngày. |

## 13. Tiêu chí nghiệm thu version 1

Version 1 được xem là đạt khi thỏa mãn đồng thời năm tiêu chí sau:

1. Luồng nghỉ phép chạy được trên staging qua các bước tạo đơn → duyệt hoặc từ chối → hoàn tất, có gửi email và tuân thủ đúng
   BR-01 → BR-19.
2. Mọi yêu cầu mức **M** trong [SRS mục 4](../requirements/SRS.md#4-yêu-cầu-chức-năng-fr) đều đạt tiêu chí chấp nhận và có e2e test
   hoặc biên bản kiểm thử chức năng.
3. Mọi dòng trong ma trận phân quyền đều có ca kiểm thử cho cả trường hợp được phép và trường hợp bị chặn.
4. Load test (trên local và staging, tuần 13) đạt NFR-1 và NFR-3 ([SRS mục 6](../requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr)).
5. Chi phí thực tế của staging thấp hơn mức quy định trong NFR-7 ([SRS mục 6](../requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr)).

## 14. Ma trận truy vết

Nội dung mục này đã được chuyển sang [SRS mục 7](../requirements/SRS.md#7-kiểm-chứng-và-truy-vết) và được bổ sung thêm cột thiết kế
([SAD](../architecture/SAD.md)). Ma trận truy vết theo chuỗi: mục tiêu `MT-n` → yêu cầu `FR`/`NFR` → module và [ADR](../architecture/adr/README.md) → ca kiểm thử.

## 15. Vấn đề còn mở và quyết định đã chốt

### Quyết định đã chốt

| Vấn đề | Quyết định | Theo dõi |
|---|---|---|
| Thời gian lưu audit log và đơn nghỉ | Mốc retention nội bộ là 5 năm kể từ ngày kết thúc đối với đơn nghỉ và 5 năm kể từ lúc ghi đối với audit. Mốc này chưa được khẳng định là thời hạn luật định; HR và bộ phận pháp chế phải xác nhận trước khi lên production và áp dụng thời hạn bắt buộc dài hơn nếu có. Legal hold tạm dừng việc hủy dữ liệu. Dữ liệu hết hạn được xử lý bằng cách đưa vào archive bất biến, hoặc hủy hay khử định danh theo quy trình đã phê duyệt; ứng dụng không được cấp quyền xóa thông thường. | BR-13 trong [`leave-rules.md`](leave-rules.md); cần đồng bộ với [ADR-09](../architecture/adr/ADR-09-append-only-audit.md) và thiết kế retention trước khi lên production |
| Ai được xem lý do nghỉ ốm, thai sản | Chỉ nhân viên đứng tên đơn và HR được xem lý do chi tiết, trên mọi bề mặt hiển thị. Mỗi lần HR đọc lý do, hệ thống ghi audit nhưng không lưu giá trị lý do. Lý do và comment liên quan tới sức khỏe không được lộ qua audit (kể cả với quyền đọc audit của ADMIN), qua file export hay qua email. | BR-14 trong [`leave-rules.md`](leave-rules.md); cần lọc dữ liệu trong response và audit payload |
| Hủy đơn đã duyệt (21/11/2026) | Chủ đơn đề nghị hủy trước ngày bắt đầu, sau đó quản lý trực tiếp, người duyệt thay hoặc HR xác nhận. Với đơn đã qua bước HR duyệt thêm hoặc đơn của CEO, chỉ HR được xác nhận. | BR-08 |
| Chuyển phép năm (20–21/11/2026) | Phép năm N chưa dùng được chuyển sang năm N+1, dùng được tới hết ngày 31/12 năm N+1 và được trừ trước. Phần phép chuyển sang không được chuyển tiếp lần thứ hai. | BR-01 |
| Phạm vi UC6 (22/11/2026) | Trợ lý chỉ trả lời câu hỏi về chính sách và luôn kèm trích dẫn. Chức năng tìm đồng nghiệp thuộc UC2, chức năng tìm tài liệu thuộc UC5. | SRS 1.8, [ADR-16](../architecture/adr/ADR-16-policy-assistant.md) |
| MFA (17/11/2026) | MFA bắt buộc với HR và ADMIN. Trên staging, Cognito bắt buộc MFA với mọi tài khoản. | [ADR-17](../architecture/adr/ADR-17-authentication.md), NFR-5.4 |
| Cloud provider (8/11/2026, 30/11/2026) | Nhóm chọn AWS; API chạy trên ECS Fargate kèm ALB, phía sau CloudFront. | [ADR-12](../architecture/adr/ADR-12-cloud-provider.md), [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md) |
| Email nghỉ phép (T-16) | Tiêu đề và nội dung email chỉ thông báo chung, kèm link tới hộp thư chung cần đăng nhập. Nội dung email và URL không chứa thông tin nhận diện hay chi tiết đơn. Outbox và log cũng chỉ mang dữ liệu tối thiểu để định tuyến, không mang lý do, comment, loại phép hay ngày nghỉ khi không cần thiết. | BR-15 trong [`leave-rules.md`](leave-rules.md); cần cập nhật template, payload và kiểm thử |

### Còn mở

| Vấn đề | Người quyết định | Hạn |
|---|---|---|
| Doanh nghiệp có áp dụng các ngày hoán đổi, làm bù của khu vực công hay không. | TV2, TV4 | Trước khi có lịch năm 2027 |
| Hạn xử lý yêu cầu cập nhật hồ sơ (2 ngày làm việc) có loại trừ ngày lễ hay không; hiện hệ thống chỉ loại trừ cuối tuần. | TV2 | Trước khi lên production |

## 16. Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Quản lý trực tiếp | Người quản lý được ghi trên hồ sơ nhân viên, theo sơ đồ tổ chức. |
| Người duyệt thay | Quản lý được HR chỉ định để duyệt đơn thay trong một khoảng thời gian xác định (BR-06). |
| Số dư khả dụng | Số ngày được hưởng trừ đi số ngày đã dùng và số ngày đang chờ duyệt. |
| Trường nhạy cảm | Các trường CCCD, số tài khoản ngân hàng và lương. |
| Audit log | Nhật ký thao tác chỉ cho phép thêm mới và không được sửa trong thời hạn lưu. Khi hết hạn, dữ liệu được archive hoặc hủy theo chính sách retention đã phê duyệt và theo legal hold (BR-13). |
| MVP | Bản sản phẩm tối thiểu nộp ở tuần 13 (version 1). |
| Yêu cầu cập nhật hồ sơ | Đề xuất sửa hồ sơ do nhân viên gửi; nội dung chỉ được ghi vào hồ sơ sau khi HR duyệt. |
| HR duyệt thêm | Bước duyệt thứ hai do HR thực hiện sau quản lý, áp dụng cho các loại phép được cấu hình (BR-16). |
| Phép chuyển sang | Phần phép năm chưa dùng của năm trước, được dùng tới hết năm sau (BR-01). |
| MFA | Xác thực hai lớp: ngoài mật khẩu, người dùng còn phải nhập mã từ ứng dụng xác thực trên điện thoại. |
| Trợ lý chính sách | Chức năng hỏi đáp bằng ngôn ngữ tự nhiên; câu trả lời dựa trên những tài liệu mà người hỏi được xem và có trích dẫn (UC6). |
| ADR | Architecture Decision Record: bản ghi một quyết định kiến trúc. |
