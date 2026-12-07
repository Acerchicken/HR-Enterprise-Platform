# Business Requirement Description (BRD) – HRHelper (HR Enterprise Platform)

| Mục | Nội dung |
|---|---|
| Dự án | HRHelper – HR Enterprise Platform (trước tuần 9 gọi là Enterprise HR Platform) – môn Cloud Application Development |
| Phiên bản tài liệu | 2.2 |
| Ngày | 3/12/2026 (tuần 13) |
| Người soạn | TV1 (Dương), tổng hợp từ tài liệu của cả nhóm tuần 4–9 |
| Trạng thái | Bản nộp, chờ nhóm và giảng viên góp ý |
| Tài liệu tiếp theo | [SRS – đặc tả yêu cầu phần mềm](../requirements/SRS.md) → [Kiến trúc hệ thống](../architecture/SAD-1-system-architecture.md) · [Kiến trúc phần mềm](../architecture/SAD-2-software-architecture.md) |
| Tài liệu liên quan | [Business rule nghỉ phép](leave-rules.md) · [Danh mục loại phép, ngày lễ](leave-types-holidays.md) · [Quy tắc kho tài liệu](document-rules.md) · [Quy tắc toàn vẹn tổ chức và hồ sơ](org-integrity-rules.md) · [Ma trận phân quyền](../security/access-control-matrix.md) · [Ca kiểm thử](leave-test-cases.md) · [API](../openapi.yaml) |

**Lịch sử thay đổi**

| Phiên bản | Ngày | Nội dung |
|---|---|---|
| 1.0 | 6/11/2026 | Bản đầu tiên, gom problem statement, functional requirements, NFR (tuần 5), data model (tuần 6), business rule (tuần 8–9) vào một tài liệu |
| 1.1 | 11/11/2026 | Chốt retention đơn nghỉ/audit, quyền xem lý do nghỉ ốm/thai sản và nội dung email (BR-13 → BR-15) |
| 2.0 | 12/11/2026 | Tách yêu cầu chức năng (mục 7), dữ liệu (mục 9), phi chức năng (mục 10) và ma trận truy vết (mục 14) sang [SRS](../requirements/SRS.md) theo ISO/IEC/IEEE 29148. BRD chỉ giữ yêu cầu ở mức nghiệp vụ; số mục giữ nguyên để link cũ không gãy |
| 2.1 | 26/11/2026 | UC5 thêm FR-5.4: nhân viên tìm tài liệu theo từ khóa (use case "Employee self-service search" của đề bài) |
| 2.2 | 3/12/2026 | Đối chiếu với SRS 2.1, ADR-14 → ADR-19 và code trên `dev`: thêm UC8 (đăng nhập và tài khoản) vào phạm vi; hủy đơn đã duyệt theo đề nghị (BR-08) và HR duyệt thêm (BR-16) đã vào phạm vi, cập nhật quy trình TO-BE; số FR theo SRS (57); nhân viên sửa hồ sơ qua yêu cầu cập nhật; ràng buộc chi phí theo NFR-7.1; chốt cloud provider, dịch vụ email, nhà cung cấp AI; thêm rủi ro email staging |

**Cách đọc tài liệu:** BRD trả lời **doanh nghiệp cần gì và vì sao**: bối cảnh, mục tiêu, phạm vi, người dùng, quy trình,
business rule, rủi ro, nghiệm thu. **Hệ thống phải làm gì, đo thế nào** nằm ở [SRS](../requirements/SRS.md); **hệ thống được xây thế nào**
nằm ở kiến trúc hệ thống và kiến trúc phần mềm (SAD). Mã truy vết: `MT-n` mục tiêu kinh doanh (tài liệu này), `BR-nn` business
rule ([`leave-rules.md`](leave-rules.md)), `FR-x.y` và `NFR-n` yêu cầu chức năng và phi chức năng (SRS).

---

## 1. Tóm tắt

Doanh nghiệp (giả định) khoảng 2.000 nhân viên đang quản lý hồ sơ nhân sự bằng Excel và duyệt đơn nghỉ phép qua email. Hồ
sơ bị phân tán, đơn từ bị thất lạc, việc duyệt diễn ra chậm và doanh nghiệp không truy vết được ai đã xem hay sửa dữ liệu nhạy cảm.

