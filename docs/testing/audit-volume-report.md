# Biên bản đo NFR-2.4: tra cứu audit với 3 năm dữ liệu

> Đây là việc M15 tuần 13. Người đo là TV1 (Dương), thực hiện bằng Claude Code. Số liệu được đo ngày 2/12/2026 trên máy local, **chưa đo trên staging**.

## 1. Kết luận

**Đạt ở local.** Với 3.750.000 bản ghi audit rải đều 3 năm, mọi truy vấn tra cứu qua API có p95 dưới 1 s; chậm nhất là lọc
"khoảng thời gian 1 năm" (p95 367 ms với HR, 404 ms với người chỉ có ADMIN). Index đang có (`ix_audit_entity`, `ix_audit_actor`,
BRIN `ix_audit_at`) đều được dùng; không cần thêm index.

**Rủi ro trên staging:** máy đo có 16 GB RAM nên cả bảng (787 MB) và index nằm gọn trong cache. RDS staging là `db.t4g.micro`
(1 GB RAM). Phần tốn nhất là câu `COUNT` của lọc theo năm, vì câu này phải đọc khoảng 1,25 triệu dòng; khi cache Postgres lạnh, riêng câu này mất
893 ms (mục 4). Vì vậy không ghi "Đạt trên staging" cho tới khi đo ở đó, và không seed 3,75 triệu bản ghi lên staging đang demo.

## 2. Môi trường

| Mục | Giá trị |
|---|---|
| Commit | `dev` a29ac36 + script của PR này |
| Máy | Container Linux, 4 vCPU Intel Xeon 2,1 GHz, 16 GB RAM |
| Database | PostgreSQL 16.15, cấu hình mặc định (`shared_buffers` 128 MB), cùng máy với API |
| API | `node dist/main.js`, `NODE_ENV=development`, `AUTH_MODE=dev` (token `dev:hr@hr.local`, `dev:admin@hr.local`), rate limit nâng lên 100.000 request/phút chỉ cho lượt đo (`RATE_LIMIT_OVERRIDES`) |
| Dữ liệu nền | `npm run seed`: 28 đơn vị, 12 chức danh, 2.000 nhân viên, 23 HR |
| Dữ liệu audit | [`backend/scripts/seed-audit-volume.sql`](../../backend/scripts/seed-audit-volume.sql): 3.750.000 bản ghi, 2/12/2023 → 2/12/2026, chèn theo thứ tự thời gian, mất 2 phút 3 giây. Bảng 787 MB, `ix_audit_entity` 436 MB, `ix_audit_actor` 242 MB, khóa chính 80 MB, BRIN `ix_audit_at` 40 kB |

Phân bố theo đối tượng như sau: đơn nghỉ 1.690.022 (45 %), hồ sơ nhân viên 1.423.024 (38 %), tài liệu 225.101, số dư phép 187.628, còn lại
(đơn vị, chức danh, ngày lễ, ủy quyền, tài khoản, role) mỗi loại khoảng 37.000. Đối tượng nhân viên, đơn vị, chức danh, người thực
hiện là bản ghi thật của seed; đơn nghỉ (150.000 mã) và tài liệu (300 mã) là UUID sinh ra vì seed không có đơn nghỉ, tài liệu. Truy
vấn audit không join sang các bảng đó nên không ảnh hưởng số đo.

## 3. Kết quả qua API

[`backend/scripts/measure-audit-volume.mjs`](../../backend/scripts/measure-audit-volume.mjs): `GET /api/v1/audit-logs` (`page=1`,
`size=20`, như trang `/audit`); mỗi truy vấn chạy 100 lần sau 3 lần khởi động; đối tượng, người thực hiện, khoảng thời gian được chọn ngẫu
nhiên trong dữ liệu ở mỗi lần. Thời gian được tính từ phía client (gồm xác thực, query trang, query đếm, lấy tên người thực hiện, JSON).
Lượt này chạy sau khi xóa cache hệ điều hành và khởi động lại Postgres; cột "Lần đầu" là lần gọi đầu tiên của mỗi truy vấn.

