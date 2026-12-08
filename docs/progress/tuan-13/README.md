# Tuần 13 (2/12 → 7/12): chạy thật trên staging, đo, bảo vệ

> Lập T4 (2/12/2026) từ [đối chiếu yêu cầu môn học](../../defense/doi-chieu-yeu-cau-mon-hoc.md) (bản 26/11) và trạng thái PR, staging
> ngày 2/12. Tiếp nối [tuần 12 bổ sung](../tuan-12-bo-sung/README.md): việc N1 → N13 chưa xong được chuyển sang đây với mã M1 → M13.
> Hôm nay **đóng băng tính năng** ([kế hoạch tổng 7.8](../ke-hoach-tong.md#78-danh-sách-cắt-và-tuần-13)): từ giờ chỉ merge sửa lỗi,
> tài liệu, biên bản và script đo.

## Tình hình ngày 2/12

| Tiêu chí của slide | 26/11 | 2/12 | Còn thiếu |
|---|---|---|---|
| Real cloud deployment | ❌ chưa `apply` | 🟡 Staging chạy thật trên AWS: CloudFront → ALB → ECS Fargate ([ADR-19](../../architecture/adr/ADR-19-api-compute-ecs-alb.md), #165), Deploy Staging xanh, `/api/v1/health` 200 | #165 đã merge 2/12; staging chạy code của `dev`; smoke test từng UC |
| Automated deployment | 🟡 chưa chạy lần nào | 🟡 Chạy tay xanh từ nhánh `infra/ecs-alb-migration` | Chạy từ `dev`, bật lại `push: [dev]` (L4) |
| Security controls | 🟡 thiếu OTP Keycloak, Cognito chưa apply | 🟡 Conditional OTP local đã có ảnh (#163, approved); Cognito MFA đã apply | Ảnh đăng nhập Cognito + TOTP trên staging (AC-8.5.4) |
| Measurable NFRs | 🟡 chỉ local, NFR-2.1 chưa đạt | 🟡 không đổi: #121 chưa sửa từ 26/11 | Load test local + staging, 5× |
| Failure handling | 🟡 chưa diễn tập | 🟡 không đổi | Biên bản diễn tập (N6) |
| Observability | ❌ chưa dashboard | 🟡 Dashboard trong Terraform (#165), báo cáo SLI (#164, approved) | Ảnh dashboard khi có tải thật |
| Cost awareness | 🟡 chỉ dự toán | 🟡 Dự toán sửa theo ECS + ALB (93,52 USD nếu 24/7, ~36–39 USD khi tắt ngoài giờ); Cost Explorer 2 ngày đầu | Chi phí thật tới ngày bảo vệ |
| AI evaluation (P5) | 🟡 có dataset, chưa chạy | 🟡 không đổi: chưa có runner, chưa có báo cáo | Báo cáo N7b |
| Biên bản kiểm thử | ❌ | ❌ 5 PR của TV4 (#117, #121 → #124) chưa sửa từ 26/11 | Biên bản cuối trên staging |

**Rủi ro lớn nhất:** toàn bộ phần "đo" (N4, N6, N7b, biên bản kiểm thử) đang dồn vào TV4 và chưa bắt đầu. **Quyết định của TV1 (2/12):**

1. N7b chuyển từ TV4 sang TV2 (người soạn dataset); TV1 viết script chạy đánh giá.
2. Bốn PR tài liệu kiểm thử cũ của TV4 (#117, #122, #123, #124) gộp vào biên bản cuối docs/test-report-final (M8), sau đó đóng
   vì trùng nội dung, kèm link tới PR biên bản cuối. #121 (load test) vẫn sửa và merge riêng trong M5.
3. Trong danh sách cắt, làm ngay việc đúng best practice và rủi ro thấp: **bucket tài liệu chuyển SSE-KMS** (L1, xong code 2/12, TV3
   pply). Các việc còn lại giữ cắt (bảng "Cắt" bên dưới, có lý do).

## Lịch

| Ngày | Mốc |
|---|---|
| **T4 2/12** | Đóng băng. Merge #165 → #163 → #164 (rebase). Deploy Staging từ `dev` |
| **T5 3/12** | Smoke test staging xong 12:00. Xác minh MFA, email, IP audit, X-Ray trên staging. Diễn tập lỗi (thao tác). Load test local đạt NFR-2.1 |
| **T6 4/12** | Load test staging. Chạy đánh giá trợ lý. PR biên bản diễn tập 12:00. **Tập bảo vệ lần 1, 20:00** |
| **T7 5/12** | Merge các báo cáo đo. Cập nhật đối chiếu yêu cầu môn học theo số đo. Quay video demo trên staging |
| **CN 6/12** | Biên bản kiểm thử cuối. Release `dev` → `main` (tag `week-13`). Báo cáo cuối. **Tập lần 2, 20:00** |
| **T2 7/12** | **Bảo vệ.** Tối: tắt staging |

## Bảng việc

| Mã | Việc | Người | Nhánh / PR | Hạn | Đáp ứng | Chi tiết |
|---|---|---|---|---|---|---|
| M1 | Merge #165 (đã merge 2/12) → #163 → #164; Deploy Staging từ `dev`; bật lại `push: [dev]`; `apply` L1 | TV1 merge, TV3 deploy | #165, #163, #164 | T4 2/12, 23:00 | Real cloud, Automated deployment | [TV1](TV1_Duong.md#m1), [TV3](TV3_Bao.md#m1) |
| M2 | Smoke test staging UC8 → UC1 → UC2 → UC3 → UC4 → UC5 → UC7 → UC6 theo mục 5 của từng `deploy.md` | TV4, TV2 (nghiệp vụ) | ghi vào M8 | T5 3/12, 12:00 | One complete flow trên cloud | [TV4](TV4_Duy.md#m2) |
| M3 | Xác minh trên staging: Cognito MFA (AC-8.5.4), email SES (F1), IP trong audit (F5), X-Ray (F7), file hồ sơ (F3), trợ lý (F4) | TV3 | `docs/staging-verify` | T5 3/12, 21:00 | Security controls, Observability | [TV3](TV3_Bao.md#m3) |
| M4 | Diễn tập lỗi (N6) | TV3 thao tác, TV4 ghi | `docs/test-report-failure` | Làm T5 3/12; PR T6 4/12, 12:00 | Failure handling, câu 7, 8 | [TV3](TV3_Bao.md#m4), [TV4](TV4_Duy.md#m4) |
| M5 | Load test (N4): sửa #121, đo local; đo staging lượt A, B, C | TV4 đo, TV3 cấu hình | #121, `docs/load-test-staging` | Local T5 3/12; staging T6 4/12, 21:00 | Measurable NFRs, câu 3, 6 | [TV4](TV4_Duy.md#m5) |
| M6 | Báo cáo đánh giá trợ lý (N7b) | TV2 chạy, viết; TV1 viết script | `test/assistant-eval-runner` (TV1), `docs/assistant-eval-report` (TV2) | Script T5 3/12, 12:00; báo cáo T6 4/12, 21:00 | P5 evaluation, latency, token cost; câu 12 | [TV2](TV2_Thanh.md#m6), [TV1](TV1_Duong.md#m6) |
| M7 | Dashboard có tải thật, chi phí thật tới 6/12 (N5b phần 2) | TV3 | `docs/slo-dashboard-cost-2` | T7 5/12, 21:00 | Observability, Cost awareness, câu 10, 11 | [TV3](TV3_Bao.md#m7) |
| M8 | Biên bản kiểm thử cuối trên staging, bảng phủ AC; gộp #117, #122, #123, #124 rồi đóng | TV4 | `docs/test-report-final` | CN 6/12, 12:00 | "Xong" theo kế hoạch tổng 7.1 | [TV4](TV4_Duy.md#m8) |
| M9 | Cập nhật đối chiếu yêu cầu môn học theo staging và số đo | TV1 viết; TV2, TV3, TV4 review phần mình | `docs/defense-final` | T7 5/12, 21:00 | Cả 5 slide | [TV1](TV1_Duong.md#m9) |
| M10 | Slide, tập trả lời 12 câu, video demo dự phòng (N13) | Cả nhóm, TV1 chủ trì | `docs/defense` | Slide T6 4/12, 18:00; tập T6, CN; video T7 5/12 | How Projects Will Be Reviewed | Mỗi file TV |
| M11 | Release `dev` → `main`, tag `week-13` | TV1 | PR release | CN 6/12 | – | [TV1](TV1_Duong.md#m11) |
| M12 | Tắt staging sau bảo vệ | TV3 | – | T2 7/12, tối | Cost awareness | [TV3](TV3_Bao.md#m12) |
| M13 | Báo cáo cuối | TV1, mỗi TV phần mình | `docs/final-report` | CN 6/12 | Deliverable cuối | [TV1](TV1_Duong.md#m13) |
| M15 | Seed audit 3 năm (~3,75 triệu bản ghi) và đo NFR-2.4 ở local | TV1 | `test/audit-volume` | T6 4/12, 21:00 | Measurable NFRs, câu 3 | [TV1](TV1_Duong.md#m15) |

## Phân công câu hỏi bảo vệ

Giữ như [N13](../../defense/doi-chieu-yeu-cau-mon-hoc.md#6-danh-sách-cần-làm-ngay), đổi câu 12 phần số đo sang TV2 vì TV2 chạy N7b:

| Người | Câu | Số đo cần có trước T6 4/12 |
|---|---|---|
| TV1 | 1, 4, 5, 12 (kiến trúc AI) | – |
| TV2 | 2, 3 (phần NFR nghiệp vụ), 12 (số đo đánh giá) | Kết quả M6 |
| TV3 | 6 (cấu hình scale), 8, 10, 11 | Ảnh dashboard, Cost Explorer, thời gian rollback (M4) |
| TV4 | 3 (bảng đo), 6 (số đo 5×), 7 (diễn tập) | Kết quả M5, M4 |

## Cắt (không làm trước bảo vệ, nói thật nếu bị hỏi)

Hai việc đã bỏ khỏi danh sách này và làm trong tuần:

| Việc | Vì sao làm |
|---|---|
| L1 bucket tài liệu SSE-KMS | Sửa 2/12 trong PR kế hoạch này, chờ TV3 `apply` (M1). Tài liệu HR là dữ liệu nhạy cảm; khóa KMS của dự án thêm một lớp kiểm soát và có log CloudTrail; bucket hồ sơ đã làm vậy |
| M15 seed audit 3 năm, đo NFR-2.4 | NFR không có số đo thì không tính là "Measurable"; sinh dữ liệu bằng `generate_series` chỉ vài phút, không đụng code ứng dụng |

| Việc | Lý do cắt | Câu trả lời khi bị hỏi |
|---|---|---|
| L3 user database riêng cho audit | Đúng best practice (tách chủ bảng khỏi user ứng dụng) nhưng phải đổi owner mọi schema và quyền migration; làm sai thì API mất quyền ghi ngay trước bảo vệ | Trigger chặn sửa, xóa, `TRUNCATE`; chủ bảng vẫn tắt được trigger, ghi trong threat model |
| NFR-5.10 audit đăng nhập | Cần Lambda Post-authentication cho Cognito và Event Listener cho Keycloak: thêm một thành phần mới sau đóng băng | Cognito có log đăng nhập riêng; chưa đưa vào audit của ứng dụng |
| L2 SNS fan-out | Không làm là đúng: mỗi loại event hiện chỉ có một bên nghe; thêm SNS lúc này là thêm thành phần không có nhu cầu (YAGNI) | [ADR-15](../../architecture/adr/ADR-15-service-extraction.md) giữ SNS là bước sau khi có nhiều người nghe một event |
| Báo cáo MT-2 riêng | Ca UC3, UC4 đã nằm trong biên bản cuối (M8) và e2e chạy trong CI | Kết quả MT-2 xem trong biên bản cuối, mục UC3, UC4 |

## Quy tắc tuần này

- Trễ quá 2 giờ so với hạn có giờ thì báo ngay trong project chat, kèm việc đang vướng.
- Mọi số đo ghi kèm commit SHA, thời gian, cấu hình (số task, cỡ RDS) và ảnh. Số không có nguồn thì không đưa vào slide.
- Lỗi chặn demo phát hiện khi smoke test: báo TV1 ngay, TV1 sửa trong ngày (sửa lỗi được merge sau đóng băng).
- Staging bật liên tục tới hết 7/12 (khoảng 2 USD/ngày, trong Budgets 50 USD). Trợ lý `desired_count = 1` từ T5 tới T2, ngoài đó để 0.
