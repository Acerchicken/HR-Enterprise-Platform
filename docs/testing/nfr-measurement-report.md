# Báo cáo đo NFR và đối chiếu bằng chứng (10/12/2026)

> **Mục đích:** gom về một chỗ, với từng NFR trong [SRS mục 6](../requirements/SRS.md#6-yêu-cầu-phi-chức-năng-nfr): đã đo chưa, số đo
> bao nhiêu, đo ở đâu, bằng chứng nằm ở file nào. Với NFR chưa có số, nhóm đo bổ sung ngày 10/12/2026 trên docker compose
> local và trên phần staging còn chạy khi staging tắt (CloudFront và S3). NFR nào không đo được thì ghi lý do.
>
> **Nguyên tắc:** chỉ ghi số có file bằng chứng hoặc có trong báo cáo đã merge. Số local không thay cho số staging: cột "Môi trường"
> ghi rõ từng số đo ở đâu.

## 1. Môi trường và công cụ đo ngày 10/12/2026

| Mục | Giá trị |
|---|---|
| Code | nhánh `dev`, commit `5dcac89` |
| Máy đo local | Windows 11, 16 luồng CPU, Docker Desktop (engine 28.0.1). Toàn bộ hệ thống chạy trên 1 máy: API, worker, notification, assistant, PostgreSQL 16 + pgvector, Keycloak 26.0.7, RabbitMQ, Mailpit, S3Mock, web (nginx) |
| Dữ liệu local | seed sẵn 2.022 nhân viên, 2.000 bản ghi `employee_sensitive` |
| Staging | **đang tắt** (ECS 0 task, RDS dừng). Chỉ đo phần không cần bật: CloudFront + S3 phục vụ web tĩnh (`d2lu1u91xvflv5.cloudfront.net`) |
| Công cụ | k6 (image `grafana/k6`), Lighthouse 12.8.2 (Chrome headless, mobile, giả lập 4G), OpenSSL 3.2.3, curl, jq, Jest `--coverage`, Mailpit API, Keycloak Admin API |
| Thời gian | 20:50 → 21:45 GMT+7 ngày 10/12/2026 |
| Script | [`tests/nfr/`](../../tests/nfr/): `email-latency.mjs`, `queue-outage.sh`, `security-checks.sh`, `lockout-check.sh`, `lighthouse-summary.cjs`; tải dùng [`tests/load/hrhelper-load.js`](../../tests/load/hrhelper-load.js) |
| Bằng chứng thô | [`evidence/nfr-2026-12-10/`](evidence/nfr-2026-12-10/) |

Bằng chứng có từ trước, dùng lại trong bảng:

| Ký hiệu | Nguồn | Nội dung |
|---|---|---|
| **[M5]** | [load-test-staging-report.md](load-test-staging-report.md) (PR #181) | k6 trên staging 07/12: lượt A2 50 req/s × 15 phút, lượt B tắt 1/2 task, lượt C tăng 5× |
| **[M4]** | [failure-drill-report.md](failure-drill-report.md) (PR #180) | 6 ca diễn tập lỗi trên staging 07/12, gồm PITR, rollback, tắt task |
| **[M7]** | [cloud/slo-dashboard-cost.md](../cloud/slo-dashboard-cost.md) (PR #164, #187) | Dashboard CloudWatch, X-Ray tách GET/POST, Cost Explorer tới 07/12 |
| **[L06]** | [tests/load/README.md](../../tests/load/README.md) mục 3 | k6 local 06/12, commit `65a448f` |
| **[AV]** | [audit-volume-report.md](audit-volume-report.md) | Seed 3,75 triệu bản ghi audit, đo tra cứu ở local 02/12 |

> PR #164 từng ghi một số con số "thực tế" khi chưa đo; các số đó đã được PR #187 thay bằng số đo 07/12. Báo cáo này chỉ dùng số
> của PR #187 và #181.

## 2. Bảng đối chiếu từng NFR

Ký hiệu trạng thái: ✅ đạt ngưỡng (có số đo), 🟡 đạt một phần hoặc mới đo ở local, ❌ đo rồi và không đạt, ⬜ chưa đo (kèm lý do),
📄 kiểm bằng review hoặc test tự động (không phải phép đo).

### 2.1 Hiệu năng (NFR-1)

| Mã | Ngưỡng | Kết quả | Môi trường, thời điểm | Bằng chứng | TT |
|---|---|---|---|---|---|
| NFR-1.1 | Đọc p95 < 300 ms, p99 < 1 s | Phía server: X-Ray GET p95 **48 ms**, p99 216 ms; ALB cả lượt p95 75,9 ms. Phía client từ VN (gồm ~360 ms RTT đi Singapore) p95 435 ms. Local 10/12: p95 21,4 ms | Staging 07/12 lượt A2; local 10/12 | [M5], [M7], mục 3.6 | ✅ |
| NFR-1.2 | Ghi p95 < 500 ms, p99 < 1,5 s | X-Ray POST p95 **164 ms**, p99 477 ms. Client từ VN p95 554 ms. Local 10/12: p95 94,2 ms | Staging 07/12 lượt A2; local 10/12 | [M5], [M7], mục 3.6 | ✅ |
| NFR-1.3 | Tìm đồng nghiệp p95 < 1 s; trợ lý p95 ≤ 6 s | Tìm đồng nghiệp: client từ VN p95 **446 ms** (staging), local 10/12 p95 25,6 ms. Trợ lý: **chưa đo** | Staging 07/12 | [M5] | 🟡 |
| NFR-1.4 | Email tới hộp thư p95 < 1 phút | **p95 0,97 s** (40 email, tuần tự: 20 email "có đơn cần duyệt" và 20 email "đơn đã cập nhật"); tắt service gửi mail rồi bật lại: 2 email gửi bù sau 3,3 s | Local 10/12 (Mailpit) | mục 3.1 | 🟡 |
| NFR-1.5 | LCP < 3 s trên 4G | **LCP 2,13 s**, điểm hiệu năng 95/100 (mobile, giả lập 4G chậm, CPU chậm 4 lần). Đo trang đầu tiên người dùng thấy (màn hình đăng nhập) | Staging CloudFront 10/12 | mục 3.4 | ✅ |
| NFR-1.6 | Tối đa 100 dòng mỗi trang | e2e | CI | `backend/test/app.e2e-spec.ts` | 📄 |

### 2.2 Mở rộng và dung lượng (NFR-2)

| Mã | Ngưỡng | Kết quả | Môi trường, thời điểm | Bằng chứng | TT |
|---|---|---|---|---|---|
| NFR-2.1 | 50 req/s × 15 phút, lỗi < 0,1% | Staging chưa có lượt sạch: 3,43% lỗi, trong đó 1.734 lỗi `400` do dữ liệu thử hết số dư phép; bỏ các lỗi đó còn **0,02%**, `5xx` 0,004%. Local 06/12: 0,02%. Local 10/12: 4,55% lỗi, **0 lỗi 5xx**, toàn bộ là `400`/`409` do script sinh ngày không hợp lệ (mục 3.6) | Staging 07/12; local 06/12, 10/12 | [M5], [L06], mục 3.6 | 🟡 |
| NFR-2.2 | 5× (250 req/s) chỉ bằng thêm tài nguyên | Chưa chứng minh: 2 task 0,5 vCPU bão hòa ở ~82 req/s, autoscaling chưa kịp bật trong bậc 2 phút; ở 250 req/s lỗi 12,42% | Staging 07/12 lượt C | [M5] | ❌ |
| NFR-2.3 | API không giữ phiên trong bộ nhớ | Mọi request mang JWT; tắt 1/2 task, người dùng không phải đăng nhập lại | Review code; staging 07/12 lượt B | [M5] | 📄 |
| NFR-2.4 | Tra cứu audit p95 < 1 s với 3 năm dữ liệu | p95 chậm nhất **404 ms** với 3,75 triệu bản ghi | Local 02/12 | [AV] | 🟡 |

### 2.3 Sẵn sàng và chịu lỗi (NFR-3)

| Mã | Ngưỡng | Kết quả | Môi trường, thời điểm | Bằng chứng | TT |
|---|---|---|---|---|---|
| NFR-3.1 | ≥ 99,5% mỗi tháng | Trong cửa sổ tải A2 (16 phút 30 giây): ALB **100%**, qua CloudFront 99,996%. **Chưa có số theo tháng**: staging chỉ bật lúc demo và đo, nên không có tháng chạy liên tục để tính | Staging 07/12 | [M7] | 🟡 |
| NFR-3.2 | Mất 1 instance: lỗi < 1%, thay instance < 5 phút | Thay task sau **49 s** (đạt); lỗi **7,46%** (không đạt) vì 1 task 0,5 vCPU còn lại gánh 50 req/s | Staging 07/12 | [M4] ca 4, [M5] lượt B | ❌ |
| NFR-3.3 | Deploy không dừng dịch vụ; rollback < 15 phút | Rollback **3,80 phút** (đạt). Chưa đo lỗi 5xx khi deploy giữa lúc có tải | Staging 07/12 | [M4] ca 5 | 🟡 |
| NFR-3.4 | Queue, email, LLM lỗi không làm hỏng nghiệp vụ chính | Tắt service gửi mail: tạo đơn `201` (62 ms), duyệt `200`; bật lại, 2 email gửi bù sau 3,3 s, không trùng. Tắt RabbitMQ: tạo `201`, duyệt `200`, 2 event nằm trong outbox; bật lại, 2 email tới sau 24,4 s, outbox về 0, không trùng. LLM sai key: trợ lý trả danh sách tài liệu sau 2,68 s | Local 10/12; staging 07/12 | mục 3.2, [M4] ca 2, 3 | ✅ |
| NFR-3.5 | Timeout ≤ 10 s, thử lại 3 lần, rồi DLQ | Unit test `retry.spec.ts`, `sender.spec.ts`; `statement_timeout` 5 s | CI | SRS NFR-3.5 | 📄 |
| NFR-3.6 | `/health` 200 không cần đăng nhập | Local `{"status":"ok"}`; staging trả SHA khi chạy | Local 10/12; staging 07/12 | [M4] ca 5 | ✅ |

### 2.4 Sao lưu và phục hồi (NFR-4)

| Mã | Ngưỡng | Kết quả | Môi trường, thời điểm | Bằng chứng | TT |
|---|---|---|---|---|---|
| NFR-4.1 | RPO ≤ 1 giờ | **≈ 6 phút** (mốc khôi phục muộn nhất so với lúc bắt đầu PITR) | Staging 07/12 | [M4] ca 6 | ✅ |
| NFR-4.2 | RTO ≤ 4 giờ | **28 phút 08 giây** từ lúc bắt đầu PITR tới khi DB mới `available` | Staging 07/12 | [M4] ca 6 | ✅ |
| NFR-4.3 | Không mất đơn đã nhận `201` | Đơn và event outbox cùng giao dịch (e2e). Tắt RabbitMQ khi tạo đơn: đơn vẫn lưu, event chờ ở outbox rồi gửi đủ. Sau lượt tải 15 phút: 2.431 lần `201` = 2.431 đơn trong database | Local 10/12 | mục 3.2, 3.6 | ✅ |
| NFR-4.4 | Backup giữ 7 ngày, mã hóa | Terraform đặt `backup_retention_period = 7`, mã hóa KMS; PITR ở [M4] chứng minh backup có thật. Chưa kiểm phần "người xóa DB không tự xóa được backup" | Review | `infra/staging/` | 📄 |
| NFR-4.5 | Queue giữ 4 ngày, DLQ 14 ngày | Khai báo trong Terraform | Review | `infra/staging/` | 📄 |

### 2.5 Bảo mật (NFR-5)

| Mã | Ngưỡng | Kết quả | Môi trường, thời điểm | Bằng chứng | TT |
|---|---|---|---|---|---|
| NFR-5.1 | Chỉ đăng nhập qua IdP (OIDC + PKCE S256) | Trang web chuyển sang Keycloak với `code_challenge_method=S256`. Lưu ý: client `hr-api-test` (password grant) vẫn bật ở local để chạy k6; staging dùng Cognito, đã tắt `ALLOW_USER_PASSWORD_AUTH` | Local 10/12 | mục 3.3 | 📄 |
| NFR-5.2 | ≥ 8 ký tự, có hoa, thường, số, không trùng email | Keycloak từ chối cả 4 mật khẩu yếu thử (`password`, `Password`, `Passw0r`, `admin@hr.local`), HTTP 400 kèm lý do | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.3 | Sai 5 lần thì khóa 15 phút; không lộ sai email hay mật khẩu | Sai 4 lần rồi nhập đúng: vào được. Sai 5 lần: nhập đúng vẫn bị từ chối, khóa **900 s**. Sai email và sai mật khẩu cùng trả `Invalid user credentials` | Local 10/12 (Keycloak) | mục 3.3 | ✅ |
| NFR-5.4 | MFA bắt buộc cho HR, ADMIN | Đăng nhập `hr` trên trình duyệt: Keycloak bắt cài ứng dụng TOTP trước khi vào. Staging Cognito bắt MFA mọi tài khoản (theo [ADR-17](../architecture/adr/ADR-17-authentication.md), không đo lại hôm nay) | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.5 | Access token ≤ 15 phút; phiên rảnh 30 phút; tối đa 10 giờ | Token đo được: `exp - iat` = **900 s**; `refresh_expires_in` = 1.800 s (phiên rảnh 30 phút); realm đặt `ssoSessionMaxLifespan` 36.000 s (10 giờ, chỉ review) | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.6 | Đăng xuất kết thúc phiên IdP | e2e, kiểm thử thủ công | Đã có | SRS | 📄 |
| NFR-5.7 | Token chỉ trong `sessionStorage` | Review code | Đã có | SRS | 📄 |
| NFR-5.8 | Kiểm chữ ký, issuer, hạn, client | Token bị sửa chữ ký: **401** | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.9 | Không tự đăng ký | Realm `registrationAllowed=false`; API chỉ liên kết khi `email_verified` | Review, unit test | SRS | 📄 |
| NFR-5.10 | Ghi nhận đăng nhập | Cấp, thu hồi vai trò có audit; đăng nhập chưa ghi | Review | SRS | ⬜ (chưa làm) |
| NFR-5.11 | Mặc định từ chối | Gọi API không token: **401** `{code, message, traceId}` | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.12, 5.13 | RBAC và phân quyền theo dữ liệu | e2e và ca kiểm thử bảo mật | CI | [security-test-cases](../business/security-test-cases.md) | 📄 |
| NFR-5.14 | Quyền tối thiểu | Review Terraform và quyền database | Review | SRS | 📄 |
| NFR-5.15 | TLS 1.2 trở lên, HSTS | **Không đạt ở CloudFront:** cạnh CloudFront vẫn bắt tay được TLS 1.0 và TLS 1.1; trang web không có HSTS. Trình duyệt hiện đại vẫn dùng TLS 1.3. Local dùng HTTP (đúng thiết kế) | Staging CloudFront 10/12 | mục 3.5 | ❌ |
| NFR-5.16 | Mã hóa khi lưu bằng KMS | S3 trả `x-amz-server-side-encryption: AES256` (SSE-S3, không phải KMS); RDS, SQS theo Terraform | Staging CloudFront 10/12; review | mục 3.5 | 🟡 |
| NFR-5.17 | CCCD, số tài khoản, lương mã hóa AES-256-GCM | Đọc thẳng bảng `employee.employee_sensitive`: 3 cột `*_enc` là chuỗi base64 mã hóa, 2.000/2.000 dòng | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.18 | Không lộ dữ liệu nhạy cảm qua log, email | Email chỉ có câu chung, không tên, loại phép, ngày (đọc 40 email ở mục 3.1) | Local 10/12 | `services/notification/src/templates.ts` | 📄 |
| NFR-5.19 | Presigned URL tải lên ≤ 10 phút | Unit test, ADR-13 | Review | SRS | 📄 |
| NFR-5.20 | Từ chối trường không khai báo | Gửi `isAdmin: true`: **400** `property isAdmin should not exist` | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.21 | 100 request/phút mỗi người, vượt thì 429 | 110 lần `GET /me` trong 1 phút: **100 lần 200, 10 lần 429**, có `Retry-After` | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.22 | CSP, HSTS, nosniff, chặn iframe; CORS chỉ cho domain web | Local: API và web đủ header; gọi với `Origin` lạ không có `Access-Control-Allow-Origin`. **Staging web trên CloudFront không có header bảo mật nào** (thiếu response headers policy) | Local 10/12; staging CloudFront 10/12 | mục 3.3, 3.5 | 🟡 |
| NFR-5.23 | Kiểm loại file theo nội dung | e2e | CI | SRS | 📄 |
| NFR-5.24 | Lỗi chỉ trả `{code, message, traceId}` | Mọi lỗi thử hôm nay (401, 400, 429) đúng dạng này | Local 10/12 | mục 3.3 | ✅ |
| NFR-5.25 | Không có secret trong code | Local vẫn dùng khóa dev (`ALLOW_DEV_SECRETS`); staging lấy từ Secrets Manager | Review | SRS | 📄 |
| NFR-5.26 | Trivy chặn lỗ hổng CRITICAL | CI chạy `aquasecurity/trivy-action`, `severity: CRITICAL`, `exit-code: 1`; các lần CI trên `dev` ngày 10/12 đều `success` | CI | `.github/workflows/ci.yml`, mục 3.7 | ✅ |
| NFR-5.27 | CI vào AWS bằng OIDC | Review workflow | Review | SRS | 📄 |

### 2.6 Truy vết, chi phí, vận hành (NFR-6, NFR-7, NFR-8)

| Mã | Ngưỡng | Kết quả | Môi trường, thời điểm | Bằng chứng | TT |
|---|---|---|---|---|---|
| NFR-6.1, 6.2, 6.4 | Audit đủ, append-only, `X-Trace-Id` | e2e; mọi phản hồi lỗi hôm nay đều có `traceId` | CI; local 10/12 | SRS | 📄 |
| NFR-6.3 | Lưu audit 5 năm | Chưa có quy trình archive | — | SRS | ⬜ (chưa làm) |
| NFR-7.1 | Staging ≤ 50 USD/tháng | Tháng 11: **3,85 USD**. Tháng 12 tới 07/12: **22,58 / 50 USD** (AWS Budgets). Ngày tắt: 0,94 USD/ngày. Số mới hơn: thread "Deploy AWS" báo khoảng 31 USD ngày 10/12, chưa có ảnh chụp trong repo | Cost Explorer 07/12 | [M7], `docs/cloud/cost-explorer-daily.csv` | ✅ |
| NFR-7.2 | Cảnh báo 80%, 100% | Budgets 3 ngưỡng 25, 40, 50 USD | Review | `infra/staging/budgets.tf` | 📄 |
| NFR-7.3 | Tắt staging ngoài giờ | Đang tắt lúc đo (API qua CloudFront trả 503) | Staging 10/12 | mục 3.5 | ✅ |
| NFR-8.1 | Log JSON có traceId | Log API local đúng dạng JSON một dòng, có `traceId`, `durationMs` | Local 10/12 | `docker logs hr-platform-api-1` | ✅ |
| NFR-8.2 | Dashboard metric chính | Dashboard CloudWatch có request, p95, 5xx, queue, DLQ, outbox, CPU, kết nối DB; 5 ảnh chụp | Staging 07/12 | [M7] | ✅ |
| NFR-8.3 | Cảnh báo kích hoạt được | Alarm khai báo trong Terraform; **chưa kích hoạt thử** từng cảnh báo | — | [M7] | ⬜ |
| NFR-8.4 | Runbook cho từng tình huống mục 6.14 | Chưa có file runbook riêng; biên bản [M4] mô tả cách xử lý 6 tình huống | — | [M4] | ⬜ |
| NFR-8.5 | Biết phiên bản đang chạy | Staging `/health` trả commit SHA; local trả `dev` | Staging 07/12 | [M4] ca 5 | ✅ |

### 2.7 Bảo trì, khả dụng, tuân thủ (NFR-9, NFR-10, NFR-11)

| Mã | Ngưỡng | Kết quả | Môi trường, thời điểm | Bằng chứng | TT |
|---|---|---|---|---|---|
| NFR-9.1, 9.2, 9.4 | CI bắt buộc, review, migration | Ruleset `dev`, `main`; CODEOWNERS | Review | SRS | 📄 |
| NFR-9.3 | Phủ ≥ 70% dòng ở `modules/leave`, `modules/employee` | Chỉ tính unit test: **34,67%** (leave 42,90%, employee 28,73%); 208/208 test đạt. Chưa tính e2e vì e2e chưa xuất coverage | Local 10/12, Jest | mục 3.7 | ❌ |
| NFR-9.5 | OpenAPI khớp code, CI báo khi lệch | CI có bước `npm run openapi` + `git diff --exit-code` | CI | `.github/workflows/ci.yml` | ✅ |
| NFR-10.1, 10.5 | Tiếng Việt, báo lỗi đúng ô | Kiểm thử thủ công | Đã có | SRS | 📄 |
| NFR-10.2, 10.3, 10.4 | Trình duyệt, màn hình, dễ dùng | Chưa kiểm có biên bản | — | — | ⬜ |
| NFR-11.1 → 11.4 | Dữ liệu cá nhân, dữ liệu giả, vùng AWS | Review tài liệu, seed, Terraform | Review | SRS | 📄 |

## 3. Chi tiết các phép đo ngày 10/12/2026

### 3.1 Email sau khi đơn đổi trạng thái (NFR-1.4)

Cách đo ([`tests/nfr/email-latency.mjs`](../../tests/nfr/email-latency.mjs)): xóa hộp thư Mailpit, nhân viên tạo 1 đơn (email tới
quản lý), chờ tới khi email vào hộp thư, rồi quản lý duyệt (email tới nhân viên), lặp 20 vòng. Thời gian tính từ lúc API trả
kết quả tới lúc Mailpit thấy email mới (hỏi Mailpit mỗi 50 ms).

| Bước | Số email | p50 | p95 | Lớn nhất |
|---|---:|---:|---:|---:|
| Tạo đơn → email "có yêu cầu nghỉ phép cần xử lý" tới quản lý | 20 | 951 ms | 988 ms | 1.068 ms |
| Duyệt đơn → email "đơn nghỉ của bạn đã được cập nhật" tới nhân viên | 20 | 945 ms | 959 ms | 963 ms |
| **Tổng** | **40** | **947 ms** | **968 ms** | **1.068 ms** |

Gần 1 giây là chu kỳ quét outbox của API. Kết quả này đạt ngưỡng ở local nhưng chưa thay cho số staging: trên staging, SES còn ở
sandbox nên email tới địa chỉ `@hr.local` bị từ chối ([M5] mục 1.2), chưa đo được.

Quan sát thêm khi thử dồn 50 lệnh tạo đơn **cùng một nhân viên** gửi song song: chỉ 6 đơn tạo được, 37 request trả `503` sau
khoảng 5 s và 7 request trả `400` sau khoảng 25 s. Các request tranh nhau khóa số dư của cùng một người nên phải xếp hàng; `503`
là đúng thiết kế (timeout database 5 s, NFR-3.5), nhưng thời gian chờ 25 s của các request `400` dài hơn mức "chờ tối đa 5 s"
ở mục 6.14. Tình huống này không có trong vận hành thật (một người không gửi 50 đơn một lúc) nên không tính vào NFR-1.4; ghi lại để
nhóm xem thêm.

Bằng chứng: [`email-latency.json`](evidence/nfr-2026-12-10/email-latency.json).

### 3.2 Tắt service gửi mail hoặc message broker rồi tạo đơn (NFR-3.4, NFR-4.3)

Cách đo ([`tests/nfr/queue-outage.sh`](../../tests/nfr/queue-outage.sh)): `docker compose stop <service>`, nhân viên tạo đơn,
quản lý duyệt, chờ 10 s, đếm email và số event outbox chưa gửi, rồi `docker compose start <service>` và đo tới khi email tới.

| Thành phần tắt | Tạo đơn | Duyệt | Sau 10 s | Sau khi bật lại | Gửi trùng |
|---|---|---|---|---|---|
| `notification` (service gửi mail) | `201`, 62 ms | `200`, 49 ms | 0 email, outbox 0 (event đã vào queue) | 2 email sau **3,3 s** | Không (vẫn 2 email sau 5 s nữa) |
| `rabbitmq` (message broker) | `201`, 86 ms | `200`, 39 ms | 0 email, **2 event chờ trong outbox** | 2 email sau **24,4 s**, outbox về 0 | Không |

Kết luận: tạo và duyệt đơn không phụ thuộc queue hay email; event không mất mà được gửi bù. Lần này bù cho phần [M4] ca 1 trên
staging, nơi chỉ đẩy tay message vào SQS mà chưa chạy luồng API lúc service tắt.

Bằng chứng: [`queue-outage.log`](evidence/nfr-2026-12-10/queue-outage.log).

### 3.3 Kiểm tra bảo mật trên local (NFR-5)

Script: [`tests/nfr/security-checks.sh`](../../tests/nfr/security-checks.sh) và [`tests/nfr/lockout-check.sh`](../../tests/nfr/lockout-check.sh),
chạy với giới hạn tần suất mặc định (không bật `RATE_LIMIT_OVERRIDES`). Kết quả chính:

- **NFR-5.3:** mỗi lần sai cách nhau 2 s. Sai 4 lần rồi nhập đúng thì vào được, bộ đếm về 0. Sai 5 lần thì nhập đúng vẫn bị
  từ chối, Keycloak ghi `disabled: true`, khóa 900 s. Đã mở khóa tài khoản sau khi đo. Nếu gõ sai liên tục dưới 1 giây,
  Keycloak khóa sớm hơn 60 s theo cơ chế "đăng nhập quá nhanh"; đây là lớp chống dò thêm, không thay ngưỡng 5 lần.
- **NFR-5.4:** đăng nhập `hr` qua trang web, sau khi nhập đúng mật khẩu Keycloak chuyển sang trang "Mobile Authenticator Setup"
  (`required-action=CONFIGURE_TOTP`), không vào được ứng dụng nếu chưa cài TOTP. Vai trò `hr` và `admin` gộp vai trò `mfa-required`.
  Lưu ý: client `hr-api-test` (password grant, chỉ để chạy k6 ở local) không đi qua luồng này nên không hỏi OTP; client này không
  có trên staging.
- **NFR-5.21:** 110 lần `GET /me` liên tiếp bằng tài khoản `manager`: 100 lần `200`, 10 lần `429`. Phản hồi `429` có
  `Retry-After: 5` và thông báo tiếng Việt "tối đa 100 request mỗi phút".
- **NFR-5.22:** API trả `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Strict-Transport-Security`,
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`. Web (nginx) trả CSP, `nosniff`,
  `X-Frame-Options: DENY`. Gọi API với `Origin: http://evil.example`: không có `Access-Control-Allow-Origin`.
- **NFR-5.17:** `employee.employee_sensitive` có `national_id_enc`, `bank_account_enc`, `salary_enc`; đọc thẳng bằng `psql` chỉ
  thấy chuỗi base64, 2.000/2.000 dòng có giá trị mã hóa.

Bằng chứng: [`security-checks.log`](evidence/nfr-2026-12-10/security-checks.log).

### 3.4 Thời gian hiển thị trang đầu (NFR-1.5)

Lighthouse 12.8.2, chế độ mobile, giả lập mạng 4G chậm (RTT 150 ms, 1,6 Mbps) và CPU chậm 4 lần, chạy từ máy ở Việt Nam tới
CloudFront staging lúc 20:56 GMT+7.

| URL | Điểm | LCP | FCP | TBT | CLS | Phần tử LCP |
|---|---:|---:|---:|---:|---:|---|
| `https://d2lu1u91xvflv5.cloudfront.net/` | 95 | **2,13 s** | 2,13 s | 0 ms | 0 | Dòng chữ "Đăng nhập bằng tài khoản công ty" |

Giới hạn: đo được trang đầu (màn hình đăng nhập) vì staging API đang tắt; các trang sau đăng nhập chưa đo LCP.

Bằng chứng: [`lighthouse-staging.json`](evidence/nfr-2026-12-10/lighthouse-staging.json).

### 3.5 TLS và header ở CloudFront staging (NFR-5.15, NFR-5.22)

OpenSSL 3.2.3 bắt tay với `d2lu1u91xvflv5.cloudfront.net:443` theo từng phiên bản:

| Phiên bản | Kết quả |
|---|---|
| TLS 1.0 | **Bắt tay được** (`ECDHE-RSA-AES128-SHA`) |
| TLS 1.1 | **Bắt tay được** |
| TLS 1.2 | Được (`ECDHE-RSA-AES128-GCM-SHA256`) |
| TLS 1.3 | Được (`TLS_AES_128_GCM_SHA256`) |

Nguyên nhân: distribution dùng chứng chỉ mặc định `*.cloudfront.net` (`cloudfront_default_certificate = true` trong
`infra/staging/s3_cloudfront.tf`). Với chứng chỉ mặc định, CloudFront không cho đặt `minimum_protocol_version`, nên luôn nhận
từ TLS 1.0. Muốn đạt NFR-5.15 cần domain riêng với chứng chỉ ACM và đặt `minimum_protocol_version = "TLSv1.2_2021"`. Chặng
CloudFront → ALB đã chỉ dùng TLS 1.2 (`origin_ssl_protocols = ["TLSv1.2"]`).

Header của trang web trên CloudFront chỉ có header của S3 (`Server: AmazonS3`, `x-amz-server-side-encryption: AES256`), **không có**
HSTS, CSP, `X-Content-Type-Options`, `X-Frame-Options`. Header ở local có đủ vì nginx của image web tự thêm, nhưng staging phục vụ
web từ S3 nên không qua nginx. Cách sửa: gắn `aws_cloudfront_response_headers_policy` (security headers) vào cache behavior mặc định.

Bằng chứng: [`cloudfront-tls-headers.txt`](evidence/nfr-2026-12-10/cloudfront-tls-headers.txt).

### 3.6 Tải 50 req/s × 15 phút trên code hôm nay và đối chiếu số đơn (NFR-1.1 → 1.3, 2.1, 2.4, NFR-4.3)

Chạy `LOAD_PROFILE=nfr` của [`tests/load/hrhelper-load.js`](../../tests/load/hrhelper-load.js) (1 phút tăng lên 50 req/s, giữ
50 req/s trong 15 phút, 30 giây hạ tải) bằng image `grafana/k6` trong cùng mạng Docker với API, từ 21:11:32 tới 21:28:01 GMT+7.
API bật `RATE_LIMIT_OVERRIDES` như hướng dẫn trong [tests/load/README.md](../../tests/load/README.md) để không bị `429`.
Trước khi chạy đã hủy hết đơn thử của các bước trước để số dư phép của 3 tài khoản thử về 0 đơn chờ.

| Chỉ số | Ngưỡng | Kết quả | Đánh giá |
|---|---|---|---|
| Tổng request | — | 50.284 (50,8 req/s) | — |
| NFR-1.1 đọc | p95 < 300 ms, p99 < 1 s | p95 **21,4 ms**, p99 32,4 ms | Đạt |
| NFR-1.2 ghi (tạo, hủy đơn) | p95 < 500 ms, p99 < 1,5 s | p95 **94,2 ms**, p99 137,3 ms | Đạt |
| NFR-1.3 tìm đồng nghiệp | p95 < 1 s | p95 **25,6 ms** | Đạt |
| NFR-2.4 tra cứu audit | p95 < 1 s | p95 **17,9 ms** (dữ liệu local hiện có, không phải bộ 3 năm) | Đạt |
| NFR-2.1 tỉ lệ lỗi | < 0,1% | **4,55%** (2.290 request), **0 lỗi 5xx** | Không đạt theo số thô |

Phân rã 2.290 request lỗi theo log API: 1.594 lần tạo đơn trả `400`, 636 lần tạo đơn trả `409` "trùng lịch với đơn khác (BR-02)",
60 lần hủy đơn trả `409`. Không có lỗi hệ thống: mọi lỗi là quy tắc nghiệp vụ từ chối dữ liệu mà k6 sinh ra:

- Có `400` do k6 chọn ngày sau 31/12/2027: thử lại bằng tay ngày `2028-01-04` thì API trả `400` "Ngày bắt đầu không được sau
  2027-12-31". Dải ngày của script là "hôm nay + 30 ngày" tới "+ 395 ngày", chạy ngày 10/12/2026 nên chạm sang năm 2028.
  Log API không ghi nội dung lỗi `4xx` nên chưa tách được hết 1.594 lỗi `400` theo nguyên nhân.
- `409` khi tạo là nhiều VU của cùng một tài khoản chọn trùng ngày cùng lúc, hệ thống chặn trùng lịch đúng BR-02.
- 60 đơn tạo được nhưng hủy trả `409` đều có ngày bắt đầu trong năm 2026 (đã qua), tức script đã sinh ngày trong quá khứ.

So với lượt local 06/12 ([L06], 0,02% lỗi), lần này nhiều lỗi `4xx` hơn vì ngày chạy gần cuối năm làm dải ngày của script lệch.
Kết luận cho NFR-2.1: hệ thống chịu 50 req/s trong 15 phút **không có lỗi 5xx và độ trễ thấp**, nhưng **chưa có lượt sạch** theo
định nghĩa "tỉ lệ lỗi < 0,1%" vì script sinh dữ liệu bị từ chối. Cần sửa `buildValidWorkdays` để chỉ chọn ngày tương lai trong
năm được phép trước khi đo lại.

**Đối chiếu toàn vẹn đơn (NFR-4.3, SLI 5):** k6 ghi nhận **2.431** lần tạo đơn `201`; log API có đúng 2.431 response `201`;
database có **2.431** đơn với `reason = 'k6 load test'` (2.371 đã hủy, 60 còn `SUBMITTED` do hủy trả `409` như trên). Không có đơn
nào đã nhận `201` mà bị mất. Đây là phần [M5] còn thiếu vì dữ liệu staging đã bị dọn trước khi đối chiếu.

Bằng chứng: [`k6-nfr-local.txt`](evidence/nfr-2026-12-10/k6-nfr-local.txt), [`k6-nfr-local-summary.json`](evidence/nfr-2026-12-10/k6-nfr-local-summary.json).

### 3.7 Độ phủ test và quét lỗ hổng (NFR-9.3, NFR-5.26)

- **Độ phủ:** `npx jest --coverage` trong `backend/` (chỉ unit test), tính trên `modules/leave` và `modules/employee`, bỏ file
  `*.spec.ts`, `*.module.ts`, `dto/`. Kết quả 34,67% dòng (878/2.532): `modules/leave` 42,90%, `modules/employee` 28,73%. Ngưỡng
  70% **chưa đạt** nếu chỉ tính unit test; e2e (`npm run test:e2e`) phủ thêm controller và service nhưng CI chưa xuất coverage
  của e2e. Bằng chứng: [`coverage-unit.txt`](evidence/nfr-2026-12-10/coverage-unit.txt).
- **Quét lỗ hổng:** CI chặn build khi có lỗ hổng CRITICAL (`.github/workflows/ci.yml`, `aquasecurity/trivy-action`, `exit-code: 1`). Quét lại 3 image build ở local hôm nay bằng Trivy 0.76.2 (`--severity CRITICAL`, cùng `.trivyignore` với CI): `hr-platform-api`, `hr-platform-notification`, `hr-platform-web` đều **0 lỗ hổng CRITICAL**. Bằng chứng: [`trivy-local.txt`](evidence/nfr-2026-12-10/trivy-local.txt).

## 4. NFR chưa đo được và lý do

| Mã | Lý do | Cần gì để đo |
|---|---|---|
| NFR-1.3 (trợ lý) | Cần API key của nhà cung cấp LLM (Claude, Gemini, DeepSeek) và bộ 500 tài liệu đã index; local chưa có tài liệu nào trong schema `assistant` | Nạp tài liệu mẫu, nhập key trên trang "Cấu hình trợ lý", chạy bộ câu hỏi trong `docs/features/UC6-policy-assistant/eval-set/` |
| NFR-1.4 trên staging | SES còn ở sandbox, từ chối địa chỉ `@hr.local` | Xác minh địa chỉ nhận trong SES hoặc xin ra khỏi sandbox |
| NFR-2.1 lượt sạch trên staging | Cần bật staging khoảng 1 giờ và làm sạch số dư phép của tài khoản thử trước khi chạy | Bật staging, dọn đơn thử, chạy lại `LOAD_PROFILE=nfr` |
| NFR-3.1 theo tháng | Staging không chạy liên tục cả tháng (tắt để giữ chi phí, NFR-7.3) | Chạy liên tục 30 ngày, tính từ metric ALB |
| NFR-3.2 đạt ngưỡng | Cần đổi cấu hình (`api_min_tasks ≥ 3` hoặc 1 vCPU mỗi task) rồi đo lại | Sửa Terraform, bật staging, chạy lượt B |
| NFR-8.3 | Chưa kích hoạt thử từng alarm | Bật staging, tạo lỗi 5xx, dồn DLQ, để outbox tồn |
| NFR-10.2 → 10.4 | Cần kiểm thử thủ công trên nhiều trình duyệt, thiết bị và người dùng ngoài nhóm | Biên bản kiểm thử thủ công |

Không bật staging cho đợt đo này vì các NFR còn thiếu số đều cần sửa cấu hình trước (NFR-3.2, NFR-5.15, NFR-5.22) hoặc cần chạy dài
(NFR-3.1); bật staging chỉ để đo lại số đã có sẽ tốn thêm chi phí khi tháng 12 đã dùng khoảng 31 USD trên trần 50 USD.

## 5. Việc nên làm sau báo cáo

1. Thêm `aws_cloudfront_response_headers_policy` cho distribution staging (NFR-5.22), và ghi rõ trong SRS rằng NFR-5.15 chỉ đạt ở
   cạnh CloudFront khi có domain riêng với chứng chỉ ACM.
2. Đổi trạng thái NFR-9.3 thành "Không đạt" cho tới khi CI xuất coverage gộp unit và e2e.
3. Tăng `api_min_tasks` lên 3 hoặc nâng task lên 1 vCPU rồi đo lại NFR-3.2 trên staging.
4. Sửa `buildValidWorkdays` trong `tests/load/hrhelper-load.js` để chỉ chọn ngày tương lai, không quá 31/12 của năm được phép, rồi chạy
   lại NFR-2.1 (mục 3.6).
5. Xem lại vì sao request tranh khóa số dư chờ tới 25 s thay vì tối đa 5 s (mục 3.1).

## 6. Chạy lại

```powershell
docker compose up -d --build
node tests/nfr/email-latency.mjs 20 0
bash tests/nfr/queue-outage.sh notification
bash tests/nfr/queue-outage.sh rabbitmq
bash tests/nfr/security-checks.sh
npx -y lighthouse@12 https://d2lu1u91xvflv5.cloudfront.net/ --only-categories=performance --form-factor=mobile --output=json --output-path=lh.json
docker compose -f docker-compose.yml -f tests/load/docker-compose.loadtest.yml up -d api
docker run --rm --network hr-platform_default -v "${PWD}/tests/load:/scripts:ro" -e BASE_URL=http://api:3000/api/v1 -e OIDC_TOKEN_URL=http://keycloak:8080/realms/hr/protocol/openid-connect/token -e LOAD_PROFILE=nfr grafana/k6 run /scripts/hrhelper-load.js
docker compose up -d api
docker compose stop
```