| Truy vấn | Lần đầu (ms) | p50 (ms) | p95 (ms) | max (ms) | Số dòng khớp (TB) | NFR-2.4 (p95 < 1 s) |
|---|---|---|---|---|---|---|
| Theo đối tượng: một nhân viên | 119 | 8 | 11 | 13 | 713 | Đạt |
| Theo đối tượng: một đơn nghỉ | 6 | 6 | 8 | 14 | 12 | Đạt |
| Theo người thực hiện (một HR) | 49 | 18 | 68 | 73 | 85.007 | Đạt |
| Người thực hiện + 1 tháng | 11 | 7 | 10 | 15 | 2.329 | Đạt |
| Khoảng thời gian 1 tháng (HR) | 109 | 81 | 93 | 102 | 102.570 | Đạt |
| Khoảng thời gian 1 năm (HR) | 299 | 327 | 367 | 406 | 1.253.021 | Đạt |
| Khoảng thời gian 1 năm (chỉ ADMIN, ẩn audit nghỉ phép) | 335 | 357 | 404 | 427 | 625.585 | Đạt |
| 1 tháng + hành động `LEAVE_APPROVE` | 82 | 84 | 99 | 124 | 13.318 | Đạt |

Lượt đo trước đó (cache ấm, không xóa cache) cho số gần như nhau: 1 năm HR p95 359 ms, theo người thực hiện p95 234 ms.

Ghi chú: script lấy mẫu đối tượng bằng `psql` trước khi đo, nên cột "Lần đầu" không hoàn toàn lạnh. Số lạnh thật của từng câu SQL nằm ở mục 4.

## 4. Kế hoạch thực thi (`EXPLAIN (ANALYZE, BUFFERS)`, ngay sau khởi động lại Postgres)

API chạy hai câu cho mỗi trang: câu lấy 20 dòng (`ORDER BY at DESC, id DESC LIMIT 20`) và câu đếm `COUNT(DISTINCT id)` cho tổng số
dòng (`getManyAndCount` của TypeORM).

| Truy vấn | Câu | Kế hoạch | Thời gian |
|---|---|---|---|
| Theo đối tượng | Trang | Index Scan Backward `ix_audit_entity`, đọc 21 dòng | 0,3 ms |
| Theo đối tượng | Đếm | Index Scan `ix_audit_entity`, 729 dòng | 4 ms |
| Theo người thực hiện | Trang | Index Scan Backward `ix_audit_actor` | 0,2 ms |
| Theo người thực hiện | Đếm | Bitmap Index Scan `ix_audit_actor` → Bitmap Heap Scan, 85.654 dòng, đọc 58.977 trang từ đĩa | 349 ms |
| 1 năm | Trang | Bitmap Index Scan BRIN `ix_audit_at` → Parallel Bitmap Heap Scan (2 worker), top-N heapsort | 220 ms |
| 1 năm | Đếm | Index Scan khóa chính, 1.251.370 dòng, đọc 110.924 trang từ đĩa | **893 ms** |

Các index đều được dùng đúng chỗ: BRIN 40 kB đủ để chỉ đọc phần bảng trong khoảng thời gian, vì dữ liệu chèn theo thời gian.

## 5. Nếu staging không đạt (không sửa sau đóng băng, ghi để làm sau)

1. Câu đếm là phần chậm. Hướng sửa: khi chỉ lọc theo thời gian, trả `total` là ước lượng (`EXPLAIN` hoặc `reltuples`), hoặc đếm tối
   đa 10.001 dòng (`SELECT count(*) FROM (… LIMIT 10001)`), khớp với giới hạn E7 chỉ cho xem 10.000 dòng đầu. Cách này đổi API nên cần
   cập nhật spec UC7.
2. Bỏ `DISTINCT` trong câu đếm (TypeORM thêm vì có thể join; truy vấn audit không join) để tránh sort 1,25 triệu `id`.
3. Partition `audit.audit_log` theo tháng khi dữ liệu vượt 3 năm, và bỏ partition cũ theo chính sách lưu trữ.

## 6. Cách chạy lại

```bash
docker compose up -d db && cd backend && npm run migration:run && npm run seed && cd ..
PGOPTIONS='-c hr.allow_audit_seed=yes' psql "postgresql://hr:hr@localhost:5432/hr" -f backend/scripts/seed-audit-volume.sql

# API ở chế độ token dev, nâng rate limit cho lượt đo
cd backend && npm run build && DB_HOST=localhost DB_USER=hr DB_PASSWORD=hr DB_NAME=hr DB_SSL=off AUTH_MODE=dev \
  RATE_LIMIT_OVERRIDES='{"global":{"minute":100000}}' node dist/main.js &
cd .. && N=100 node backend/scripts/measure-audit-volume.mjs
```

Script seed từ chối chạy nếu thiếu `hr.allow_audit_seed=yes`. Bảng audit là append-only (trigger chặn sửa, xóa), nên muốn bỏ dữ liệu
seed thì phải tạo lại database local (`docker compose down -v`).
