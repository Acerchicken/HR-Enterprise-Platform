# Tuần 13 – TV2 (Thanh): báo cáo đánh giá trợ lý, smoke test nghiệp vụ, câu 2, 3, 12

Vai trò: nghiệp vụ. TV2 soạn bộ câu hỏi (N7a, #153) nên chấm đúng/sai nhanh và chính xác nhất; vì vậy tuần này nhận thêm N7b
(đề xuất, TV1 chốt T4 2/12).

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

## Việc đã làm

| Ngày | Việc |
|---|---|
