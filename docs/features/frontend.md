# Giao diện chung (frontend)

> Phiên bản 1.5 – 26/11/2026 (1.5: số việc chờ `GET /me/todo-counts` cho chuông, dải "Việc cần làm", tab trang "Việc cần duyệt"; file hồ sơ và ảnh đại diện duyệt trong tab "Sửa hồ sơ"; 1.4: bản vẽ UC2 → UC7, mục 10.8; 1.1: bản vẽ giao diện mục 10; 1.2: gộp mọi loại duyệt vào trang "Việc cần duyệt", mục 2.4; 1.3: ô tìm kiếm trên nav bar chỉ tìm đồng nghiệp, tìm tài liệu và trợ lý AI chuyển vào trang "Tra cứu tài liệu"; chốt `lucide-react`). Áp dụng cho mọi tính năng UC1 → UC7. Bộ tài liệu: [`docs/README.md`](../README.md).
> Mỗi UC chỉ mô tả màn hình riêng của mình ở mục 9 trong `spec.md` và dẫn về file này cho phần dùng chung.
> Mục còn ghi **Chưa có** là phần code chưa làm; tiêu chí `AC-0.x.y` được dùng cho các PR giao diện như `AC` của từng UC.

## 1. Cách chia tài liệu giao diện

Tài liệu giao diện được chia thành **hai tầng**, giống cách các nhóm sản phẩm thường làm (design system cộng màn hình theo tính năng):

| Tầng | Ở đâu | Nội dung |
|---|---|---|
| Dùng chung | File này | Khung ứng dụng (nav bar, trang chủ), điều hướng và URL, popup hồ sơ, màu và thành phần dùng lại, quy tắc tải dữ liệu, hiển thị lỗi, khả năng truy cập, kích thước màn hình |
| Theo tính năng | `UCn-*/spec.md` mục 9 | Màn hình, trường, nút, API của riêng tính năng đó |

Lý do là nếu chỉ viết trong từng UC thì nav bar, màu và cách báo lỗi bị chép 7 lần và lệch nhau. Nếu chỉ viết một file chung
thì người làm một tính năng phải đọc cả file dài. Hai tầng giữ mỗi quy tắc ở đúng một chỗ.

## 2. Khung ứng dụng

### 2.1 Nav bar (thanh trên cùng, mọi trang)

