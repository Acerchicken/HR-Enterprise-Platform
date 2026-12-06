# Tuần 13 – TV4 (Duy): smoke test, load test, biên bản diễn tập, biên bản kiểm thử cuối

Vai trò: kiểm thử. Số đo của TV4 là bằng chứng cho "Measurable NFRs" và câu 3, 6, 7. Các việc tuần 12 bổ sung (N4, N6, N7b) và 5 PR
(#117, #121 → #124) chưa có cập nhật từ 26/11. N7b chuyển sang TV2 (TV1 chốt 2/12) để TV4 tập trung vào đo tải và biên bản.

## Hạn chót

| Hạn | Việc |
|---|---|
| **T4 2/12, 21:00** | Trả lời trong project chat: việc nào kịp, việc nào cần hỗ trợ |
| **T5 3/12, 12:00** | M2: smoke test staging xong, lỗi đã báo |
| **T5 3/12, 21:00** | M5 phần 1: sửa #121, NFR-2.1 local đạt |
| T5 3/12 | M4: ghi biên bản diễn tập cùng TV3 |
| **T6 4/12, 12:00** | M4: PR `docs/test-report-failure` |
| **T6 4/12, 21:00** | M5 phần 2: PR `docs/load-test-staging` |
| **T6 4/12, 18:00** | M10: gửi TV1 bảng số đo cho câu 3, 6, 7 |
| **CN 6/12, 12:00** | M8: PR `docs/test-report-final` |

<a id="m2"></a>
## M2 – Smoke test staging

Theo mục 5 "Kiểm tra sau deploy" của từng `deploy.md`, thứ tự UC8 → UC1 → UC2 → UC3 → UC4 → UC5 → UC7 → UC6, bằng 4 tài khoản demo
TV3 gửi. Mỗi bước ghi Đạt/Không đạt và ảnh; lỗi chặn báo ngay TV1. Kết quả này là phần đầu của biên bản cuối (M8).

<a id="m4"></a>
## M4 – Biên bản diễn tập lỗi

Bảng 6 ca ở [TV3 – M4](TV3_Bao.md#m4). TV4 bấm giờ, chụp ảnh, ghi Đạt/Không đạt so với SRS 6.14.

<a id="m5"></a>
## M5 – Load test (N4)

**Phần 1 (#121, local):** sửa để mỗi VU lấy token một lần ở `setup()` hoặc giữ tới gần hết hạn, rải thời điểm làm mới. Chạy
`LOAD_PROFILE=nfr` (50 request/giây, 15 phút). Mục tiêu NFR-2.1: lỗi < 0,1%. Sửa các góp ý còn lại trên #121.

**Phần 2 (staging, `docs/load-test-staging`), khi TV3 đã đặt 2 task API:**

| Lượt | Cách chạy | Đo |
|---|---|---|
| A | 50 request/giây trong 15 phút | p95, p99 đọc và ghi (NFR-1.1, 1.2), tỉ lệ lỗi (NFR-2.1) |
| B | Như A, TV3 dừng một task API giữa chừng | Tỉ lệ lỗi trong lúc ECS thay task < 1% (NFR-3.2) |
| C | Tăng dần 10 → 50 → 100 → 250 request/giây, mỗi bậc 2 phút | Bậc nào p95 vượt ngưỡng; số task ECS, CPU, kết nối RDS (dashboard) – câu "5× tải" |

Ghi commit, thời gian, cấu hình (số task, cỡ RDS), ảnh dashboard. Đăng nhập trên staging là Cognito có MFA: dùng tài khoản đo riêng
do TV3 tạo hoặc token lấy trước, ghi rõ cách làm.

<a id="m8"></a>
## M8 – Biên bản kiểm thử cuối

`docs/test-report-final`: chạy lại các ca kiểm thử chính trên staging, bảng phủ AC theo UC (AC nào có ca tự động, ca tay, kết quả).
Về 5 PR cũ (TV1 chốt 2/12):

| PR | Việc |
|---|---|
| #121 | Sửa trong M5 phần 1 rồi merge riêng |
| #117 (ca kiểm thử UC3, UC4), #122 (ca bảo mật NFR-5), #123 (UC2, UC5, UC7), #124 (biên bản UC1) | Gộp vào `test-report-final`: lấy phần còn đúng, sửa theo góp ý đang mở trên từng PR, chạy lại trên staging. Khi PR biên bản cuối đã merge, đóng 4 PR này với comment "Đã gộp vào #<số PR biên bản cuối>" |

## M10 – Bảo vệ

Câu 3 (bảng đo), 6 (số đo 5×), 7 (kết quả diễn tập). Tập T6 4/12 20:00, CN 6/12 20:00.

## Việc đã làm

| Ngày | Việc |
|---|---|
