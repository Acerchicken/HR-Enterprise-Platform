# Luồng CI/CD và deploy staging

> File này thuộc [SAD phần 1, mục 9](../architecture/SAD-1-system-architecture.md). Chi tiết tài nguyên AWS nằm ở [`infra/README.md`](../../infra/README.md) và
> [mapping.md](mapping.md). File được cập nhật ngày 3/12/2026 theo `.github/workflows/ci.yml`, `.github/workflows/deploy-staging.yml` và `infra/staging/`.

Tài liệu này trả lời câu hỏi: khi đẩy code lên `dev` thì chuyện gì xảy ra, ở đâu, và **Terraform nằm ở bước nào**.

## 1. Tóm tắt

| Việc | Ai/cái gì chạy | Khi nào | Ở đâu |
|---|---|---|---|
| Kiểm tra code (CI) | GitHub Actions `ci.yml` | Mở hoặc cập nhật PR vào `dev`, `main`; mỗi lần push vào `dev`, `main` | Runner của GitHub |
| Deploy ứng dụng lên staging | GitHub Actions `deploy-staging.yml` | Tự động khi merge vào `dev` (bỏ qua commit chỉ đổi `docs/**` hoặc `*.md`); chạy tay được | Runner của GitHub, tác động lên AWS |
| Dựng hoặc đổi hạ tầng | **Người chạy `terraform apply` bằng tay** (Bảo, TV3), sau khi TV1 duyệt `terraform plan` | Khi sửa `infra/**/*.tf` | Máy của người chạy, state trên S3 |
| Phát hành tuần | Người (Dương) mở PR `dev → main`, tạo tag `week-NN` và GitHub Release | Hằng tuần | GitHub |

**Terraform không nằm trong pipeline.** Không workflow nào gọi `terraform`. Hạ tầng và ứng dụng được tách làm hai vòng:

- **Vòng hạ tầng (hiếm, bằng tay):** VPC, ALB, ECS cluster và service, RDS, SQS, S3, CloudFront, Cognito, SES, Secrets Manager, KMS,
  CloudWatch, Budgets và cả role OIDC mà pipeline dùng. Vòng này chỉ đổi khi sửa file `.tf`.
- **Vòng ứng dụng (mỗi lần merge, tự động):** build image, migration, cập nhật ECS, đẩy web. Pipeline chỉ dùng lại tài nguyên đã có.

Hệ quả: merge một PR sửa `*.tf` vào `dev` **không** làm thay đổi gì trên AWS cho tới khi có người apply.
Ngược lại, việc đổi code không cần Terraform.

## 2. Toàn cảnh

```mermaid
flowchart LR
  dev[Lập trình viên<br/>nhánh việc] -- mở PR --> pr[PR vào dev]
  pr --> ci[CI<br/>ci.yml]
  ci -- đạt + 1 duyệt của code owner --> merge[Merge vào dev]
  merge --> ci2[CI chạy lại<br/>trên dev]
  merge -- đổi code, không chỉ docs --> dep[Deploy Staging<br/>deploy-staging.yml]
  dep --> aws[(AWS staging<br/>ECR, ECS, RDS, S3, CloudFront)]
  merge -. hằng tuần PR dev → main .-> main[main + tag week-NN]

  tf[Sửa infra/**/*.tf] -- PR như thường --> merge
  tf -. sau merge, plan được TV1 duyệt .-> apply[terraform apply<br/>bằng tay, TV3]
  apply --> aws
```

## 3. CI khi mở PR hoặc push vào `dev`, `main`

Tệp cấu hình là `.github/workflows/ci.yml`. Các job chạy **song song** trên `ubuntu-latest`:

