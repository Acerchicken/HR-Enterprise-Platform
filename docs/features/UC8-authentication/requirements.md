# UC8 – Đăng nhập và tài khoản: yêu cầu và tiêu chí chấp nhận

> Người làm cần đọc file này trước khi mở nhánh. Luồng chi tiết nằm ở [`spec.md`](spec.md). Nguồn FR là [SRS mục 4.8](../../requirements/SRS.md#48-uc8--đăng-nhập-và-tài-khoản-fr-8x). Quyết định nằm ở [ADR-17](../../architecture/adr/ADR-17-authentication.md).
> Mỗi tiêu chí `AC-x.y.z` là một ca kiểm thử. PR làm chức năng phải ghi mã AC đã làm trong mô tả PR.

UC8 gồm những việc **người dùng làm** với tài khoản: đăng nhập, đăng xuất, quên mật khẩu, MFA, và việc HR tạo, khóa tài khoản theo
hồ sơ. Các yêu cầu bảo mật dùng chung cho mọi UC (header, rate limit, mã hóa, kiểm token ở API) vẫn là NFR-5 trong SRS và không thuộc
UC8. UC8 được tách ra ngày 17/11/2026 (Duong hỏi, TV1 đề xuất); 7 UC cũ giữ nguyên mã.

## 1. User story

| Mã | Là | Tôi muốn | Để | FR |
|---|---|---|---|---|
| US-8.1 | Nhân viên | Đăng nhập bằng email công ty và đăng xuất | Dùng hệ thống, và không ai dùng tiếp phiên của tôi | FR-8.1 |
| US-8.2 | Nhân viên | Tự đặt lại mật khẩu khi quên | Không phải nhờ ADMIN | FR-8.2 |
| US-8.3 | HR | Khi tôi tạo hồ sơ nhân viên mới, người đó tự nhận email mời đăng nhập | Không phải tạo tài khoản bằng tay ở hai nơi | FR-8.3 |
| US-8.4 | HR | Khi cho nhân viên nghỉ việc, tài khoản bị khóa ngay | Người đã nghỉ không vào được hệ thống | FR-8.4 |
| US-8.5 | HR, ADMIN | Đăng nhập bằng mật khẩu và mã TOTP | Lộ mật khẩu cũng không mất tài khoản có quyền cao | FR-8.5 |
| US-8.6 | HR | Xem tài khoản của nhân viên đã kích hoạt chưa và gửi lại lời mời | Xử lý khi nhân viên báo không nhận được email | FR-8.6 |
| US-8.7 | ADMIN | Cấp, thu hồi vai trò HR, ADMIN ngay trong ứng dụng, có lý do | Biết ai cấp quyền cho ai, lúc nào; không phải vào console IdP | FR-8.7 |

## 2. Tiêu chí chấp nhận

Ký hiệu môi trường: **L** = local (Keycloak), **S** = staging (Cognito). Nếu tiêu chí không ghi môi trường thì tiêu chí áp dụng cho cả hai.

### FR-8.1 Đăng nhập, đăng xuất qua identity provider (M, một phần)

- **AC-8.1.1** Giả sử người dùng chưa đăng nhập. Khi người dùng mở bất kỳ trang nào của web. Thì web chuyển sang trang đăng nhập của IdP với
  `response_type=code`, `code_challenge_method=S256`; web không có ô nhập mật khẩu.
- **AC-8.1.2** *(chưa đạt ở S)* Giả sử người dùng nhập đúng email, mật khẩu (và mã TOTP nếu có). Khi IdP chuyển về `/callback`. Thì web vào trang
  chủ theo vai trò. Trên S, web hiện lỗi `redirect_mismatch` vì `callback_urls` thiếu `/callback`.
- **AC-8.1.3** Giả sử người dùng nhập sai mật khẩu. Khi người dùng bấm đăng nhập. Thì thông báo lỗi không cho biết sai email hay sai mật khẩu.
- **AC-8.1.4** *(chưa đạt ở L)* Giả sử người dùng nhập sai mật khẩu 5 lần liên tiếp trong 15 phút. Khi người dùng thử lần 6 bằng mật khẩu đúng. Thì L từ chối
  trong 15 phút; S từ chối theo cơ chế tự tăng thời gian chờ của Cognito (ghi rõ khác biệt, NFR-5.3).
- **AC-8.1.5** Giả sử người dùng đang đăng nhập. Khi người dùng bấm Đăng xuất rồi bấm Back hoặc Đăng nhập lại. Thì người dùng phải nhập lại mật khẩu (phiên ở IdP đã kết thúc).
- **AC-8.1.6** Giả sử người dùng không thao tác chuột, bàn phím trong 30 phút. Thì web tự đăng xuất và báo "Phiên đã hết, vui lòng đăng nhập lại".
- **AC-8.1.7** *(chưa đạt ở S)* Giả sử người dùng đang dùng liên tục. Thì token tự gia hạn; sau 10 giờ kể từ lúc đăng nhập, người dùng phải đăng nhập lại.
- **AC-8.1.8** *(chưa đạt ở S)* Giả sử một client gọi `InitiateAuth` với `USER_PASSWORD_AUTH` tới app client của web. Thì Cognito từ chối.
- **AC-8.1.9** *(chưa đạt ở S)* Giả sử người dùng chưa có tài khoản. Khi người dùng tìm nút "Đăng ký" trên trang đăng nhập. Thì trang không có nút đó (NFR-5.9).
- **AC-8.1.10** Giả sử token có nhóm `hr` hoặc `manager` nhưng database không cấp `HR` và người đó không có cấp dưới.
  Khi người đó gọi API chỉ dành cho HR hoặc quản lý. Thì API trả 403, vì vai trò chỉ được lấy từ database và sơ đồ tổ chức ([ADR-18](../../architecture/adr/ADR-18-authorization.md)).
- **AC-8.1.11** Giả sử `/callback` thiếu `code`, sai `state` hoặc IdP trả `error`. Thì web hiện "Đăng nhập không thành
  công" kèm nút "Thử lại", không lưu token và không lặp chuyển hướng (E1).
- **AC-8.1.12** Giả sử token hợp lệ nhưng IdP chưa xác minh email (`email_verified` khác true hoặc không có) và chưa có
  tài khoản nào gắn `subject` này. Khi người dùng gọi API. Thì API trả 401, không tạo tài khoản, không gắn `subject` hay hồ sơ theo email
  (threat model T-02, NFR-5.9, E3). Tài khoản đã gắn `subject` từ trước vẫn đăng nhập được bình thường.

### FR-8.2 Quên mật khẩu (M, chưa có)

- **AC-8.2.1** *(chưa có)* Giả sử tài khoản đang hoạt động. Khi người dùng bấm "Quên mật khẩu" và nhập email. Thì email có mã hoặc link đặt lại
  được gửi (L: Mailpit; S: SES), hiệu lực ≤ 1 giờ.
- **AC-8.2.2** *(chưa có)* Giả sử người dùng nhập email không tồn tại. Khi người dùng gửi. Thì màn hình hiện cùng thông báo như AC-8.2.1 và không gửi thư.
- **AC-8.2.3** *(chưa có)* Giả sử người dùng đặt mật khẩu mới yếu (dưới 8 ký tự, thiếu chữ hoa, chữ thường hoặc số). Thì IdP từ chối mật khẩu đó (NFR-5.2).
- **AC-8.2.4** *(chưa có)* Giả sử người dùng đặt lại thành công. Thì mật khẩu cũ không dùng được nữa và các phiên khác của tài khoản phải đăng nhập lại.
- **AC-8.2.5** *(chưa có)* Giả sử tài khoản đã bị khóa vì nghỉ việc. Khi người đó yêu cầu đặt lại mật khẩu. Thì người đó vẫn không đăng nhập được dù đã đặt lại.

### FR-8.3 Tạo tài khoản khi HR tạo hồ sơ (M, đạt ở L)

- **AC-8.3.1** *(đạt ở L; S chờ `infra/idp-account-lifecycle`)* Giả sử HR tạo hồ sơ có email công ty chưa có tài khoản. Khi HR lưu. Thì trong 1 phút IdP có tài khoản với email
  đã xác minh, nhóm `employee`, và người đó nhận email mời.
- **AC-8.3.2** *(đạt ở L; S chờ `infra/idp-account-lifecycle`)* Giả sử người được mời đăng nhập lần đầu. Thì người đó bị bắt đổi mật khẩu tạm; mật khẩu tạm hết hạn sau 7 ngày.
- **AC-8.3.3** *(đạt ở L; S chờ `infra/idp-account-lifecycle`)* Giả sử IdP lỗi khi tạo tài khoản. Thì hồ sơ vẫn được lưu; hệ thống thử lại tối đa 5 lần; khi hết lần thử thì trạng thái tài
  khoản là `FAILED` và có message trong DLQ.
- **AC-8.3.4** *(đạt ở L; S chờ `infra/idp-account-lifecycle`)* Giả sử event `employee.created` bị giao hai lần. Thì hệ thống chỉ tạo một tài khoản và gửi một email mời.
- **AC-8.3.5** Giả sử người dùng đã đăng nhập lần đầu xong. Thì `iam.user_account` gắn `subject` với hồ sơ và trạng thái là `ACTIVE`.
- **AC-8.3.6** *(đạt ở L; S chờ `infra/idp-account-lifecycle`)* Giả sử HR sửa email công ty của người đã có tài khoản (UC1 AC-1.4.4). Thì trong 1 phút email trên IdP
  đổi theo và vẫn là email đã xác minh; người đó đăng nhập bằng email mới; `subject` không đổi.

### FR-8.4 Khóa tài khoản khi nghỉ việc (M, đạt ở L)

- **AC-8.4.1** Giả sử nhân viên đã `TERMINATED` nhưng access token vẫn còn hạn. Khi người đó gọi API. Thì API trả 403 (đã có, FR-1.7).
- **AC-8.4.2** *(đạt ở L; S chờ `infra/idp-account-lifecycle`)* Giả sử HR cho nhân viên nghỉ việc. Thì trong 1 phút tài khoản trên IdP bị khóa và refresh token bị thu hồi;
  lần đăng nhập lại bị từ chối.
- **AC-8.4.3** *(đạt ở L; S chờ `infra/idp-account-lifecycle`)* Giả sử HR khôi phục nhân viên đã nghỉ. Thì tài khoản được mở lại và người đó đăng nhập bằng mật khẩu cũ.

### FR-8.5 Xác thực hai lớp TOTP (M, đạt ở L và S)

- **AC-8.5.1** *(đạt ở L: PR #163)* Giả sử tài khoản HR hoặc ADMIN chưa đăng ký TOTP. Khi người đó đăng nhập qua Keycloak. Thì IdP hiện mã QR bắt đăng ký TOTP trước khi vào hệ thống (thông qua composite role `mfa-required` và luồng `browser-conditional-otp`). Người dùng có cả hai vai trò HR và ADMIN chỉ bị yêu cầu cấu hình một lần.
- **AC-8.5.2** *(đạt ở L: PR #163)* Giả sử người dùng đã đăng ký TOTP. Khi người dùng đăng nhập qua Keycloak. Thì người dùng phải nhập mã TOTP 6 số (30s, HMAC-SHA1); nếu nhập mã sai thì lần đăng nhập bị từ chối.
- **AC-8.5.3** *(đạt ở L: PR #163)* Giả sử đó là tài khoản nhân viên (`employee`). Thì người dùng không bị hỏi TOTP, trừ khi tự bật trong trang quản lý tài khoản Keycloak (thông qua execution `conditional-user-configured`).
- **AC-8.5.4** *(đạt ở S: kiểm chứng thực tế 02–03/12/2026)* Giả sử người dùng có tài khoản bất kỳ trên môi trường Staging. Thì người dùng phải đăng ký và nhập TOTP (`Cognito User Pool` cấu hình `mfa_configuration = "ON"`, [ADR-17](../../architecture/adr/ADR-17-authentication.md) mục 2). Nhóm đã đăng nhập `hr@hr.local` lần đầu để quét QR TOTP ([ảnh QR đã che](evidence/cognito-mfa-1-qr.png)), thử nhập sai mã `000000` bị từ chối (`Invalid input: Invalid or expired code entered. Try again.`, [ảnh từ chối](evidence/cognito-mfa-2-invalid.png)), sau đó nhập mã 6 số hợp lệ và đăng nhập vào hệ thống thành công ([ảnh sau đăng nhập](evidence/cognito-mfa-3-success.png)). Trên Cognito, `mfa_configuration = "ON"` áp dụng cho toàn bộ user pool (mọi tài khoản kể cả HR, ADMIN đều bắt buộc như nhau).
- **AC-8.5.5** *(chưa chốt cách làm ở S)* Giả sử người dùng mất điện thoại. Khi ADMIN đặt lại MFA. Thì ở lần đăng nhập sau, người dùng phải đăng ký TOTP mới.

### FR-8.6 HR xem trạng thái tài khoản, gửi lại lời mời (S, đã có)

Các trạng thái hiện cho HR gồm: "Chưa có tài khoản" (`NONE`, chưa có dòng `iam.user_account`), "Đang tạo" (`PENDING`), "Chờ kích hoạt"
(`INVITED`), "Đang dùng" (`ACTIVE`), "Đã khóa" (`DISABLED`), "Lỗi" (`FAILED`). Sơ đồ trạng thái nằm ở [flows](flows/flows.html#g1).


- **AC-8.6.1** Giả sử HR mở hồ sơ một nhân viên. Thì HR thấy trạng thái tài khoản: Đang tạo, Chờ kích hoạt, Đang dùng, Đã khóa, Lỗi.
- **AC-8.6.2** *(đạt ở L; S chờ `infra/idp-account-lifecycle`)* Giả sử tài khoản ở trạng thái Chờ kích hoạt hoặc Lỗi. Khi HR bấm "Gửi lại lời mời". Thì người đó nhận email mời mới, mật khẩu tạm cũ hết hiệu lực và hệ thống ghi audit.
- **AC-8.6.3** Giả sử người dùng có vai trò khác HR. Khi người đó gọi API gửi lại lời mời. Thì API trả 403.
- **AC-8.6.4** Giả sử nhân viên được tạo trước khi có UC8 nên có trạng thái `NONE`. Khi HR bấm "Gửi lời mời". Thì hệ thống tạo tài khoản
  như AC-8.3.1. Nếu email đã có tài khoản trên IdP (tài khoản demo) thì hệ thống chỉ gắn tài khoản, không gửi thư, và trạng thái là `ACTIVE`.
- **AC-8.6.5** Giả sử tài khoản ở trạng thái `ACTIVE`, `DISABLED` hoặc `PENDING`, hoặc nhân viên đã nghỉ việc. Khi HR gửi lại lời mời.
  Thì API trả 409 (E9) hoặc 400 (E10) và không gửi thư.

### FR-8.7 ADMIN cấp, thu hồi vai trò HR, ADMIN (M, đã có)

- **AC-8.7.1** Giả sử ADMIN chọn một nhân viên đang làm việc đã có tài khoản, chọn `HR`, nhập lý do. Khi ADMIN lưu. Thì
  `iam.role_assignment` có dòng mới với người cấp, thời điểm, lý do; hệ thống ghi audit `ROLE_GRANT`; người đó có quyền HR từ request kế tiếp;
  trong 1 phút, tài khoản trên IdP được đưa vào nhóm `hr` (để IdP bắt MFA).
- **AC-8.7.2** Giả sử ADMIN thu hồi `HR` của một người, nhập lý do. Thì dòng đó bị xóa, hệ thống ghi audit `ROLE_REVOKE` (có lý do), và người đó mất
  quyền HR từ request kế tiếp; nhóm trên IdP bị gỡ trong 1 phút.
- **AC-8.7.3** Giả sử ADMIN tự cấp hoặc tự thu hồi vai trò của chính mình. Thì API trả 403 (E11).
- **AC-8.7.4** Giả sử chỉ còn một ADMIN. Khi ai đó thu hồi `ADMIN` của người này. Thì API trả 409 (E12).
- **AC-8.7.5** Giả sử người dùng có vai trò khác ADMIN, kể cả HR. Khi người đó gọi API cấp, thu hồi, xem danh sách. Thì API trả 403.
- **AC-8.7.6** Giả sử thiếu lý do hoặc lý do dưới 5, trên 200 ký tự; hoặc vai trò khác `HR`, `ADMIN`. Thì API trả 400.
- **AC-8.7.7** Giả sử nhân viên chưa có tài khoản hoặc đã nghỉ việc. Thì API trả 400 (E10, E13); nếu người đó đã có vai trò thì API trả 409 (E14).
- **AC-8.7.8** Giả sử ADMIN mở trang "Phân quyền". Thì ADMIN thấy mọi người đang có `HR`, `ADMIN` với người cấp, ngày cấp,
  lý do; ADMIN lọc được theo vai trò và tìm theo tên, email.
- **AC-8.7.9** Giả sử HR cho một người có `HR` hoặc `ADMIN` nghỉ việc. Thì vai trò đó bị thu hồi trong cùng giao dịch (audit
  `ROLE_REVOKE` lý do "Nghỉ việc", event `RoleRevoked`); việc khôi phục hồ sơ không tự trả lại vai trò. Nếu người đó là ADMIN cuối cùng
  đang làm việc thì hộp xác nhận báo trước và lần lưu bị trả 409 (rà soát chéo 18/11).

## 3. Yêu cầu phi chức năng liên quan

[SRS mục 6.6 a)](../../requirements/SRS.md#66-nfr-5--bảo-mật): UC8 liên quan tới NFR-5.1 → NFR-5.10. Việc ghi sự kiện đăng nhập (NFR-5.10) được kiểm ở UC7
AC-7.4.1. Việc kiểm token ở API (NFR-5.8) dùng chung cho mọi UC.

## 4. Việc còn lại

| Việc | Tiêu chí | Người | Nhánh | Tuần |
|---|---|---|---|---|
| Sửa `callback_urls`, bỏ `USER_PASSWORD_AUTH`, tắt tự đăng ký, mật khẩu, khóa, thời hạn token; bật quên mật khẩu (Keycloak, Cognito + SES) | AC-8.1.2, 8.1.4, 8.1.7 → 8.1.9, AC-8.2.x | TV3 | `infra/idp-hardening` | 11 |
| MFA TOTP | AC-8.5.x | TV3 | `infra/idp-mfa` | 11 |
| SNS → SQS `identity-sync`, DLQ, quyền IAM `cognito-idp:Admin*`, SES cho Cognito; đặt `IDP_ADMIN_DRIVER=cognito`, `COGNITO_USER_POOL_ID` cho worker (code driver `cognito` đã có) | AC-8.3.x, 8.4.2, 8.4.3, 8.6.2 ở S | TV3 | `infra/idp-account-lifecycle` | 12 |
| Ca kiểm thử UC8 | Mọi AC | TV4 | `docs/test-cases-uc8` | 12 |
| Ghi sự kiện đăng nhập | UC7 AC-7.4.1 | TV3 | `infra/idp-auth-events` | 13 (danh sách cắt) |
