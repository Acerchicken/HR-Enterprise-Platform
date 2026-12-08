# Kế hoạch và tiến độ – HRHelper (HR Enterprise Platform)

Thư mục này lưu kế hoạch tổng ([`ke-hoach-tong.md`](ke-hoach-tong.md)) và báo cáo tiến độ hàng tuần của nhóm. Mỗi báo cáo thứ 2 đăng lên thread
`[Tên nhóm]_Enterprise HR Platform` trên Discussions được lấy từ file `README.md` của tuần tương ứng.

## Mục lục

| Tuần | Thời gian | Nội dung | File |
|---|---|---|---|
| 4 | 28/9 – 5/10 | Khởi động, phạm vi MVP, phân vai, kế hoạch tổng 10 tuần (báo cáo tuần 4 nằm trong kế hoạch tổng) | [ke-hoach-tong.md](ke-hoach-tong.md) |
| 5 | 5/10 – 12/10 | P1 – Business, Requirements & Cloud Architecture | [tuan-05/](tuan-05/README.md) |
| 6 | 12/10 – 19/10 | P2 – Application, Data & Integration Architecture | [tuan-06/](tuan-06/README.md) |
| 7 | 19/10 – 26/10 | Implementation 1 – Nền tảng (code) | [tuan-07/](tuan-07/README.md) |
| 8 | 26/10 – 2/11 | Implementation 2 – Workflow nghỉ phép | [tuan-08/](tuan-08/README.md) |
| 9 | 2/11 – 9/11 | P3 – Security & DevOps | [tuan-09/](tuan-09/README.md) |
| 10 | 9/11 – 16/11 | Hoàn thiện chức năng (đã tổng kết 16/11) | [tuan-10/](tuan-10/README.md) |
| 11 | 16/11 – 23/11 | 5 UC code xong (UC1, UC3, UC4, UC7, UC5), P4 – Production Engineering (kế hoạch) | [tuan-11/](tuan-11/README.md) |
| 12 bổ sung | 25/11 – 1/12 | Đóng các tiêu chí môn học còn thiếu (N1 → N13) | [tuan-12-bo-sung/](tuan-12-bo-sung/README.md) |
| 13 | 2/12 – 7/12 | Đóng băng, chạy thật và đo trên staging, bảo vệ (M1 → M13) | [tuan-13/](tuan-13/README.md) |

## Cách tổ chức

- `ke-hoach-tong.md`: kế hoạch tổng của cả dự án (phân vai, phạm vi MVP, lịch 10 tuần) và từ 14/11 có thêm lịch hoàn thành từng
  chức năng UC1 → UC7 ở mục 7. Mục 1 và 6 là báo cáo tuần 4, được giữ làm lịch sử. Tên cũ của file là `tuan-04-ke-hoach-tong.md` (đổi ngày 14/11).
- Từ tuần 5, mỗi tuần là một thư mục gồm:
  - `README.md`: bảng tóm tắt việc đã hoàn thành, tóm tắt kế hoạch tuần sau, các quyết định quan trọng của tuần.
  - `TV1_Duong.md` … `TV4_Duy.md`: chi tiết phần việc và output của từng thành viên. Từ tuần 9 mỗi file có thêm mục
    "Góp ý review" để ghi góp ý trước khi mở PR.
- Mỗi quyết định quan trọng được ghi theo cùng một khung:
  1. **Bối cảnh**: vấn đề và ràng buộc.
  2. **Các giải pháp** đã cân nhắc.
  3. **Tiêu chí lựa chọn**: bảng chấm điểm 1–5 cho từng phương án theo từng tiêu chí (5 = tốt nhất). Điểm là đánh giá của nhóm dựa trên NFR và ràng buộc của đồ án.
  4. **Giải pháp được chọn** và lý do.
  5. **Trade-off** chấp nhận được.
  6. **Tiêu chí nghiệm thu**: cách kiểm chứng giải pháp đã chọn đáp ứng đúng yêu cầu.
  7. **Khi nào xem lại**: điều kiện khiến nhóm phải đổi quyết định.

## Phân vai

Tuần 4–6 theo phân vai ban đầu (bảng dưới). Từ tuần 7, phân vai được điều chỉnh theo [ADR-11](../architecture/adr/ADR-11-role-adjustment.md):

| Mã | Thành viên (từ tuần 7) | Vai trò từ tuần 8 |
|---|---|---|
| TV1 | Duong – nhóm trưởng | Code chính (backend, frontend), kiến trúc, review và merge PR, báo cáo thứ 2 |
| TV2 | Thanh | Nghiệp vụ: business rule, quy trình, đối chiếu với requirements |
| TV3 | Bảo | Cloud, IaC và CI/CD |
| TV4 | Duy | Một phần nghiệp vụ (danh mục, quy định nhỏ) và ca kiểm thử, kiểm thử chức năng |

Lưu ý: mỗi thành viên giữ nguyên mã như tuần 4–6 (TV1 Duong, TV2 Thanh, TV3 Bảo, TV4 Duy), chỉ vai trò thay đổi từ tuần 7.

Phân vai ban đầu (tuần 4–6):

| Mã | Thành viên | Vai trò | Phụ trách chính |
|---|---|---|---|
| TV1 | Duong – nhóm trưởng | Project lead + Solution architect | Kế hoạch, báo cáo thứ 2, kiến trúc và ADR, review code; module Leave; AI assistant (tuần 12) |
| TV2 | Thanh | Backend developer | Data model, API spec; module Employee, Organization, Identity & Access, Audit, Search |
| TV3 | Bảo | Frontend developer + Business analyst | Requirements, NFR, user journey; giao diện SPA; kiểm thử chức năng |
| TV4 | Duy | DevOps / Cloud engineer | Cloud, container, CI/CD, IaC; module Document, queue + worker; monitoring, load test |

## Danh sách quyết định (ADR)

ADR (Architecture Decision Record) là bản ghi của một quyết định kiến trúc, gồm bối cảnh, phương án, tiêu chí, lựa chọn, lý do, đánh đổi.
Từ 13/11/2026, mỗi ADR là một file riêng trong [`docs/architecture/adr/`](../architecture/adr/README.md). Danh sách, trạng thái,
mẫu và quy tắc viết đều nằm ở đó. Báo cáo tuần chỉ link tới file ADR.