| Vị trí | Thành phần | Hành vi | Trạng thái |
|---|---|---|---|
| Trái | Logo HRHelper | Bấm về trang chủ `/` | Đã có (#80) |
| Giữa | Ô tìm đồng nghiệp | **Chỉ tìm đồng nghiệp** theo tên, email, mã (UC2 AC-2.1.6 → AC-2.1.9); không tìm tài liệu. Gõ từ 2 ký tự, chờ 300 ms sau phím cuối mới gọi `GET /employees?q=&size=5`. Phím tắt `/` hoặc `Ctrl+K` để vào ô. Chọn một đồng nghiệp thì mở thẻ xem nhanh (mục 4.1). Enter thì sang Danh bạ `/directory?q=`. Trợ lý AI nằm ở trang "Tra cứu tài liệu" (mục 2.2), không có trên nav bar | Đã có (`SearchBox.tsx`) |
| Phải | Chuông thông báo | Số việc đang chờ mình: đơn chờ duyệt (quản lý), yêu cầu cập nhật hồ sơ chờ duyệt (HR), yêu cầu của mình bị từ chối. Bấm mở danh sách ngắn, mỗi dòng dẫn tới trang xử lý. Số lấy từ `GET /me/todo-counts`, tải lại mỗi lần đổi trang | Đã có (`feat/approvals-todo-counts`) |
| Phải | Ảnh đại diện | Bấm mở menu: tên, vai trò; "Hồ sơ của tôi" (mở popup hồ sơ của mình); "Đăng xuất". Chưa có ảnh thì hiện chữ cái đầu | **Chưa có** (hiện là tên, nhãn vai trò, nút Đăng xuất) |

Trên điện thoại (dưới 640 px), ô tìm kiếm thu lại thành biểu tượng kính lúp; khi bấm vào, ô tìm kiếm mở ra toàn màn hình.

### 2.2 Trang chủ `/`

Trang chủ gồm các phần sau, từ trên xuống:

1. **Lời chào và "Việc cần làm"**: "Chào {tên}", rồi một dải thẻ nhỏ cho việc đang chờ người dùng (ví dụ "3 đơn chờ bạn
   duyệt", "2 yêu cầu cập nhật hồ sơ chờ HR"). Nếu không có việc gì thì dải này bị ẩn. Thẻ "yêu cầu của bạn bị từ chối", "chờ HR" mở popup hồ sơ
   của mình. Đã có (`feat/approvals-todo-counts`)
2. **Ô chức năng chính**: lưới các ô, mỗi ô có biểu tượng, tên, mô tả một dòng và số việc chờ (nếu có). Khi bấm vào, người dùng sang trang của
   chức năng, riêng "Hồ sơ của tôi" mở popup hồ sơ (mục 4). Đã có (#80)
3. **Số dư phép năm** dạng một dòng ngắn ("Còn 7 ngày phép năm"); khi bấm vào, người dùng sang trang Nghỉ phép. Đã có (#80)

**Ô chức năng theo vai trò** (chỉ hiện ô người dùng được dùng; ô chức năng chưa làm vẫn hiện, tên màu đỏ và nhãn "Chưa có"):

| Ô | Đi tới | Ai thấy | UC |
|---|---|---|---|
| Hồ sơ của tôi | Popup hồ sơ của mình | Mọi người có hồ sơ | UC1 |
| Đăng ký nghỉ | `/leave/new` | Mọi người có hồ sơ | UC3 |
| Đơn nghỉ của tôi | `/leave` | Mọi người có hồ sơ | UC3 |
| Việc cần duyệt | `/approvals` (mục 2.4) | Quản lý, người duyệt thay, HR | UC1, UC4 |
| Danh bạ | `/directory` | Mọi người | UC2 |
| Sơ đồ tổ chức | `/org` (HR, ADMIN: thêm, sửa đơn vị; HR: `/org/positions` chức danh) | Mọi người | UC2 |
| Tra cứu tài liệu | `/documents`: một trang gồm danh sách tài liệu (UC5) và khung hỏi trợ lý AI (UC6 FR-6.3). Không có ô tìm trong nội dung tài liệu (bỏ FR-6.2 ngày 22/11) | Mọi người | UC5, UC6 |
| Quản lý nhân viên | `/employees/new`, danh bạ ở chế độ HR | HR | UC1 |
| Đăng tài liệu | `/documents/manage` | HR | UC5 |
| Lịch sử thao tác | `/audit` | HR, ADMIN | UC7 |
| Cấu hình trợ lý | `/admin/assistant`: chọn nhà cung cấp AI, model, API key | ADMIN | UC6 |

Lưới có 4 cột trên màn hình rộng, 3 cột trên máy tính bảng và 2 cột trên điện thoại. Thứ tự các ô cố định như bảng để người dùng nhớ
vị trí.

### 2.3 Trang chức năng

Mỗi chức năng là một trang riêng có URL riêng (như bảng trên), có tiêu đề trang và nút quay về trang chủ. Nav bar luôn nằm ở trên.
Nút Back của trình duyệt đưa người dùng quay về trang trước.

### 2.4 Trang "Việc cần duyệt" `/approvals`

Mọi việc người dùng phải duyệt nằm ở **một trang, chia tab theo loại**, thay vì mỗi loại một trang riêng. Đây là cách các hệ
thống HR lớn làm (hộp duyệt chung kiểu "Inbox", "Approvals"): người duyệt không phải nhớ nhiều chỗ, chuông và dải "Việc cần làm"
chỉ cần dẫn về một nơi. Nhóm chỉ gộp **giao diện**, không gộp **nghiệp vụ**: quyền, trạng thái, quy tắc của từng loại vẫn theo UC của nó.

| Tab | `type` | Nội dung | Ai thấy | Quy tắc |
|---|---|---|---|---|
| Đơn nghỉ | `leave` | Quản lý: đơn `SUBMITTED` của cấp dưới trực tiếp, đơn được giao duyệt thay. HR: đơn của CEO và đơn `PENDING_HR` chờ HR duyệt thêm (BR-16), hiện kèm quyết định của quản lý | Quản lý, người duyệt thay, HR | UC4 luồng chính, A1, A3, A5, A6 |
| Hoàn tất đơn nghỉ | `leave-complete` | Đơn đã duyệt chờ HR hoàn tất | HR | UC4 A2 |
| Sửa hồ sơ | `profile` | Yêu cầu sửa trường, thêm, sửa, xóa dòng (liên hệ khẩn cấp, thân nhân, chuyên môn…), kể cả file Sơ yếu lý lịch, file kèm dòng và ảnh đại diện mới (lọc theo mục "Sơ yếu lý lịch", "Ảnh đại diện") | HR | UC1 4.2, 4.3, 4.7 |

File nhân viên tải lên (`PENDING_REVIEW`) và ảnh đại diện mới luôn đi kèm một yêu cầu cập nhật hồ sơ (FR-1.9, #86, #87), và HR duyệt
hoặc từ chối cả yêu cầu. Vì vậy không có tab "File hồ sơ", "Ảnh đại diện" riêng như bản thiết kế 1.2: HR lọc tab "Sửa hồ sơ" theo mục
(chốt 26/11/2026). Ngoài các tab, HR có link "Phân công duyệt thay" (`/approvals/delegations`, UC4 A6).

Sau này nếu có loại duyệt mới (ví dụ đăng ký làm thêm giờ) thì nhóm thêm một tab, không thêm trang hay ô chức năng mới.

Trang không có tab "Tất cả" trộn các loại, vì mỗi loại được xem và quyết định theo cách khác nhau (đơn nghỉ xem số dư, hồ sơ xem trước và sau);
nếu trộn vào một danh sách thì người duyệt phải đổi cách nghĩ ở mỗi dòng. Thay vào đó, khi mở `/approvals` không kèm `type`, trang vào tab
đang có nhiều việc chờ nhất.

**Quy tắc:**

- **Chỉ hiện tab người dùng có quyền.** Quản lý chỉ có tab "Đơn nghỉ" nên thanh tab ẩn đi; HR thấy đủ. Người không có tab nào thì không
  có ô "Việc cần duyệt" ở trang chủ; nếu mở thẳng `/approvals`, trang báo không có quyền (mục 3).
- **Mỗi tab có số việc chờ** lấy từ `GET /me/todo-counts`, cùng số với chuông và dải "Việc cần làm". Tab không có việc vẫn hiện
  với số 0 để vị trí tab không nhảy.
- **URL:** tab là `/approvals?type=leave`; mở một việc là `/approvals/{type}/{id}` (ví dụ `/approvals/profile/8f2c…`). Link
  trong email, chuông và dải "Việc cần làm" trỏ thẳng vào tab hoặc việc đó. Các đường dẫn cũ `/leave/approvals`, `/leave/hr`
  chuyển tiếp sang tab tương ứng để link cũ vẫn chạy.
- **Bố cục chung:** danh sách bên trái (người gửi, tóm tắt, thời điểm gửi, đã chờ bao lâu, nhãn "Quá hạn" nếu quá hạn; cũ nhất
  lên đầu), chi tiết bên phải; trên điện
  thoại, danh sách là một trang và chi tiết là trang tiếp theo. Bộ lọc chung gồm phòng ban, người gửi và khoảng ngày gửi.
- **Chi tiết riêng theo loại:** đơn nghỉ hiện loại nghỉ, ngày, số ngày, số dư phép, đơn trùng ngày của cùng nhóm; sửa hồ sơ hiện
  bảng giá trị hiện tại và đề xuất; file hiện tên, loại, dung lượng, nút xem qua link tạm. Nút hành động thay đổi theo loại: Duyệt, Từ
  chối (đơn nghỉ, hồ sơ), Hoàn tất (đơn nghỉ đã duyệt).
- **Từ chối luôn bắt buộc lý do** (UC1 E-lý do, UC4 FR-4.2). Khi duyệt xong, việc biến khỏi danh sách và phần chi tiết chuyển sang việc kế
  tiếp để người duyệt duyệt liên tục.
- **Không duyệt hàng loạt** trong phạm vi tuần 11–13. Nếu làm sau thì chỉ áp dụng cho tab "Đơn nghỉ"; mỗi đơn vẫn kiểm `version` riêng và
  báo kết quả từng đơn. Tính năng này không bao giờ áp dụng cho yêu cầu sửa hồ sơ, file, ảnh (người duyệt phải xem từng cái).
- **Dữ liệu:** backend giữ API riêng của từng UC, không làm API gộp. Mỗi tab gọi API danh sách của UC đó (UC4: `GET
  /leave-requests/pending-approval`, `GET /leave-requests?status=APPROVED`; UC1: `GET /change-requests?status=PENDING` lọc theo loại), chỉ khi tab được
  mở. Số trên tab lấy từ `GET /me/todo-counts`. Khi mở chi tiết, trang gọi API chi tiết của UC đó (UC1 mục 9, UC4 mục 9). Trang không tải
  chi tiết của việc chưa mở.

## 3. Điều hướng và URL

- Mọi màn hình người dùng có thể muốn gửi link cho người khác hoặc mở lại đều phải có URL riêng, kể cả popup hồ sơ.
- Khi người dùng bấm Back của trình duyệt hoặc vuốt quay lại trên điện thoại, ứng dụng đóng popup hoặc quay lại màn hình trước, không thoát ứng dụng.
- Tải lại trang (F5) ở bất kỳ URL nào phải mở lại đúng màn hình đó.
- Nếu người dùng mở link tới trang mình không có quyền, ứng dụng hiện trang "Bạn không có quyền xem nội dung này" và nút về trang chủ, không hiện
  trang trắng.

## 4. Popup hồ sơ

Hồ sơ có hai mức hiển thị, để tra cứu nhanh mà không phải tải cả hồ sơ:

### 4.1 Thẻ xem nhanh

Thẻ xem nhanh mở ra khi người dùng chọn một đồng nghiệp trong ô tìm kiếm, hoặc bấm tên một người ở danh bạ, sơ đồ tổ chức, đơn nghỉ. Thẻ nhỏ (rộng 360 px)
nổi giữa màn hình, gồm ảnh, họ tên, mã, chức danh, phòng ban, quản lý trực tiếp, số điện thoại, email (nút sao chép, nút gọi,
nút gửi mail) và nút **"Xem hồ sơ đầy đủ"**. Thẻ chỉ gọi `GET /employees/{id}/summary` và chỉ chứa dữ liệu mức danh bạ. Người dùng đóng thẻ bằng X,
Esc hoặc bấm ra ngoài. Đã có (#80)

### 4.2 Hồ sơ đầy đủ

Popup hồ sơ mở ra khi người dùng bấm "Xem hồ sơ đầy đủ" trên thẻ xem nhanh, bấm ô "Hồ sơ của tôi", hoặc "Hồ sơ của tôi" trong menu ảnh đại diện. Nội dung popup theo đúng [UC1 spec mục 9.1](UC1-employee-profile/spec.md#91-bố-cục-trang-hồ-sơ).

| Màn hình | Dạng popup |
|---|---|
| Rộng từ 1024 px | Ngăn trượt từ cạnh phải (drawer), rộng 720 px, trang phía sau mờ đi nhưng vẫn thấy |
| Dưới 1024 px | Toàn màn hình, có nút "<" ở góc trên trái, giống ảnh mẫu |

Quy tắc:

- **Popup có URL:** khi mở popup, URL đổi thành `/employees/{id}` (hồ sơ của mình là `/me/profile`), trang phía sau giữ nguyên.
  Nút Back đóng popup. Khi mở thẳng URL đó (từ link được gửi), ứng dụng hiện trang chủ phía sau và popup mở sẵn.
- **Mục con mở bên trong popup**, không mở popup thứ hai: bấm "Thông tin liên hệ khẩn cấp" thì nội dung popup trượt sang trang
  con, URL thành `/employees/{id}/emergency-contacts`, nút "<" quay về trang chính của hồ sơ. Ứng dụng không bao giờ có popup chồng
  popup.
- **Đóng popup:** nút X, phím Esc, bấm vùng mờ phía sau, nút Back. Nếu người dùng đang sửa dở form, ứng dụng hỏi "Bỏ thay đổi chưa gửi?" trước
  khi đóng.
- **Bàn phím và trình đọc màn hình:** khi mở popup, con trỏ bàn phím nằm ở tiêu đề popup và phím Tab chỉ chạy trong popup; khi đóng popup,
  con trỏ về lại chỗ đã bấm mở. Popup có `role="dialog"`, `aria-modal="true"` và tiêu đề là tên người.
- **Tải dữ liệu theo nhu cầu:** khi mở, popup chỉ gọi `GET /employees/{id}/summary`; mỗi mục con chỉ gọi API khi được bấm vào; giá trị
  nhạy cảm chỉ được gọi khi người dùng bấm biểu tượng mắt (UC1 AC-1.8.7, AC-1.8.8).

## 5. Màu và thành phần dùng chung

### 5.1 Màu (CSS custom properties ở `frontend/src/styles.css`)

| Biến | Giá trị | Dùng cho |
|---|---|---|
| `--primary` | `#0E7490` (cyan-700) | Nút chính, link, tiêu đề nhóm, biểu tượng, viền ô đang chọn |
| `--primary-hover` | `#155E75` (cyan-800) | Nút chính khi rê chuột |
| `--primary-soft` | `#ECFEFF` → `#CFFAFE` | Nền đầu popup hồ sơ, nền ô chức năng khi rê chuột |
| `--accent` | `#06B6D4` (cyan-500) | Điểm nhấn trang trí, không dùng làm màu chữ |
| `--todo` | `#DC2626` | Tiêu đề mục, ô chức năng **chưa có** kèm nhãn "Chưa có" |
| `--danger` | `#B42318` | Lỗi, nút xóa, từ chối |
| `--ok` | `#067647` | Thành công, đã duyệt |
| `--warn` | `#B54708` | Chờ duyệt, quá hạn |

Màu chữ trên nền màu phải đạt tỉ lệ tương phản WCAG AA (4,5:1). Giao diện không dùng màu làm tín hiệu duy nhất: mục chưa có vừa đỏ vừa có
chữ "Chưa có"; trạng thái đơn vừa có màu vừa có chữ.

### 5.2 Thành phần dùng lại

| Thành phần | Dùng ở | Trạng thái |
|---|---|---|
| `NavBar`, `SearchBox`, `NotificationBell`, `AvatarMenu` | Mọi trang | Đã có (#80); chuông có số từ `feat/approvals-todo-counts` |
| `FeatureTile` (ô chức năng, có số việc chờ và trạng thái "Chưa có") | Trang chủ | Đã có (#80); số việc chờ từ `feat/approvals-todo-counts` |
| `ProfilePanel` (drawer hoặc toàn màn hình, có URL, trang con bên trong) | Popup hồ sơ | Đã có (#80) |
| `SectionRow` (hàng có biểu tượng, tiêu đề, giá trị, mũi tên; đỏ khi chưa có) | Hồ sơ, các trang danh sách mục | Đã có (#80) |
| `MaskedValue` (`********` + nút mắt, chỉ gọi API khi bấm) | Lương, số tài khoản, CCCD | Đã có (#80) |
| `StatusBadge` | Đơn nghỉ, yêu cầu cập nhật, tài liệu | Có một phần (`.badge`) |
| `ErrorBox`, `EmptyState`, `Skeleton` | Mọi trang | Đã có |
| `FileUpload` (chọn file, kiểm loại và dung lượng ở trình duyệt, thanh tiến độ) | UC1, UC5 | Đã có (#87), UC5 chưa dùng |

Nhóm không thêm thư viện giao diện lớn mà dùng React và CSS thuần với các biến ở trên. Biểu tượng dùng một bộ duy nhất là `lucide-react`
(đã chốt 14/11, chỉ đóng gói biểu tượng được dùng), không trộn nhiều bộ.

## 6. Dữ liệu, trạng thái tải và lỗi

- **Tải theo nhu cầu:** mỗi màn hình chỉ gọi API cho phần đang hiện. Trang chủ chỉ gọi `GET /me` và một API đếm việc cần làm
  (`GET /me/todo-counts`, **chưa có**). Ứng dụng không tải trước dữ liệu của trang chưa mở.
- **Đang tải:** giao diện hiện khung xám (skeleton) đúng hình nội dung và không hiện chữ "Đang tải…" giữa trang trắng.
- **Lỗi theo mã HTTP** (dùng mã lỗi ở [`error-codes.md`](../development/error-codes.md)):

| Mã | Hiển thị |
|---|---|
| 400 | Lỗi hiện dưới đúng ô theo `fields`; ô đầu tiên bị lỗi được focus |
| 401 | Đăng nhập lại, rồi quay về đúng URL đang mở |
| 403, 404 | Trang hoặc khung "Không tìm thấy hoặc bạn không có quyền xem", giống nhau cho cả hai mã |
| 409 | "Dữ liệu vừa được người khác thay đổi", nút "Tải lại" |
| 429 | "Bạn thao tác quá nhanh, thử lại sau {Retry-After} giây"; nút gửi bị khóa đến hết thời gian đó |
| 503 | Chỉ khung của chức năng bị lỗi báo "Tạm thời không dùng được"; phần còn lại của trang vẫn chạy |
| 500 | "Có lỗi xảy ra", kèm `traceId` để báo HR hoặc nhóm phát triển |

- **Nút gửi** bị khóa trong lúc chờ phản hồi để không gửi hai lần; lệnh tạo dùng `Idempotency-Key` như API yêu cầu.
- Ứng dụng không lưu dữ liệu cá nhân hay giá trị nhạy cảm vào `localStorage`; token được giữ theo cách đăng nhập hiện tại (`oidc-client-ts`).

## 7. Kích thước màn hình và truy cập

- Giao diện dùng được từ 360 px (điện thoại) đến 1440 px trở lên và không cuộn ngang ở 375 px.
- Vùng bấm có kích thước tối thiểu 44 × 44 px trên điện thoại.
- Mọi thao tác làm được bằng bàn phím; thứ tự Tab theo thứ tự đọc; có viền focus rõ màu `--primary`.
- Ảnh có `alt`; nút chỉ có biểu tượng thì có `aria-label` (ví dụ nút mắt: "Hiện lương").
- Ngôn ngữ giao diện là tiếng Việt; ngày có dạng `dd/mm/yyyy`; tiền có dạng `12.000.000 ₫`.

## 8. Tiêu chí chấp nhận

- **AC-0.1.1** Mọi trang có nav bar gồm logo, ô tìm kiếm, chuông thông báo, ảnh đại diện; bấm logo về trang chủ.
- **AC-0.1.2** Gõ "ngu" vào ô tìm kiếm. Thì sau 300 ms có tối đa 5 gợi ý đồng nghiệp, chỉ một request
  `GET /employees?q=`, không có tài liệu. Chọn một đồng nghiệp thì mở thẻ xem nhanh người đó; Enter mở `/directory?q=ngu`.
- **AC-0.2.1** Trang chủ của nhân viên thường không có ô "Việc cần duyệt", "Lịch sử thao tác"; của quản lý và HR
  thì có ô "Việc cần duyệt". Ô chức năng chưa làm có tên màu `--todo` kèm nhãn "Chưa có".
- **AC-0.2.2** Quản lý có 3 đơn chờ duyệt. Thì ô "Việc cần duyệt", tab "Đơn nghỉ" và chuông đều hiện số 3; dải
  "Việc cần làm" có thẻ "3 đơn chờ bạn duyệt", bấm vào mở `/approvals?type=leave`.
- **AC-0.6.1** Quản lý mở `/approvals`. Thì thấy ngay danh sách đơn nghỉ, không có thanh tab; HR mở thì có đủ 3 tab (mục 2.4),
  mỗi tab có số việc chờ.
- **AC-0.6.2** HR có 2 yêu cầu sửa hồ sơ và 1 đơn nghỉ chờ hoàn tất, mở `/approvals`. Thì vào tab "Sửa hồ sơ" (nhiều
  việc nhất), có 2 dòng, cũ nhất lên đầu, và chỉ gọi API danh sách của tab đó. Mở một dòng thì URL là `/approvals/{type}/{id}` và
  chỉ gọi API chi tiết của dòng đó.
- **AC-0.6.3** Bấm "Từ chối" khi chưa nhập lý do. Thì không gửi request, ô lý do báo lỗi, với mọi loại.
- **AC-0.6.4** Mở link cũ `/leave/approvals`. Thì chuyển sang `/approvals?type=leave`.
- **AC-0.3.0** Chọn một đồng nghiệp trong ô tìm kiếm. Thì thẻ xem nhanh hiện, chỉ có một request `summary`, không có
  ngày sinh, địa chỉ; bấm "Xem hồ sơ đầy đủ" thì mở hồ sơ đầy đủ.
- **AC-0.3.1** Mở popup hồ sơ của một đồng nghiệp, copy URL, mở ở tab mới. Thì popup hồ sơ người đó mở sẵn. Bấm Back
  thì popup đóng, không rời ứng dụng.
- **AC-0.3.2** Trong popup, bấm một mục con. Thì nội dung trượt sang trang con trong cùng popup, không có popup thứ
  hai; nút "<" quay về.
- **AC-0.3.3** Mở popup bằng bàn phím. Thì focus ở tiêu đề popup, Tab không ra ngoài popup, Esc đóng popup và focus
  về nút đã mở.
- **AC-0.4.1** Trên màn hình 375 px, popup hồ sơ là toàn màn hình; trên 1280 px là ngăn bên phải rộng 720 px.
- **AC-0.5.1** Khi API trả 429. Thì hiện câu báo kèm số giây, nút gửi khóa đến hết thời gian `Retry-After`.
- **AC-0.5.2** *(một phần: mục file báo lỗi riêng, chưa kiểm hết trường hợp)* Khi kho file lỗi (503) lúc đang ở popup hồ sơ. Thì chỉ mục "Sơ yếu lý lịch" báo không dùng được; các
  mục khác vẫn mở được.

## 9. Hiện trạng và việc còn lại

| Nội dung | Hiện tại | Việc còn lại |
|---|---|---|
| Nav bar, trang chủ, màu cyan, popup hồ sơ có URL, thẻ xem nhanh, ô tìm đồng nghiệp | Đã có (#80); chuông, dải "Việc cần làm" có số (`feat/approvals-todo-counts`) | – |
| Tra cứu tài liệu | Trang `/documents` có danh sách tài liệu của UC5 (22/11); chưa có trợ lý | Thêm khung trợ lý AI (UC6) |
| Trang duyệt | `/approvals` có đủ tab "Đơn nghỉ", "Hoàn tất đơn nghỉ", "Sửa hồ sơ"; link cũ `/leave/approvals`, `/leave/hr` chuyển tiếp (#120); số trên tab, mở tab nhiều việc nhất (`feat/approvals-todo-counts`) | – |
| Đếm việc cần làm | `GET /me/todo-counts` (`feat/approvals-todo-counts`): `leave`, `leaveComplete`, `profile` (null khi không có tab), `myRejectedChanges`, `myPendingChanges`, `total` | – |
| Lỗi 429 | Khóa nút tới hết `Retry-After` ở form hồ sơ, yêu cầu, duyệt (#85, #86) | Áp cho form đơn nghỉ |

| Việc | Tiêu chí | Người | Nhánh | Tuần |
|---|---|---|---|---|
| Trang "Việc cần duyệt" `/approvals` có tab (gom trang duyệt đơn, HR hoàn tất hiện có), không thêm API gộp | AC-0.6.x | TV1 | #120; số trên tab ở `feat/approvals-todo-counts` | Xong (12) |
| Nav bar, trang chủ, màu, popup hồ sơ có URL | AC-0.1.1, AC-0.2.1, AC-0.3.x, AC-0.4.1, UC1 AC-1.8.x | TV1 | `feat/profile-layout` | Xong (#80) |
| Ô tìm đồng nghiệp trên nav bar | AC-0.1.2 | TV1 | `feat/profile-layout` | Xong (#80) |
| Khung trợ lý AI trên trang "Tra cứu tài liệu" | UC6 AC-6.3.x | TV1 | `feat/assistant-service`, `feat/policy-assistant` | 12 |
| Chuông, việc cần làm, `GET /me/todo-counts` | AC-0.2.2 | TV1 | `feat/approvals-todo-counts` | Xong (12) |
| Hiển thị lỗi 429, 503 theo mục 6 | AC-0.5.x | TV1 | `feat/security-headers-ratelimit` | Xong phần hồ sơ (#85) |
| Ca kiểm thử giao diện chung (bàn phím, 375 px, URL popup) | AC-0.x | TV4 | `docs/test-cases-week11` | 11 |

## 10. Bản vẽ giao diện

Bản vẽ dùng để duyệt bố cục trước khi code, không phải ảnh chụp ứng dụng thật. Dữ liệu trong bản vẽ là người mẫu, không phải nhân viên thật.
Nguồn là [`mockups/mockups.html`](mockups/mockups.html) (mở bằng trình duyệt là xem được); sửa file đó rồi xuất lại ảnh PNG
bằng `powershell -ExecutionPolicy Bypass -File docs/features/mockups/render.ps1` (Windows, dùng Edge) hoặc
`node docs/features/mockups/render.js` (máy có Playwright). Các ô vàng là ghi chú cho người đọc, không có trong giao diện thật.
Ảnh của màn hình chung (trang chủ, tìm đồng nghiệp, thẻ xem nhanh, Việc cần duyệt) nằm ở `docs/features/mockups/`; ảnh riêng
của từng UC nằm ở thư mục `mockups/` trong thư mục UC đó (ví dụ `UC2-organization/mockups/`). Hai lệnh trên tự ghi ảnh vào
đúng thư mục theo mã khung: `profile-*`, `subpage-*` vào UC1, `ucN-*` vào UC N, `uc56-*` vào UC5.
Bản vẽ bám theo mục 2 → 7 ở trên và [UC1 spec mục 9.1](UC1-employee-profile/spec.md#91-bố-cục-trang-hồ-sơ); chỗ nào bản vẽ khác
với phần chữ thì phần chữ là đúng.

### 10.1 Trang chủ (quản lý)

Trang gồm nav bar, dải "Việc cần làm", lưới ô chức năng 4 cột và dòng số dư phép. Ô "Tra cứu tài liệu" chưa làm nên có tên đỏ và nhãn
"Chưa có".

![Trang chủ của quản lý](mockups/home.png)

### 10.2 Trang chủ (HR)

HR có thêm nhóm "Chức năng HR"; mọi loại duyệt được gom vào một ô "Việc cần duyệt"; các ô chung xếp giống trang của nhân viên.

![Trang chủ của HR](mockups/home-hr.png)

### 10.3 Tìm đồng nghiệp trên nav bar

Gợi ý chỉ có nhóm Đồng nghiệp; tài liệu được tra ở trang "Tra cứu tài liệu".

![Gợi ý tìm đồng nghiệp](mockups/search.png)

### 10.4 Thẻ xem nhanh (mục 4.1)

![Thẻ xem nhanh một đồng nghiệp](mockups/quickview.png)

### 10.5 Hồ sơ đầy đủ trên màn hình rộng (mục 4.2)

Popup là ngăn bên phải rộng 720 px. Hai nhóm xếp thành hai cột để đỡ cuộn; trên điện thoại, popup có một cột như ảnh mẫu.

![Popup hồ sơ dạng ngăn bên phải](UC1-employee-profile/mockups/profile-desktop.png)

### 10.6 Hồ sơ trên điện thoại, trang con và người khác xem

| Hồ sơ của mình (toàn màn hình) | Trang con "Thông tin cá nhân", gửi yêu cầu sửa | Đồng nghiệp xem (mức danh bạ) |
|---|---|---|
| ![Hồ sơ trên điện thoại](UC1-employee-profile/mockups/profile-mobile.png) | ![Trang con và form gửi yêu cầu](UC1-employee-profile/mockups/subpage-mobile.png) | ![Đồng nghiệp xem hồ sơ](UC1-employee-profile/mockups/profile-directory-view.png) |

### 10.7 Trang "Việc cần duyệt" của HR, tab "Sửa hồ sơ" (mục 2.4, UC1 FR-1.9)

Trang chia tab theo loại, kèm số việc chờ. Danh sách nằm bên trái, chi tiết nằm bên phải và gồm giá trị hiện tại và đề xuất, file đính kèm, lý do từ chối
(bắt buộc khi từ chối). Tab "Đơn nghỉ" có cùng bố cục, phần chi tiết là thông tin đơn và số dư phép.

![Trang Việc cần duyệt, tab Sửa hồ sơ](mockups/approvals.png)

### 10.8 Bản vẽ UC2 → UC7

Bản vẽ màn hình riêng của từng UC nằm ở mục 9.1 trong `spec.md` của UC đó (theo cách chia hai tầng ở mục 1), cùng nguồn
`mockups.html`. Mỗi màn hình có bản máy tính 1280 px; màn hình nào có bố cục khác trên điện thoại thì có thêm bản 390 px.

| UC | Màn hình đã vẽ | Ở đâu |
|---|---|---|
| UC2 | Danh bạ, sơ đồ tổ chức, sửa phòng ban (trưởng, phó phòng), điều chuyển, chức danh; phòng ban và quá trình công tác trên điện thoại | [UC2 spec 9.1](UC2-organization/spec.md#91-bản-vẽ-giao-diện) |
| UC3 | Đăng ký nghỉ, đơn nghỉ của tôi và chi tiết; form và hủy đơn trên điện thoại; đề nghị hủy đơn đã duyệt, nghỉ theo sự kiện, HR chỉnh số dư `/leave/balances` (18/11) | [UC3 spec 9.1](UC3-create-leave-request/spec.md#91-bản-vẽ-giao-diện) |
| UC4 | Quản lý duyệt (không có tab), HR duyệt thêm, HR hoàn tất, phân công duyệt thay; duyệt trên điện thoại; đề nghị hủy trong tab Đơn nghỉ, lịch nghỉ lễ `/leave/holidays` (18/11) | [UC4 spec 9.1](UC4-approve-leave-request/spec.md#91-bản-vẽ-giao-diện) |
| UC5 | Trang "Tra cứu tài liệu", chi tiết và phiên bản, quản lý tài liệu, đăng tài liệu; điện thoại | [UC5 spec 9.1](UC5-document-repository/spec.md#91-bản-vẽ-giao-diện) |
| UC6 | Trợ lý chính sách có trích dẫn, câu hỏi ngoài phạm vi; trang cấu hình trợ lý cho ADMIN | [UC6 spec 9.1](UC6-policy-assistant/spec.md#91-bản-vẽ-giao-diện) |
| UC7 | Lịch sử thao tác: bộ lọc, bảng, chi tiết một dòng | [UC7 spec 9.1](UC7-audit-log/spec.md#91-bản-vẽ-giao-diện) |

Các điểm cần duyệt trong bản vẽ (đề xuất, chưa có trong spec) gồm:

- **Phân công duyệt thay** là trang `/approvals/delegations`, vào từ nút trên trang "Việc cần duyệt" của HR, không thêm ô ở trang
  chủ. API nằm ở UC4 spec 9.3 (thiết kế 18/11).
- **Trang HR mới cho nghỉ phép** (18/11): `/leave/balances` (số dư nhân viên) và `/leave/holidays` (lịch nghỉ lễ), vào từ menu
  "Nghỉ phép" của HR. Đề nghị hủy không có tab riêng ở "Việc cần duyệt" mà nằm chung tab Đơn nghỉ với nhãn tím.
- **Đơn nghỉ trùng ngày trong nhóm** được hiện cho quản lý khi duyệt (chỉ tên và ngày) như mục 2.4 đã ghi; cần có API trả danh sách này.
- **Số ngày được tính sẵn ở trình duyệt** trên form đăng ký nghỉ theo cùng quy tắc BR-03; backend vẫn là nơi quyết định.
- **Sơ đồ tổ chức trên điện thoại** hiển thị từng cấp phòng ban thay vì vẽ cây.
- **Trang "Tra cứu tài liệu" trên điện thoại** được chia thành hai tab Tài liệu và Hỏi trợ lý.
- **Lịch sử thao tác** chỉ lọc theo các trường API đang có (đối tượng, ID, người thực hiện, khoảng ngày); bộ lọc theo hành động
  được thêm theo [UC7 spec 13.3](UC7-audit-log/spec.md#133-quyết-định-đã-chốt-duong-23112026-theo-đề-xuất) (D3, Duong chốt 23/11).