HRHelper (HR Enterprise Platform) là ứng dụng web nội bộ chạy trên cloud, giúp tập trung **hồ sơ nhân viên, sơ đồ tổ chức, quy trình nghỉ
phép, kho tài liệu chính sách và lịch sử thao tác** vào một nơi. Hệ thống phân quyền theo vai trò và theo quan hệ quản lý, mã hóa
dữ liệu nhạy cảm và ghi audit mọi thao tác quan trọng.

Bản MVP (version 1) gồm 8 use case (UC1 → UC7 theo đề bài, thêm UC8 đăng nhập và tài khoản từ 17/11/2026), trong đó
**luồng nghỉ phép được làm sâu từ đầu đến cuối** (ADR-05). Các chức năng tính lương, chấm công và
tuyển dụng nằm ngoài phạm vi.

## 2. Bối cảnh và vấn đề

### 2.1 Doanh nghiệp (giả định)

| Chỉ số | Giá trị |
|---|---|
| Số nhân viên | ~2.000 (dự phòng tăng tới 10.000) |
| Đơn vị tổ chức | 25, dạng cây có loại đơn vị (ADR-14): Công ty (CEO) → Trung tâm (Giám đốc) → Phòng (Trưởng, Phó phòng) → Nhóm (Trưởng nhóm); phòng có thể nằm thẳng dưới Công ty |
| Văn phòng | 3: Hà Nội, Đà Nẵng, TP.HCM |
| Quản lý trực tiếp | ~150 |
| Nhân sự HR | ~15 |

### 2.2 Hiện trạng (AS-IS)

```mermaid
flowchart LR
  A[Nhân viên gửi email xin nghỉ] --> B[Quản lý đọc email, trả lời đồng ý/không]
  B --> C[Nhân viên chuyển tiếp cho HR]
  C --> D[HR cập nhật số ngày phép trong Excel]
```

| Vấn đề | Hậu quả |
|---|---|
| Hồ sơ nhân viên nằm ở nhiều file Excel, nhiều người giữ | Dữ liệu lệch nhau, không biết bản nào đúng |
| Đơn nghỉ đi qua email | Đơn thất lạc, duyệt mất khoảng 3 ngày, không ai biết đơn đang ở bước nào |
| Số dư phép tính tay | Sai số dư, nhân viên nghỉ vượt quỹ phép |
| Dữ liệu nhạy cảm (CCCD, tài khoản ngân hàng, lương) nằm trong file dùng chung | Không kiểm soát được ai xem, không có lịch sử |
| Tài liệu chính sách gửi qua email | Nhân viên không biết bản mới nhất, phải hỏi HR |

## 3. Mục tiêu kinh doanh

| Mã | Mục tiêu | Chỉ số đo | Hiện tại | Mục tiêu | Cách đo |
|---|---|---|---|---|---|
| MT-1 | Hồ sơ và tổ chức tập trung | Tỷ lệ nhân viên có hồ sơ trên hệ thống, đúng một quản lý trực tiếp | Không đo được (Excel) | 100% | Truy vấn dữ liệu nhân viên `ACTIVE` |
| MT-2 | Duyệt đơn nghỉ phép nhanh | Thời gian từ khi gửi đơn tới khi có quyết định | ~3 ngày | < 1 ngày làm việc | `leave_request_history`: thời điểm `SUBMITTED` → `APPROVED/REJECTED` |
| MT-3 | Kiểm soát dữ liệu nhạy cảm | Tỷ lệ lượt đọc/sửa trường nhạy cảm và lượt duyệt được ghi audit | 0% | 100% | Đối chiếu audit log với e2e test |
| MT-4 | Nhân viên tự phục vụ | Câu hỏi về thông tin, chính sách phải gửi HR | Không đo | Giảm rõ rệt (đo khi có kho tài liệu) | Số lượt tra cứu danh bạ, tài liệu, trợ lý |

## 4. Phạm vi

### 4.1 Trong phạm vi version 1 (MVP, đến tuần 13 – 7/12/2026)

