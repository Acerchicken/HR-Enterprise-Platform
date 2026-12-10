# ADR-11 – Điều chỉnh phân vai cho giai đoạn code

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 26/10/2026 |
| Thời điểm | Tuần 7 (19/10 – 26/10/2026) |
| Người viết | TV1 (Dương) |
| Góc nhìn | Dự án |
| ADR liên quan | – |
| Nguồn gốc | Mục quyết định trong [tuần 7](../../progress/tuan-07/README.md) |

## Lịch sử thay đổi

- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm hay trạng thái.

## 1. Bối cảnh

Kế hoạch tuần 6 chia phần code tuần 7 cho cả 4 người theo module. Thực tế tuần 7 chỉ TV1 code; TV4, TV2, TV3 chưa có công việc
hoàn thành. Còn 6 tuần, phần code đã có khung thống nhất (modular monolith, NestJS, quy ước phân quyền), và mỗi thành viên vẫn cần
có đóng góp rõ ràng, kiểm chứng được trên repo.

Câu hỏi cần quyết định: chia lại vai trò thế nào để vừa kịp tiến độ, vừa giữ code nhất quán, vừa có đóng góp của từng người.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Còn 6 tuần tới cuối kế hoạch; output từng tuần của kế hoạch tổng đã chốt.
- Mức tham gia thực tế của nhóm khác kế hoạch.
- Môn học đánh giá đóng góp cá nhân qua repo.

**Yếu tố quyết định:**

1. Khả thi với thực tế tham gia.
2. Kiến trúc và code nhất quán.
3. Mỗi thành viên có output riêng, kiểm chứng được.
4. Không dồn rủi ro vào một người.
5. Bám kế hoạch tổng.

## 3. Các phương án

### A. Giữ phân vai cũ

Mỗi người code module của mình như kế hoạch tuần 4.

- **Ưu điểm:**
  - Rủi ro chia đều; mỗi người có module riêng để trình bày.
  - Không phải đổi kế hoạch.
- **Nhược điểm:**
  - Tuần 7 đã cho thấy không khả thi: ba module không có tiến độ.
  - Bốn phong cách code khác nhau trên một khung vừa dựng; khó giữ ranh giới module và quy ước phân quyền.
  - Module trễ chặn luồng end-to-end ([ADR-05](ADR-05-mvp-scope.md)).

### B. Một người code chính, ba người theo chuyên môn

TV1 code; TV2 nghiệp vụ; TV3 cloud, IaC, CI/CD; TV4 một phần nghiệp vụ + ca kiểm thử.

- **Ưu điểm:**
  - Khớp thực tế tham gia; code do một người viết nên nhất quán.
  - Mỗi người có output đúng chuyên môn (business rule, IaC và CI, ca kiểm thử), kiểm chứng được qua PR, issue.
  - Nghiệp vụ và kiểm thử đi trước hoặc song song code, bắt lệch sớm.
- **Nhược điểm:**
  - TV1 là điểm nghẽn và điểm lỗi đơn của cả dự án.
  - Ba người còn lại ít làm trực tiếp với code ứng dụng, khó trả lời câu hỏi về code khi bảo vệ.

### C. Code theo cặp

Hai cặp, mỗi cặp một nửa số module.

- **Ưu điểm:**
  - Rủi ro chia cho hai cặp; người yếu học từ người mạnh.
- **Nhược điểm:**
  - Vẫn phụ thuộc hai người chưa có tiến độ ở tuần 7.
  - Hai phong cách code; cần thời gian phối hợp trong cặp.
  - Khó tách đóng góp của từng người trong cặp.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A | B | C | Căn cứ |
|---|---|---|---|---|
| Khả thi với thực tế tham gia của nhóm | 1 | 5 | 2 | Tuần 7 chỉ TV1 code |
| Kiến trúc và code nhất quán | 2 | 5 | 3 | B một người viết; A bốn người |
| Mỗi thành viên có output riêng, kiểm chứng được | 4 | 4 | 3 | A, B mỗi người một phần riêng; C khó tách trong cặp |
| Không dồn rủi ro vào một người | 4 | 2 | 4 | B dồn code vào TV1 |
| Bám kế hoạch tổng 10 tuần (output từng tuần) | 3 | 4 | 3 | B giữ output, chỉ đổi người làm |

## 5. Quyết định

**Phương án được chọn:** B. Output từng tuần của kế hoạch tổng được giữ nguyên; chỉ người làm thay đổi.

**Lý do chọn:**

- A và C đều dựa vào mức tham gia code mà tuần 7 cho thấy là không có; chọn chúng là chấp nhận trễ.
- B thua ở rủi ro dồn vào một người; rủi ro này được giảm bằng tiêu chí output hằng tuần cho từng người và điều kiện xem lại
  khi TV1 trễ.

## 6. Hệ quả

**Tích cực:**

- Code nhất quán; quy ước kiến trúc được giữ.
- Mỗi người có sản phẩm đúng chuyên môn: business rule (TV2), hạ tầng và CI (TV3), ca kiểm thử (TV4).
- Các ADR sau tính công sức theo ràng buộc "một người code" ([ADR-14](ADR-14-org-unit-types.md) → [ADR-18](ADR-18-authorization.md)).

**Tiêu cực và đánh đổi:**

- TV1 gánh toàn bộ code ứng dụng, nên là điểm nghẽn: nếu TV1 vắng hoặc chậm thì cả nhóm chậm.
- Ba thành viên còn lại ít trực tiếp với code ứng dụng, nên phải chủ động đọc code để trả lời được ở phần Architecture Defense.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| TV1 vắng hoặc chậm | Trung bình | Cao | Điều kiện xem lại: chuyển một phần code cho thành viên khác |
| Thành viên khác không trả lời được câu hỏi về code khi bảo vệ | Trung bình | Trung bình | Đọc code chủ động; tham gia review PR |
| Output của thành viên chỉ là hình thức | Trung bình | Trung bình | Tiêu chí nghiệm thu cụ thể theo từng người |

## 8. Tiêu chí nghiệm thu

- Mỗi tuần, mỗi thành viên có ít nhất một PR hoặc issue bằng tài khoản GitHub của chính mình.
- TV2: mỗi use case có bảng business rule trước khi TV1 code; mọi điểm lệch giữa code và requirements được mở issue.
- TV3: CI chạy trên mọi PR từ tuần 8; IaC tạo lại được môi trường staging từ tuần 9.
- TV4: mỗi business rule có ít nhất một ca kiểm thử; mỗi ca có test tự động tương ứng; có biên bản kiểm thử chức năng hàng tuần.

## 9. Khi nào xem lại

- TV1 trễ kế hoạch 2 tuần liên tiếp: chuyển một phần code (ví dụ module Document hoặc màn hình frontend) cho thành viên khác.
