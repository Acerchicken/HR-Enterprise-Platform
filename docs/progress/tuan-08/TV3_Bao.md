# Tuần 8 – TV3 (Bảo): cloud, IaC và CI/CD

Vai trò: chọn cloud provider, chi phí, CI/CD, hạ tầng bằng code, hạ tầng chạy local.

## Cập nhật 31/10: việc còn lại đến hết tuần

Tình trạng: `chore/rabbitmq-mailpit` (PR #10) và `ci/github-actions` (PR #11) đã vào `dev`. TV1 đã sửa thêm lỗi Mailpit không
khởi động (thiếu `MP_SMTP_AUTH_ALLOW_INSECURE`, PR #15). [ADR-12](../../architecture/adr/ADR-12-cloud-provider.md) (PR #12) mở đúng hạn, còn 2 điểm cần sửa trong review.

| Hạn | Việc | Output |
|---|---|---|
| **Thứ 7 (31/10), 21:00** | Sửa 2 điểm "Cần sửa" trong review PR #12: mạng ra của App Runner khi gắn VPC Connector (NAT hoặc VPC endpoint, cộng chi phí); chuyển sang Cognito cần sửa module identity (claim `azp` → `client_id`, `cognito:groups`) | Push lên nhánh `docs/adr-12-cloud-provider`, PR #12 được merge |
| Trong 24 giờ kể từ khi được gán | Review PR `feat/leave-outbox-worker` của TV1 (phần RabbitMQ, Mailpit, worker) | Review trên GitHub |
| **Thứ 2 (2/11), 9:00** | Điền mục "Việc đã làm" ở cuối file này | |

## Hạn chót

| Hạn | Việc |
|---|---|
| **Thứ 4 (28/10), 12:00** | PR `chore/rabbitmq-mailpit` được merge vào `dev` (TV1 cần để viết worker từ chiều thứ 4) |
| **Thứ 4 (28/10), 21:00** | Mở PR `ci/github-actions` vào `dev` |
| **Thứ 5 (29/10)** | CI chạy được trên PR; báo TV1 bật branch protection |
| **Thứ 6 (30/10), 21:00** | Mở PR `docs/adr-12-cloud-provider` vào `dev`: [ADR-12](../../architecture/adr/ADR-12-cloud-provider.md) + bảng mapping + chi phí |
| Trong 24 giờ kể từ khi được gán | Review PR của TV1 có đụng tới hạ tầng (worker, queue) |
| **Thứ 2 (2/11), 9:00** | Điền mục "Việc đã làm" ở cuối file này |

## Việc cần làm

| Nhánh | Việc | Output | Hạn PR vào `dev` |
|---|---|---|---|
| `chore/rabbitmq-mailpit` | Thêm service RabbitMQ (có management UI) và Mailpit vào `docker-compose.yml`; biến môi trường mẫu trong `.env.example`; ghi cách mở UI vào `README.md` | `docker-compose.yml`, `.env.example`, `README.md` | **Thứ 4 (28/10)**, TV1 cần để viết worker |
| `ci/github-actions` | Workflow chạy khi có PR vào `dev` hoặc `main`: cài dependency, `npm run lint` và `npm test` cho backend, `npm run build` cho frontend | `.github/workflows/ci.yml` | Thứ 4 (28/10) |
| `docs/adr-12-cloud-provider` | So sánh 2–3 cloud provider (credit sinh viên, chi phí, dịch vụ managed cần dùng: database, object storage, identity, queue, container); viết [ADR-12](../../architecture/adr/ADR-12-cloud-provider.md) theo khung quyết định; map 7 capability của kiến trúc v1 sang dịch vụ cụ thể; ước tính chi phí/tháng | ADR-12 trong `docs/progress/tuan-08/README.md`, `docs/cloud/mapping.md` | Thứ 6 (30/10) |

Sau khi CI chạy được: nhờ TV1 (chủ repo) bật branch protection cho `main` và `dev` (bắt buộc qua PR, CI phải xanh).

## Cách làm trên git

```bash
git checkout dev && git pull
git checkout -b chore/rabbitmq-mailpit
# sửa file, rồi:
git add docker-compose.yml .env.example README.md
git commit -m "chore(infra): add RabbitMQ and Mailpit to docker-compose"
git push -u origin chore/rabbitmq-mailpit
# lên GitHub mở PR: base = dev. Làm xong nhánh này mới tách nhánh tiếp theo từ dev.
```

## Việc đã làm

_Điền cuối tuần._