| Use case | Nội dung | Mục tiêu |
|---|---|---|
| UC1 Hồ sơ nhân viên | Xem hồ sơ theo mức (danh bạ, cá nhân, đầy đủ); nhân viên đề xuất cập nhật, HR duyệt; file hồ sơ; trường nhạy cảm chỉ HR | MT-1, MT-3 |
| UC2 Thông tin tổ chức | Cây đơn vị Công ty, Trung tâm, Phòng, Nhóm; sơ đồ tổ chức, quản lý trực tiếp, chức danh, điều chuyển, quá trình công tác, trưởng/phó mọi cấp | MT-1 |
| UC3 Tạo đơn nghỉ | Nhân viên tạo, gửi, hủy đơn; xem số dư (gồm phép năm chuyển sang); HR, quản lý tạo đơn hộ | MT-2 |
| UC4 Duyệt đơn | Quản lý trực tiếp hoặc người duyệt thay duyệt/từ chối; HR duyệt thêm với một số loại phép; hủy đơn đã duyệt theo đề nghị; HR hoàn tất | MT-2 |
| UC5 Kho tài liệu | HR đăng tài liệu chính sách, phân phạm vi xem, phiên bản; nhân viên tìm tài liệu theo tiêu đề | MT-4 |
| UC6 Trợ lý chính sách | Nhân viên hỏi đáp bằng câu tự nhiên, câu trả lời kèm trích dẫn tài liệu mình được xem (thu gọn 22/11/2026) | MT-4 |
| UC7 Lịch sử thao tác | Audit log append-only, tra cứu cho HR/Admin | MT-3 |
| UC8 Đăng nhập và tài khoản | Đăng nhập một lần, quên mật khẩu, MFA bắt buộc cho HR và ADMIN; tài khoản tạo khi HR tạo hồ sơ, khóa khi nghỉ việc; ADMIN cấp, thu hồi vai trò HR, ADMIN (thêm 17/11/2026) | MT-3 |

### 4.2 Ngoài phạm vi version 1

- Hệ thống không làm tính lương, chấm công, tuyển dụng và đánh giá năng lực (ADR-05).
- Hệ thống không xuất dữ liệu nghỉ phép sang hệ thống Payroll (nhóm chỉ mô phỏng bằng file nếu còn thời gian).
- Hệ thống không điều chỉnh số dư khi nhân viên nghỉ ít hơn đơn đã duyệt sau ngày bắt đầu (HR xác minh thực tế nghỉ, BR-07, BR-08). Việc hủy đơn
  đã duyệt **trước** ngày bắt đầu theo đề nghị của chủ đơn đã nằm trong phạm vi (BR-08, chốt 21/11/2026).
- Hệ thống không thanh toán tiền phép chưa nghỉ khi nhân viên nghỉ việc (BR-01).
- Nhóm không làm ứng dụng di động riêng, không hỗ trợ đa ngôn ngữ và đa doanh nghiệp.
- Nhóm không dựng production nhiều vùng (multi-AZ); version 1 chạy staging trên một vùng (ADR-06).

## 5. Stakeholder và người dùng

| Vai trò | Số lượng | Nhu cầu chính | Phạm vi dữ liệu được xem |
|---|---|---|---|
| Nhân viên (EMPLOYEE) | ~2.000 | Xem hồ sơ của mình, đề xuất cập nhật (liên hệ, thân nhân, chuyên môn, tài khoản ngân hàng…; HR duyệt); tạo, theo dõi, hủy đơn; tra cứu danh bạ, tài liệu, hỏi trợ lý chính sách | Dữ liệu của mình + danh bạ |
| Quản lý trực tiếp (MANAGER) | ~150 | Duyệt đơn của cấp dưới; xem thông tin cá nhân của cấp dưới | Thêm thông tin cá nhân của cấp dưới trực tiếp (không có trường nhạy cảm) |
| HR | ~15 | Quản lý hồ sơ, duyệt yêu cầu cập nhật, điều chuyển, đơn vị và chức danh; duyệt thêm và hoàn tất đơn; đăng tài liệu; xem audit | Toàn bộ hồ sơ, kể cả trường nhạy cảm (mỗi lần xem ghi audit) |
| Quản trị hệ thống (ADMIN) | 2–3 | Cấp, thu hồi vai trò HR, ADMIN; đơn vị tổ chức; cấu hình trợ lý AI (nhà cung cấp, API key); xem audit | Không xem hồ sơ cá nhân hay trường nhạy cảm của người khác |
| Ban giám đốc | – | Báo cáo tổng hợp | Ngoài phạm vi version 1 |
| Bộ phận Payroll | – | Nhận dữ liệu nghỉ phép | Ngoài phạm vi version 1 |

