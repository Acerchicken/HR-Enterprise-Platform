# UCn – Tên use case

| Mục | Nội dung |
|---|---|
| Mục tiêu kinh doanh | MT-n (BRD) |
| Tác nhân chính | Vai trò khởi động use case |
| Tác nhân phụ, hệ thống ngoài | Vai trò hoặc hệ thống tham gia |
| Yêu cầu (SRS) | FR-n.1 → FR-n.m |
| Quy tắc | BR-nn, DR-nn, ADR-nn |
| Mức ưu tiên | M / S / C (MoSCoW) |
| Trạng thái | Đã có / Một phần / Kế hoạch tuần N |
| Phiên bản | 1.0 – dd/mm/yyyy |

## 1. Mô tả ngắn

Viết hai đến ba câu nói ai làm gì và để đạt điều gì.

## 2. Tác nhân và quyền

| Tác nhân | Được làm gì trong use case này | Giới hạn theo dữ liệu |
|---|---|---|

## 3. Điều kiện

- **Điều kiện trước:** những điều phải đúng trước khi bắt đầu.
- **Kích hoạt:** sự kiện hoặc thao tác bắt đầu use case.
- **Điều kiện sau khi thành công:** dữ liệu, trạng thái, audit, thông báo sau khi use case xong.
- **Điều kiện sau khi thất bại:** những trạng thái mà hệ thống giữ nguyên.

## 4. Luồng chính

| Bước | Tác nhân | Hệ thống |
|---|---|---|
| 1 | | |

## 5. Luồng thay thế

- **A1 (từ bước n):** …

## 6. Ngoại lệ

Người viết rà theo các nhóm ở [README](README.md#rà-ngoại-lệ). Ngoại lệ chung của mọi API (401, 413, trường lạ…) không được lặp lại ở đây.

| Mã | Tình huống | Hệ thống phản hồi |
|---|---|---|
| E1 | | HTTP … `CODE` |

## 7. Quy tắc áp dụng

Mục này chỉ link tới BR, DR, ADR và không chép lại nội dung.

## 8. Dữ liệu vào

| Trường | Bắt buộc | Kiểm tra |
|---|---|---|

## 9. Giao diện và API

> Mục này chỉ mô tả màn hình riêng của tính năng. Nav bar, trang chủ, popup, màu và cách báo lỗi theo [giao diện chung](frontend.md).

| Bước | Màn hình | API |
|---|---|---|

## 10. Yêu cầu phi chức năng liên quan

Liệt kê các NFR-n.m áp dụng riêng cho use case này.

## 11. Kiểm thử

Chi tiết nằm ở `test.md`. Mục này chỉ link, không chép lại.

## 12. Hiện trạng và việc còn lại

Ghi phần đã có trên `dev` và phần còn thiếu. Ai làm và làm tuần nào được ghi ở mục 4 của `requirements.md`.

## 13. Thiết kế đề xuất cho phần chưa có

Với tính năng chưa code, mục này đề xuất API, dữ liệu và màn hình để người code có chỗ bám. Người code chốt và sửa mục này trong PR.
