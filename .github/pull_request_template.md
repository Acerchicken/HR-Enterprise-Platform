## Mục đích
<!-- PR này làm gì, thuộc công việc tuần nào trong kế hoạch -->

Tính năng và tiêu chí: <!-- ví dụ: UC4, AC-4.3.1 → AC-4.3.4 (docs/features/UC4-approve-leave-request/requirements.md). Không thuộc tính năng nào thì ghi "–" -->

Issue: <!-- "Closes #n" nếu PR giải quyết xong issue, "Refs #n" nếu chỉ liên quan; không có issue thì ghi "–" -->

## Thay đổi chính
-

## Cách kiểm tra
- [ ] `npm run lint` và `npm test` (backend) qua
- [ ] `npm run test:e2e` qua (nếu đổi API)
- [ ] Đã chạy `npm run openapi` (nếu đổi API)
- [ ] Có migration mới? Đã thử `migration:run` và `migration:revert`
- [ ] Đã cập nhật `requirements.md`, `spec.md`, `deploy.md`, `test.md` của tính năng (nếu PR đổi hành vi, cấu hình hoặc test)

## Ảnh hưởng tới phân quyền / dữ liệu nhạy cảm
<!-- Không có / mô tả -->