| Job | Làm gì |
|---|---|
| Backend (Lint & Unit Test) | `npm ci`, kiểm kiểu và lint, unit test |
| Backend (E2E & OpenAPI) | Dựng Postgres thật, chạy migration và seed, chạy e2e test; chạy `npm run openapi` rồi `git diff --exit-code docs/openapi.yaml`, lệch là đỏ |
| Assistant Service | Chạy migration backend, kiểm kiểu, test (unit và Postgres) |
| Notification Service | Kiểm hai service không import code trong `backend/` ([ADR-15](../architecture/adr/ADR-15-service-extraction.md)), kiểm kiểu, test |
| Frontend | `npm ci`, build |
| Docker backend, assistant, notification, frontend | Build image bằng Buildx, quét **Trivy**, chặn nếu có lỗ hổng mức CRITICAL (danh sách bỏ qua ở `.trivyignore`) |

Quy tắc nhánh (GitHub ruleset "Protect dev and main"): thay đổi chỉ vào `dev`, `main` qua PR, cần 1 duyệt của code owner
(`CODEOWNERS`), không force push, không xóa nhánh; chỉ admin (Dương) được bỏ qua. Nếu CI đỏ thì không merge.

## 4. Deploy staging khi merge vào `dev`

Tệp cấu hình là `.github/workflows/deploy-staging.yml`, gồm một job `deploy` chạy tuần tự. Nếu hai lần merge sát nhau thì lần sau chờ lần trước
(`concurrency: deploy-staging`), nên migration và cập nhật ECS không chạy chồng nhau.

```mermaid
flowchart TD
  a[1. Đăng nhập AWS bằng OIDC<br/>role IAM tạm thời, không có khóa lâu dài] --> b[2. Đăng nhập ECR]
  b --> c{Chạy tay với image_tag?}
  c -- Không, deploy thường --> d[3. Build và đẩy 3 image lên ECR<br/>hr-api, hr-assistant, hr-notification<br/>tag = SHA commit và latest]
  c -- Có, rollback --> r[3'. Gắn lại tag latest vào image cũ<br/>hr-api và hr-notification, không build]
  d --> e[4. Migration database<br/>task ECS chạy một lần, lỗi thì dừng]
  r --> e
  e --> f[5. Seed dữ liệu<br/>chỉ khi chạy tay và bật run_seed]
  f --> g[6. Cập nhật ECS: worker, notification,<br/>assistant nếu đang bật, API<br/>force-new-deployment]
  g --> h[7. Build web, đẩy lên S3,<br/>xóa cache CloudFront]
  h --> i[8. Kiểm /api/v1/health qua CloudFront]
```

Các chi tiết cần biết:

- **Image và tag.** Task definition ECS (do Terraform tạo) trỏ tới `<repo ECR>:latest`. Pipeline đẩy cả tag SHA và `latest`, rồi
  `update-service --force-new-deployment` để ECS kéo lại `latest`. Tag SHA được dùng để rollback và để biết bản nào đang chạy
  (`/api/v1/health` trả SHA).
- **Migration** chạy bằng task ECS dùng task definition của worker, lệnh `migration:run` của TypeORM, trong mạng riêng có quyền tới
  RDS. Nếu migration lỗi thì job dừng và các service **chưa** được cập nhật. Migration phải tương thích ngược vì API cũ vẫn chạy
  trong lúc đó.
- **Thứ tự ECS:** worker, notification, assistant (chỉ khi `desiredCount > 0`; mặc định tắt để tiết kiệm), cuối cùng API. API
  được chờ tới trạng thái ổn định (`services-stable`), nên deploy API không làm ngừng dịch vụ.
- **Web** được build ngay trong job với biến môi trường của staging, rồi được đẩy lên S3 bằng `s3 sync --delete`, rồi tạo invalidation `/*`
  trên CloudFront.
- Workflow **bỏ qua** khi commit chỉ đổi `docs/**` hoặc `*.md`, để không build lại image vô ích.
- **Cấu hình pipeline** nằm ở GitHub (secrets, vars): `AWS_DEPLOY_ROLE_ARN`, tên cluster, service, distribution… Role này
  do Terraform tạo (`infra/staging/iam_oidc.tf`).