Vai trò MANAGER không gán tay mà **suy ra từ sơ đồ tổ chức**: người có ít nhất một cấp dưới đang làm việc là MANAGER (ADR-10).
HR và ADMIN được ADMIN gán trong ứng dụng, có lý do và ghi audit (ADR-18).

## 6. Quy trình nghiệp vụ mục tiêu (TO-BE): nghỉ phép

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

Mỗi bước đều được ghi lịch sử (ai, lúc nào, từ trạng thái nào sang trạng thái nào, ghi chú) và audit log trong cùng giao dịch với thay
đổi dữ liệu. Business rule chi tiết BR-01 → BR-19 nằm trong [`leave-rules.md`](leave-rules.md).

## 7. Yêu cầu chức năng

Phần này đã chuyển sang [SRS mục 4](../requirements/SRS.md#4-yêu-cầu-chức-năng-fr). SRS 2.1 (26/11/2026) có 57 yêu cầu `FR-x.y` còn hiệu lực,
mỗi yêu cầu có mức ưu tiên MoSCoW, tiêu chí chấp nhận và trạng thái trên `dev`.

| Use case (mục 4.1) | Yêu cầu trong SRS |
|---|---|
| UC1 Hồ sơ nhân viên | FR-1.1 → FR-1.14 |
| UC2 Thông tin tổ chức | FR-2.1 → FR-2.10 |
| UC3 Tạo đơn nghỉ | FR-3.1 → FR-3.8 |
| UC4 Duyệt đơn | FR-4.1 → FR-4.9 |
| UC5 Kho tài liệu chính sách | FR-5.1 → FR-5.4 |
| UC6 Trợ lý chính sách | FR-6.3, FR-6.4 (FR-6.1, FR-6.2 bỏ ngày 22/11/2026) |
| UC7 Lịch sử thao tác | FR-7.1 → FR-7.3 |
| UC8 Đăng nhập và tài khoản | FR-8.1 → FR-8.7 |

## 8. Business rule

| Nhóm | Quy tắc | Nguồn |
|---|---|---|
| Nghỉ phép | BR-01 số dư, phép năm, chuyển phép sang năm sau · BR-02 trùng lịch · BR-03 ngày làm việc, ngày lễ · BR-04 nửa ngày · BR-05 người duyệt hợp lệ · BR-06 người duyệt thay · BR-07, BR-08 hủy đơn · BR-09 từ chối · BR-10 HR hoàn tất · BR-11 lịch sử và thao tác lặp · BR-12 tạo đơn hộ · BR-13 retention · BR-14 quyền xem lý do sức khỏe · BR-15 email tối thiểu · BR-16 HR duyệt thêm · BR-17 nhắc đơn chờ · BR-18 hạn mức nghỉ ốm · BR-19 thay đổi lịch lễ | [`leave-rules.md`](leave-rules.md) |
| Loại phép | 8 loại: phép năm, nghỉ ốm, cưới, con cưới, tang, thai sản (nữ, nam), không lương; số ngày, có lương hay không, giấy tờ | [`leave-types-holidays.md`](leave-types-holidays.md) |
| Ngày lễ | Danh sách ngày lễ 2026 theo Bộ luật Lao động và thông báo của Bộ Nội vụ; ngày lễ không trừ phép | [`leave-types-holidays.md`](leave-types-holidays.md) |
| Hồ sơ | Nhân viên không sửa thẳng hồ sơ: gửi yêu cầu cập nhật cho một số mục, HR duyệt trong 2 ngày làm việc; trường nhạy cảm chỉ HR; không cho nghỉ việc khi còn cấp dưới; audit trường cá nhân chỉ ghi tên trường | [Quy tắc toàn vẹn tổ chức và hồ sơ](org-integrity-rules.md) |
| Tổ chức | Cây đơn vị Công ty → Trung tâm → Phòng → Nhóm, trưởng và phó mọi cấp, ngừng hoạt động thay cho xóa; mỗi nhân viên đúng một quản lý trực tiếp, trừ CEO | [Quy tắc toàn vẹn tổ chức](org-integrity-rules.md), ADR-14, issue #22 |
| Kho tài liệu | DR-01 → DR-08: file hợp lệ, phạm vi xem theo đơn vị và vai trò, chỉ HR quản lý, phiên bản, ẩn thay cho xóa, không lộ tài liệu ngoài phạm vi (cả qua trợ lý) | [`document-rules.md`](document-rules.md) |
| Phân quyền | 4 vai trò, mỗi API một dòng, điều kiện theo dữ liệu | [Ma trận phân quyền](../security/access-control-matrix.md) |

## 9. Yêu cầu dữ liệu

Phần này đã chuyển sang [SRS mục 5](../requirements/SRS.md#5-yêu-cầu-dữ-liệu) (nhóm dữ liệu, phân loại, quy mô). Ở mức nghiệp vụ, CCCD, số tài khoản
ngân hàng và lương là dữ liệu nhạy cảm, chỉ HR được xem và mọi lượt xem phải truy vết được (MT-3).

## 10. Yêu cầu phi chức năng

Phần này đã chuyển sang [SRS mục 6](../requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr) (`NFR-1` → `NFR-11`: hiệu năng, mở rộng, sẵn sàng, phục hồi, bảo mật,
truy vết, chi phí, vận hành, bảo trì, khả dụng, tuân thủ; kèm SLI/SLO/SLA và kịch bản lỗi). Các con số NFR được suy ra từ quy mô doanh nghiệp ở mục 2.1 và mục tiêu ở mục 3.

## 11. Giả định, ràng buộc, phụ thuộc

**Giả định**
- Các con số doanh nghiệp (2.000 nhân viên, 25 đơn vị, 99,5%, chi phí staging ≤ 50 USD/tháng theo NFR-7.1) là giả định của
  nhóm, cần giảng viên xác nhận.
- Mỗi nhân viên có một email công ty duy nhất; hệ thống dùng email này để khớp tài khoản đăng nhập với hồ sơ.
- Doanh nghiệp áp dụng lịch nghỉ lễ như khu vực công (Tết 5 ngày, Quốc khánh 1–2/9).

**Ràng buộc**
- Nhóm có 4 người và làm trong 10 tuần (28/9 – 7/12/2026); từ tuần 7 chỉ TV1 viết code ứng dụng (ADR-11).
- Nhóm dùng dịch vụ managed cho database, lưu file và đăng nhập (ADR-00) và không dùng Kubernetes (ADR-06). Lõi nghiệp vụ là một ứng dụng
  (modular monolith, ADR-01); chỉ gửi thông báo và trợ lý chính sách tách thành service riêng (ADR-15).
- Về ngân sách cloud, thẻ thanh toán của TV3 có hạn mức ~60 USD (1.500.000 VNĐ); AWS Budgets cảnh báo ở các mốc 25/40/50 USD (ADR-12).
- Dữ liệu cá nhân phải tuân thủ quy định bảo vệ dữ liệu cá nhân của Việt Nam (Nghị định 13/2023/NĐ-CP và luật bảo vệ dữ liệu
  cá nhân mới); nhóm cần đối chiếu điều khoản cụ thể trước khi demo với dữ liệu thật. Version 1 chỉ dùng dữ liệu giả lập.

**Phụ thuộc**
- Cloud provider là AWS, dùng tài khoản và thẻ của TV3 (ADR-12; API chạy trên ECS Fargate sau khi AWS ngừng App Runner với
  tài khoản mới, ADR-19).
- Dịch vụ gửi email trên cloud là Amazon SES; địa chỉ gửi phải được xác minh thì email mới tới người nhận.
- Về nhà cung cấp AI cho trợ lý, ADMIN chọn Claude, Google Gemini hoặc DeepSeek và dán API key trong ứng dụng (FR-6.4); nhóm cần
  một key còn hạn mức khi demo. Nếu không có key, trợ lý chỉ trả về danh sách tài liệu liên quan.

## 12. Rủi ro

| Rủi ro | Ảnh hưởng | Cách giảm |
|---|---|---|
| Chỉ một người viết code (TV1) | Chậm cả nhóm khi TV1 bận | Phân nhỏ việc; thành viên khác lo hạ tầng, kiểm thử, tài liệu |
| Chi phí cloud vượt hạn mức thẻ | Tài khoản bị khóa, mất staging | AWS Budgets cảnh báo; tắt tài nguyên ngoài giờ demo; phương án dự phòng Azure |
| Lộ dữ liệu nhạy cảm | Vi phạm quy định, mất uy tín | Mã hóa tầng ứng dụng, phân quyền hai lớp, audit, threat model |
| Biên bản kiểm thử không phản ánh lần chạy thật | Lỗi lọt tới demo | Quy tắc chỉ ghi kết quả đã chạy, có ngày và commit; review trước khi merge |
| Phạm vi tuần 10–12 lớn (tài liệu, AI) | Không kịp tuần 13 | Ưu tiên M trước; UC6 thu gọn còn trợ lý (22/11), tìm tài liệu theo tiêu đề chuyển về UC5 (FR-5.4); trợ lý có bản cắt chỉ dùng full-text (ADR-16); feature freeze 2/12 |
| Email trên staging không tới người nhận (địa chỉ gửi SES chưa xác minh) | Tiêu chí nghiệm thu 1 ("có email") không chứng minh được trên staging | Xác minh địa chỉ gửi trước demo; trạng thái đơn không phụ thuộc email (thông báo bất đồng bộ, ADR-03); cảnh báo DLQ trên CloudWatch |
| Chi phí AI, tracing tăng ngoài dự kiến | Vượt ngân sách | ADMIN quản lý API key và giới hạn tần suất trợ lý (NFR-5.21); theo dõi hóa đơn hằng ngày |

## 13. Tiêu chí nghiệm thu version 1

1. Luồng nghỉ phép chạy được trên staging theo các bước tạo → duyệt/từ chối → hoàn tất, có gửi email và đúng BR-01 → BR-19.
2. Mọi yêu cầu mức **M** ở [SRS mục 4](../requirements/SRS.md#4-yêu-cầu-chức-năng-fr) đạt tiêu chí chấp nhận, có e2e test hoặc biên bản kiểm thử chức năng.
3. Mọi dòng của ma trận phân quyền đều có ca kiểm thử cho trường hợp được phép và trường hợp bị chặn.
4. Load test (local và staging, tuần 13) đạt NFR-1, NFR-3 (SRS mục 6).
5. Chi phí staging thực tế thấp hơn mức NFR-7 (SRS mục 6).

## 14. Ma trận truy vết

Phần này đã chuyển sang [SRS mục 7](../requirements/SRS.md#7-kiểm-chứng-và-truy-vết) và có thêm cột thiết kế (SAD), theo chuỗi mục tiêu `MT-n` → yêu cầu `FR`/`NFR` →
module, ADR → ca kiểm thử.

## 15. Vấn đề còn mở và quyết định đã chốt

### Quyết định đã chốt

| Vấn đề | Quyết định | Theo dõi |
|---|---|---|
| Thời gian lưu audit log và đơn nghỉ | Mốc retention nội bộ: đơn nghỉ 5 năm từ khi kết thúc; audit 5 năm từ lúc ghi. Chưa khẳng định là thời hạn luật định; HR/pháp chế phải xác nhận trước production và áp dụng thời hạn bắt buộc dài hơn. Legal hold tạm dừng hủy; xử lý hết hạn qua archive bất biến hoặc hủy/khử định danh được phê duyệt, không cho ứng dụng quyền xóa thông thường. | BR-13 trong [`leave-rules.md`](leave-rules.md); đồng bộ ADR-09 và thiết kế retention trước production |
| Ai được xem lý do nghỉ ốm/thai sản | Chỉ nhân viên đứng tên đơn và HR xem lý do chi tiết trên mọi bề mặt; HR đọc tạo audit không chứa giá trị lý do. Không để lộ lý do/comment sức khỏe qua audit (kể cả quyền đọc audit của ADMIN), export hoặc email. | BR-14 trong [`leave-rules.md`](leave-rules.md); cần lọc response và audit payload |
| Hủy đơn đã duyệt (21/11/2026) | Chủ đơn đề nghị hủy trước ngày bắt đầu; quản lý trực tiếp, người duyệt thay hoặc HR xác nhận; đơn đã qua HR duyệt thêm hoặc đơn của CEO thì chỉ HR xác nhận | BR-08 |
| Chuyển phép năm (20–21/11/2026) | Phép năm N chưa dùng chuyển sang N+1, dùng tới 31/12 năm N+1, trừ trước, không chuyển lần hai | BR-01 |
| Phạm vi UC6 (22/11/2026) | Trợ lý chỉ trả lời câu hỏi chính sách, có trích dẫn; tìm đồng nghiệp thuộc UC2, tìm tài liệu thuộc UC5 | SRS 1.8, ADR-16 |
| MFA (17/11/2026) | Bắt buộc với HR và ADMIN (staging: Cognito bắt buộc mọi tài khoản) | ADR-17, NFR-5.4 |
| Cloud provider (8/11/2026, 30/11/2026) | AWS; API chạy trên ECS Fargate + ALB sau CloudFront | ADR-12, ADR-19 |
| Email nghỉ phép (T-16) | Subject/body chỉ báo chung và link inbox chung cần đăng nhập; không có thông tin nhận diện/chi tiết đơn trong nội dung hay URL. Outbox/log cũng chỉ mang dữ liệu tối thiểu để định tuyến, không mang lý do, comment, loại phép hoặc ngày nghỉ không cần thiết. | BR-15 trong [`leave-rules.md`](leave-rules.md); cần cập nhật template, payload và kiểm thử |

### Còn mở

| Vấn đề | Ai quyết định | Hạn |
|---|---|---|
| Ngày hoán đổi làm bù của khu vực công có áp dụng cho doanh nghiệp không | TV2, TV4 | Trước khi có lịch 2027 |
| Hạn xử lý yêu cầu cập nhật hồ sơ (2 ngày làm việc) có trừ ngày lễ không; hiện chỉ trừ cuối tuần | TV2 | Trước production |

## 16. Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Quản lý trực tiếp | Người quản lý được ghi trên hồ sơ nhân viên trong sơ đồ tổ chức |
| Người duyệt thay | Quản lý được HR chỉ định thay quyền duyệt trong một khoảng ngày (BR-06) |
| Số dư khả dụng | Được hưởng − đã dùng − đang chờ duyệt |
| Trường nhạy cảm | CCCD, số tài khoản ngân hàng, lương |
| Audit log | Nhật ký thao tác chỉ được thêm; không sửa trong thời hạn lưu. Hết hạn thì archive/hủy theo retention được phê duyệt và legal hold (BR-13) |
| MVP | Bản sản phẩm tối thiểu nộp ở tuần 13 (version 1) |
| Yêu cầu cập nhật hồ sơ | Đề xuất sửa hồ sơ của nhân viên, chỉ ghi vào hồ sơ sau khi HR duyệt |
| HR duyệt thêm | Bước duyệt thứ hai của HR sau quản lý, với loại phép được cấu hình (BR-16) |
| Phép chuyển sang | Phần phép năm chưa dùng của năm trước, dùng được tới hết năm sau (BR-01) |
| MFA | Xác thực hai lớp: ngoài mật khẩu còn nhập mã từ ứng dụng trên điện thoại |
| Trợ lý chính sách | Chức năng hỏi đáp bằng câu tự nhiên, trả lời dựa trên tài liệu người hỏi được xem, có trích dẫn (UC6) |
| ADR | Architecture Decision Record: bản ghi một quyết định kiến trúc |
