# Tuần 13 – TV1 (Dương): merge, script đánh giá, đối chiếu cuối, chủ trì bảo vệ

Vai trò: trưởng nhóm, người merge duy nhất. Sau đóng băng (T4 2/12) chỉ merge sửa lỗi, tài liệu, biên bản, script đo.

## Hạn chót

| Hạn | Việc |
|---|---|
| **T4 2/12, 23:00** | M1: merge #165 → #163 → #164 |
| **T5 3/12, 12:00** | M6: PR script chạy đánh giá trợ lý |
| T5 3/12 → T7 5/12 | Sửa lỗi chặn demo do smoke test (M2) và diễn tập (M4) báo về, trong ngày |
| **T6 4/12, 18:00** | M10: bản slide đầu, đủ khung 12 câu |
| **T6 4/12, 21:00** | M15: PR `test/audit-volume` (seed audit 3 năm, số đo NFR-2.4) |
| **T7 5/12, 21:00** | M9: đối chiếu yêu cầu môn học bản cuối; quay video demo |
| **CN 6/12** | M11 release `dev` → `main`; M13 báo cáo cuối |

<a id="m1"></a>
## M1 – Merge PR của TV3

Thứ tự: **#165** (API sang ECS + ALB, đã merge 2/12) → **#163** (Conditional OTP) → **#164** (dashboard, chi phí; TV3 rebase sau #165). #166 (CVE)
đã merge. Sau khi merge #165, nhắn TV3 chạy Deploy Staging từ `dev`. Kiểm: `/api/v1/health` trả `version` là SHA của `dev`.

<a id="m6"></a>
## M6 – Script chạy đánh giá trợ lý

Script là công cụ đo, không phải tính năng, nên làm sau đóng băng được. Nhánh `test/assistant-eval-runner`:

- Đọc 30 câu từ [eval-set.md](../../features/UC6-policy-assistant/eval-set/eval-set.md) (hoặc file CSV đi kèm), đúng tài khoản
  hỏi của từng câu; Q13–Q18, Q28–Q30 chạy bằng **cả hai** tài khoản trong và ngoài đơn vị.
- Gọi `POST /api/v1/assistant/questions` như người dùng thật (token của tài khoản demo), ghi ra CSV: mã câu, tài khoản, câu trả lời, trích dẫn,
  `fallback`, thời gian (ms), token vào/ra (lấy từ log `usage` của `answerer.ts`, hoặc trả thêm trong response khi gọi từ script).
- Chạy được với local (`docker compose`) và staging (`BASE_URL`).
- README ngắn: cách chạy, cách TV2 chấm đúng/sai.

**Xong khi:** TV2 chạy được với 3 câu thử trên local trước 12:00 T5.

<a id="m15"></a>
## M15 – Seed audit 3 năm, đo NFR-2.4

Script đo, không phải tính năng. Nhánh `test/audit-volume`:

- `backend/scripts/seed-audit-volume.sql`: sinh ~3,75 triệu bản ghi audit rải đều 3 năm bằng `generate_series`, đúng các cột và
  loại hành động thật, đối tượng lấy từ nhân viên, đơn nghỉ, tài liệu đã seed. Chỉ chạy trên DB local, không chạy trên staging.
- Đo qua API như người dùng thật: tra theo đối tượng, tra theo khoảng thời gian 1 tháng và 1 năm; mỗi truy vấn 100 lần, lấy p50,
  p95. Kèm `EXPLAIN (ANALYZE, BUFFERS)` để thấy index được dùng.
- Ghi `docs/testing/audit-volume-report.md`: commit, máy đo, số bản ghi, p95 từng truy vấn so với ngưỡng 1 s (NFR-2.4). Không đạt
  thì ghi index cần thêm, không sửa code sau đóng băng. Cập nhật cột trạng thái NFR-2.4 trong SRS.
<a id="m9"></a>
## M9 – Đối chiếu yêu cầu môn học bản cuối

Sửa [doi-chieu-yeu-cau-mon-hoc.md](../../defense/doi-chieu-yeu-cau-mon-hoc.md) theo hiện trạng:

- App Runner → ECS Fargate + ALB sau CloudFront ([ADR-19](../../architecture/adr/ADR-19-api-compute-ecs-alb.md)) ở mục 2.2, 3.2 (P3 IaC), 4.1, câu 4, 6, 7, 8, 10, 11.
- Trạng thái ❌/🟡 → ✅ chỗ nào đã có bằng chứng (staging, MFA, dashboard, chi phí, load test, diễn tập, N7b); giữ 🟡 và ghi thật
  chỗ nào chưa.
- Câu 3, 6, 11, 12: thay "*(cần đo)*" bằng số đo có link biên bản.
- Mục 6: đóng các việc N1 → N13, trỏ sang [tuần 13](README.md).

Review: TV2 mục 1, 2; TV3 mục 3 → 5 phần cloud; TV4 phần số đo.

## M10 – Bảo vệ

- Chủ trì slide (dựa trên mục 5 và 7 của đối chiếu), câu 1, 4, 5, 12 (kiến trúc AI).
- T7 5/12: quay video demo D1 → D6 trên staging (dự phòng nếu mạng hoặc AWS lỗi lúc bảo vệ).
- Điều phối tập T6 4/12 20:00 và CN 6/12 20:00: mỗi câu 30–60 giây, có người hỏi vặn theo cột "Điểm yếu".

<a id="m11"></a>
## M11 – Release

CN 6/12, sau khi các báo cáo đã merge: PR `dev` → `main`, tag `week-13`. Kiểm lại CI xanh trên `main`.

<a id="m13"></a>
## M13 – Báo cáo cuối

Tổng hợp từ đối chiếu bản cuối, ADR, các biên bản. Mỗi thành viên gửi đoạn phần mình trước CN 6/12 12:00.

## Việc đã làm

| Ngày | Việc |
|---|---|
| T4 2/12 | M1: #165, #163, #164, #168 đã merge; PR #170 bật lại tự deploy staging khi merge vào `dev` (L4) |
| T4 2/12 | M6: script `tools/assistant-eval` (chạy 39 lượt, ghép token theo trace id, tổng hợp kết quả chấm), PR #171 |
| T4 2/12 | M15: seed 3,75 triệu bản ghi audit, đo NFR-2.4 qua API: đạt ở local, p95 chậm nhất 404 ms; rủi ro trên RDS `db.t4g.micro` ghi trong [biên bản](../../testing/audit-volume-report.md). PR `test/audit-volume` |
