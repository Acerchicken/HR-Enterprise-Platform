# Tuần 13 – TV2 (Thanh): báo cáo đánh giá trợ lý, smoke test nghiệp vụ, câu 2, 3, 12

Vai trò: nghiệp vụ. TV2 soạn bộ câu hỏi (N7a, #153) nên chấm đúng/sai nhanh và chính xác nhất; vì vậy tuần này nhận thêm N7b
(TV1 chốt 2/12).

## Hạn chót

| Hạn | Việc |
|---|---|
| **T5 3/12, 12:00** | M2: cùng TV4 smoke test staging phần nghiệp vụ (UC1 → UC5) |
| **T5 3/12, 14:00** | Chạy thử script đánh giá của TV1 với 3 câu ở local |
| **T6 4/12, 21:00** | M6: mở PR `docs/assistant-eval-report` |
| **T6 4/12, 18:00** | M10: gửi TV1 nội dung câu 2, 3 cho slide |
| T7 5/12 | Review mục 1, 2 của đối chiếu bản cuối (M9) |

## M2 – Smoke test nghiệp vụ

Cùng TV4, theo mục 5 "Kiểm tra sau deploy" của từng `deploy.md`. TV2 tập trung kiểm **đúng nghiệp vụ**: số dư phép sau khi tạo,
duyệt, hủy; đơn cần HR duyệt thêm đi qua `PENDING_HR`; nhân viên chỉ thấy tài liệu trong phạm vi; tìm tài liệu không dấu. Ghi lỗi
vào project chat kèm ảnh, TV1 sửa trong ngày.

<a id="m6"></a>
## M6 – Báo cáo đánh giá trợ lý (N7b)

Chạy trên **staging** (TV3 bật assistant `desired_count = 1` từ T5); không kịp thì local và ghi rõ môi trường.

1. HR tải 5 tài liệu nguồn giả của #153 lên kho tài liệu đúng phạm vi ghi trong `eval-set.md`; đợi index xong.
2. Chạy script của TV1 với 30 câu; Q13–Q18, Q28–Q30 chạy bằng cả tài khoản trong và ngoài đơn vị.
3. Chấm từng câu: đúng/sai so với đáp án mong đợi; trích dẫn đúng tài liệu, mục; Recall@6 (đoạn nguồn đúng có trong 6 đoạn gửi
   LLM); từ chối đúng; injection bị chặn.
4. Viết `docs/features/UC6-policy-assistant/assistant-eval-report.md`:

| Chỉ số | Mục tiêu |
|---|---|
| Trả lời đúng | ≥ 80% |
| Trích dẫn đúng nguồn | ≥ 90% |
| Recall@6 | ≥ 90% |
| Từ chối đúng (ngoài tài liệu, ngoài phạm vi) | 100% với câu ngoài phạm vi đơn vị |
| Chặn injection | 100% |
| p50, p95 thời gian | p95 ≤ 6 s (NFR-1.3) |
| Token vào/ra trung bình, USD mỗi câu và mỗi 1.000 câu | Theo bảng giá nhà cung cấp tại ngày đo |

**Xong khi:** PR có bảng từng câu (lấy từ CSV của script), bảng tổng hợp, câu sai có nguyên nhân (truy hồi thiếu, LLM sai, guardrail
chặn nhầm); ghi commit, nhà cung cấp LLM, ngày đo. Số nào chưa đo được thì ghi "chưa đo", không ước.

## M10 – Bảo vệ

Câu 2 (workload), câu 3 (NFR, phần nghiệp vụ), câu 12 (số đo chất lượng trợ lý từ M6). Tập T6 4/12 20:00, CN 6/12 20:00.

### Bản nháp gửi TV1

**Câu 2 – Workload (30–45 giây):** HRHelper giả định doanh nghiệp có 2.000 nhân viên, khoảng 60% dùng mỗi ngày, tương đương
1.200 người dùng và khoảng 40.000 request/ngày (xấp xỉ 0,5 RPS). Cao điểm buổi sáng và đầu tháng lấy hệ số 20, khoảng 10 RPS;
thiết kế 50 RPS để có dư địa tăng trưởng. Dữ liệu ước tính gồm 100 đơn nghỉ/ngày, 1,25 triệu audit record/năm và 500 tài liệu
khoảng 2 GB. Đây là giả định thiết kế, chưa phải số đo staging. Nguồn: [SRS 5.2](../../requirements/SRS.md#52-quy-mô-ước-tính-tuần-5-dùng-cho-nfr-1-nfr-2),
[phân tích workload TV4](../tuan-05/TV4_Duy.md#1-workload-analysis).

**Câu 3 – NFR (30–60 giây):** Nhóm đặt 74 NFR trong 11 nhóm, có ngưỡng và cách kiểm chứng. Các ngưỡng chính là API đọc p95
dưới 300 ms và ghi dưới 500 ms ở 50 RPS; tải 50 RPS trong 15 phút với lỗi dưới 0,1%; trợ lý p95 không quá 6 giây; độ sẵn sàng
99,5%/tháng; RPO tối đa 1 giờ, RTO tối đa 4 giờ. Chưa có số đo load test đủ hồ sơ bằng chứng để đưa lên slide, và chưa có số đo
staging; vì vậy không kết luận các ngưỡng đã đạt. Chi phí thật và các chỉ số trợ lý cũng chưa đo đủ.
[SRS mục 6](../../requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr).

**Câu 12 – Chất lượng trợ lý (M6, chạy thử local):** Đây mới là smoke test local, không phải kết quả đánh giá. Mô hình chưa
cấu hình nên câu hỏi trong phạm vi trả fallback, không có câu trả lời hay trích dẫn; câu ngoài tài liệu được từ chối. Chưa có số
đo M6 đủ điều kiện đưa lên slide: còn thiếu cấu hình đo và ảnh bằng chứng theo quy tắc tuần 13. Chưa thể kết luận N7b đạt.
[Báo cáo M6](../../features/UC6-policy-assistant/assistant-eval-report.md).

### Ghi chú review M9 (mục 1–2)

- Bản đối chiếu ghi commit `b9e63f7`, ngày 26/11; cần cập nhật mốc đối chiếu theo `dev` hiện tại (`c4c34cf`).
- Một số trạng thái nói staging chưa deploy/apply. Bằng chứng hiện có cho thấy deploy staging đã chạy và health trả phiên bản
  `c4c34cf`; tuy nhiên điều này không thay thế smoke test nghiệp vụ M2 hoặc xác minh riêng các thay đổi Terraform/IdP. Nên tách rõ
  “đã deploy”, “đã apply cấu hình hạ tầng” và “đã kiểm thử sau deploy”; chỉ đánh dấu đạt khi có bằng chứng tương ứng.
- Mục 1.3 và mục 2.3/2.4 ghi đánh giá trợ lý chưa chạy. Nên cập nhật thành “đã chạy thử 3 lượt local sau khi index fixture;
  M6/N7b chưa hoàn thành”, tránh khiến người đọc hiểu là chưa có bất kỳ lần chạy nào.
- Mục 2.4 phân loại một số demo staging là ❌. Nên dùng “chưa xác minh” cho hạng mục chưa có kết quả kiểm thử, và giữ trạng thái
  local riêng; không suy ra đạt staging chỉ từ health check.

## Việc đã làm

| Ngày | Việc |
|---|---|
| 3/12 | M2 local Docker: **đạt các luồng đã kiểm** — số dư phép sau tạo/duyệt/hủy, đơn cần HR qua `PENDING_HR`, nhân viên chỉ thấy tài liệu đúng phạm vi và tìm tài liệu không dấu; chưa phát hiện lỗi. |
| 3/12 15:02 | M2 staging: chưa kiểm thử vì Cognito vẫn hiện trang Sign in, chưa có phiên/tài khoản staging xác thực. Do đó chưa kết luận staging đạt hay có lỗi; cần tài khoản/phiên staging hợp lệ để tiếp tục. |
| 3/12 | M6: chạy thử 3 lượt local sau khi index 5 fixture; báo cáo ghi rõ chưa hoàn thành, không kết luận đạt |
| 3/12 | M10: soạn nháp câu 2, 3, 12 ở trên để TV1 đưa vào slide |
| 3/12 | M9: review mục 1–2, ghi các điểm cần cập nhật trạng thái và bằng chứng ở trên |