## 5. Rollback

1. Trên GitHub, mở tab Actions, chọn workflow **Deploy Staging**, rồi bấm **Run workflow**.
2. Nhập `image_tag` là SHA commit đang tốt (ví dụ `abc1234`). Để trống `skip_migration` nếu không cần bỏ qua migration.
3. Pipeline không build mà chỉ gắn lại `latest` cho image `hr-api` và `hr-notification` về SHA cũ rồi cập nhật ECS. Service
   assistant không được cập nhật trong chế độ rollback.
4. **Migration không tự lùi.** Nếu bản lỗi có migration mới thì phải chạy tay task ECS `migration:revert` trước khi rollback (xem
   [`infra/README.md` mục 5.2](../../infra/README.md)).

## 6. Terraform ở bước nào

Hạ tầng nằm ở `infra/staging/` (và `infra/bootstrap/` cho state). Trình tự đã dùng và cách làm tiếp:

```mermaid
flowchart LR
  b[Một lần: infra/bootstrap<br/>tạo S3 state + khóa DynamoDB] --> i[terraform init<br/>trong infra/staging]
  i --> p[terraform plan<br/>TV3 gửi TV1 duyệt]
  p -- TV1 duyệt --> ap[terraform apply<br/>TV3]
  ap --> aws[(Tài nguyên AWS)]
  aws -. cung cấp ECR, ECS, role OIDC .-> cd[Pipeline deploy-staging.yml]
```

| Nội dung | Quy tắc |
|---|---|
| Ai chạy | TV3 (Bảo), trên máy có quyền vào tài khoản AWS staging. Chỉ apply sau khi TV1 duyệt kết quả `plan` ([`infra/README.md` mục 3](../../infra/README.md)) |
| State | S3 `hr-platform-tfstate-staging-…` + khóa DynamoDB `hr-platform-tflocks-staging`; không commit `*.tfstate` hay `*.tfvars` |
| Lần đầu | ECR phải có trước, vì task definition cần image `:latest`: apply `-target` cho ECR và địa chỉ gửi SES, đẩy image đầu tay, rồi plan và apply phần còn lại |
| Sau đó | Sửa `.tf`, mở PR như thường, sau khi merge thì plan, TV1 duyệt, TV3 apply. Merge không tự apply |
| Số task ECS | `desired_count` bị Terraform bỏ qua (`ignore_changes`) để lệnh bật, tắt tay (tiết kiệm tiền) không bị apply sau ghi đè |
| Giữa Terraform và pipeline | Terraform tạo ECR, ECS, task definition, service, role OIDC; pipeline chỉ cập nhật image và gọi `update-service` trên các tài nguyên đó |

Cách chia này đơn giản và an toàn cho đồ án (apply có người duyệt); đổi lại, hạ tầng và code có thể lệch nhau nếu quên apply
(ví dụ code cần biến môi trường mới trong task definition mà chưa apply). Khi một PR cần cả hai thì người mở PR ghi rõ trong PR "cần
`terraform apply` trước khi deploy".

## 7. Việc còn thiếu

| Thiếu | Hậu quả | Gợi ý |
|---|---|---|
| Không có bước `terraform plan` trong CI | Lỗi cú pháp, biến thiếu trong `.tf` chỉ lộ khi người chạy plan | Thêm job `terraform fmt -check` và `validate` (không cần quyền AWS) |
| Không có kiểm tra tự động sau deploy ngoài `/health` | Lỗi nghiệp vụ không bị phát hiện | Thêm smoke test đăng nhập, đọc `/me` |
| Deploy chỉ có staging | Không có production (ngoài phạm vi đồ án) | – |
| `infra/README.md` vẫn mô tả App Runner ở bảng tài nguyên và mục cấu trúc thư mục | Dễ hiểu nhầm | Sửa theo [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md) |
