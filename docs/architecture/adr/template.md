# ADR-nn – Tên quyết định

| Mục | Nội dung |
|---|---|
| Trạng thái | Đề xuất / Đã chấp nhận / Bị thay thế bởi ADR-nn / Đã hủy |
| Ngày quyết định | dd/mm/yyyy (ngày PR được merge) |
| Thời điểm | Tuần N (dd/mm – dd/mm/yyyy) |
| Người viết | TVn (Tên) |
| Góc nhìn | Hệ thống / Phần mềm / Cả hai / Nghiệp vụ / Dự án |
| ADR liên quan | ADR-nn, ... |
| Yêu cầu liên quan | NFR-n.m, FR-x.y ([SRS](../../requirements/SRS.md)) |

## Lịch sử thay đổi

- dd/mm/yyyy: thay đổi gì, vì sao, link tới nơi quyết định.

## 1. Bối cảnh

Vấn đề cần quyết định, hiện trạng (code, hạ tầng, tài liệu đang có), vì sao phải quyết định vào lúc này. Ghi sự thật kiểm chứng
được (file, PR, yêu cầu); không ghi số liệu đo đạc chưa đo.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc** (không đổi được trong phạm vi quyết định này): ngân sách, thời hạn, nhân lực, NFR, ADR đã chấp nhận.

**Yếu tố quyết định** (điều quan trọng nhất khi so sánh): mỗi yếu tố trở thành một tiêu chí ở mục 4.

## 3. Các phương án

Mỗi phương án một mục con, đủ cụ thể để người đọc hình dung được cách làm. Ưu và nhược điểm phải cụ thể cho dự án này
(dẫn tới yêu cầu, ràng buộc, code), không chỉ là nhận xét chung về công nghệ.

### A. Tên phương án

Mô tả: làm gì, thay đổi ở đâu.

- **Ưu điểm:** ...
- **Nhược điểm:** ...

### B. Tên phương án

...

## 4. So sánh theo tiêu chí

Điểm 1–5 (5 là tốt nhất theo tiêu chí đó), không trọng số, không phần trăm. Cột "Căn cứ" giải thích vì sao các phương án
được điểm như vậy.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| | | | | |

## 5. Quyết định

**Phương án được chọn:** X.

**Lý do chọn:** vì sao X hơn từng phương án còn lại, không chỉ nhắc lại tổng điểm. Nếu chọn phương án không có tổng điểm cao
nhất thì phải nói rõ tiêu chí nào được coi là quyết định.

**Chi tiết:** các quyết định con, quy tắc, cấu hình cụ thể.

## 6. Hệ quả

**Tích cực:** điều hệ thống, nhóm được hưởng.

**Tiêu cực và đánh đổi:** điều chấp nhận mất đi, kèm cách giảm thiểu.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| | Thấp / Trung bình / Cao | Thấp / Trung bình / Cao | |

## 8. Tiêu chí nghiệm thu

Điều kiện đo được để biết quyết định đã được thực hiện đúng.

## 9. Khi nào xem lại

Điều kiện cụ thể khiến phải quyết định lại.
