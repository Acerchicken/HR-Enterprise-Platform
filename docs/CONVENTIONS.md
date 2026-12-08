# Quy ước code và quy trình làm việc

Quy ước này áp dụng cho cả nhóm từ tuần 7. Ai muốn đổi quy ước thì mở PR sửa file này.

## 1. Ranh giới module (quan trọng nhất)

Hệ thống là **modular monolith** ([ADR-01](architecture/adr/ADR-01-modular-monolith.md)). Để sau này tách được module thành service riêng:

1. Mỗi module nằm trong `backend/src/modules/<tên>/` và sở hữu một schema DB (`org`, `employee`, `iam`, `leave`, `audit`).
2. **Không** inject repository của module khác. Muốn lấy dữ liệu của module khác thì gọi service mà module đó `exports`.
   Ví dụ: Employee lấy tên phòng ban qua `OrganizationService.lookups()`, không JOIN sang `org.department`.
3. **Không** tạo foreign key chéo schema. Foreign key trong cùng schema thì được.
4. Thao tác nghiệp vụ và audit log được ghi trong **cùng một transaction**: code truyền `EntityManager` vào `AuditService.record(entry, manager)`.

| Module | Người code | Schema | Business rule (TV2 Thanh) / ca kiểm thử (TV4 Duy) |
|---|---|---|---|
| identity | TV1 | `iam` | TV2 / TV4 |
| organization | TV1 | `org` | TV2 / TV4 |
| employee | TV1 | `employee` | TV2 / TV4 |
| audit | TV1 | `audit` | TV2 / TV4 |
| leave | TV1 | `leave` | TV2 / TV4 |
| document, worker (tuần 8–10) | TV1 | `document` | TV2 / TV4 |

Hạ tầng (`docker-compose.yml`, `.github/workflows/`, IaC) do TV3 (Bảo) phụ trách. Business rule do TV2 (Thanh), ca kiểm thử và kiểm thử chức năng do TV4 (Duy) phụ trách. TV1 (Duong) code toàn bộ module
(chi tiết ở [ADR-11](architecture/adr/ADR-11-role-adjustment.md)).

## 2. Cấu trúc một module

```
modules/employee/
├── employee.entity.ts        TypeORM entity (1 file / bảng)
├── employee.dto.ts           DTO request/response + class-validator
├── employee-access.ts        quy tắc nghiệp vụ dạng hàm thuần (dễ unit test)
├── employee-access.spec.ts   unit test cạnh file được test
├── employee.service.ts       logic, transaction, gọi audit
├── employee.controller.ts    chỉ nhận request, gọi service, không chứa logic
└── employee.module.ts
```

## 3. Đặt tên

- File đặt tên theo `kebab-case.ts`, class theo `PascalCase`, biến và hàm theo `camelCase`.
- Bảng, cột DB đặt tên theo `snake_case`. Entity map sang camelCase bằng `@Column({ name: 'snake_case' })`.
- API dùng danh từ số nhiều, kebab-case, ví dụ `/leave-requests`, `/audit-logs`. Hành động đặc biệt dùng POST, ví dụ `/leave-requests/{id}/approve`.
- Role gồm `EMPLOYEE`, `MANAGER`, `HR`, `ADMIN` (trong Keycloak viết thường).

## 4. API

- API dùng tiền tố `/api/v1`. Khi có thay đổi không tương thích thì lên `/v2`.
- Lỗi luôn có dạng `{ code, message, traceId }` (do `ApiErrorFilter` xử lý). Code ném exception của NestJS:
  `BadRequestException` (400), `ForbiddenException` (403), `NotFoundException` (404), `ConflictException` (409).
- Phân quyền có hai lớp: `@Roles(...)` ở controller để chặn sớm theo role; còn kiểm tra theo dữ liệu ("chỉ hồ sơ của mình",
  "chỉ manager trực tiếp") được đặt trong service.
- Danh sách luôn được phân trang bằng `?page=&size=` (size tối đa 100) và trả về `{ items, page, size, total }`.
- Việc cập nhật bản ghi quan trọng dùng `version` (optimistic locking); nếu `version` lệch thì API trả 409.
- Sau khi thêm/sửa endpoint, người làm chạy `npm run openapi` để cập nhật `docs/openapi.yaml` và commit cùng PR.

## 5. Database và migration

- `synchronize` luôn tắt. Mọi thay đổi schema phải qua migration trong `backend/src/database/migrations/`.
- Tên file có dạng `<timestamp>-<MoTa>.ts`, ví dụ `1730500000000-AddLeaveOutbox.ts`. Migration phải có cả `up` và `down`.
- Không được sửa migration đã merge vào `dev` hoặc `main`; muốn đổi thì viết migration mới.
- Trường nhạy cảm (CCCD, tài khoản ngân hàng, lương…) được lưu qua `FieldCrypto`, và không bao giờ được ghi giá trị vào log hay audit.

## 6. Git, nhánh và review

### Các nhánh

| Nhánh | Dùng để | Ai được đưa code vào |
|---|---|---|
| `main` | Bản đã chốt sau mỗi tuần, luôn chạy được | Chỉ qua PR `dev` → `main` (TV1 mở vào thứ 2 hằng tuần). Không ai push thẳng |
| `dev` | Gộp việc trong tuần | Chỉ qua PR từ nhánh việc. Không push thẳng |
| Nhánh việc | Một việc trong kế hoạch tuần | Người được giao việc đó |

Tên nhánh việc đặt theo loại việc:

| Tiền tố | Khi nào | Ví dụ |
|---|---|---|
| `feat/` | Chức năng mới | `feat/leave-workflow-api` |
| `fix/` | Sửa lỗi | `fix/leave-balance-negative` |
| `docs/` | Tài liệu nghiệp vụ, ca kiểm thử, ADR, báo cáo | `docs/leave-rules` |
| `chore/` | Hạ tầng local, cấu hình, dependency | `chore/rabbitmq-mailpit` |
| `ci/` | Pipeline CI/CD | `ci/github-actions` |
| `infra/` | IaC cho cloud (từ tuần 9) | `infra/terraform-staging` |

Danh sách nhánh của từng tuần được ghi trong `docs/progress/tuan-NN/README.md`.

### Quy trình cho một việc

Mỗi việc có một nhánh, và mỗi nhánh có **một PR duy nhất**. Review diễn ra ngay trên PR: nếu chưa đạt thì người làm sửa tiếp trên cùng nhánh, PR tự
cập nhật, và không đóng PR để mở PR mới. Lịch sử thảo luận và các lần sửa nằm hết trong PR đó.

1. Nếu việc thuộc một tính năng (UC1 → UC7) thì người làm đọc thư mục tính năng trong [`docs/features/`](features/README.md) trước:
   `requirements.md` (chọn mã `AC` sẽ làm), `spec.md` (luồng, ngoại lệ), `deploy.md`, `test.md`. Người làm tách nhánh từ `dev` mới nhất:
   `git checkout dev && git pull && git checkout -b <nhánh>`.
2. Mỗi nhánh **chỉ làm một việc** và sống tối đa vài ngày. Việc lớn thì được chia thành nhiều nhánh nối tiếp nhau, mỗi nhánh một PR nhỏ.
3. Commit viết theo Conventional Commits: `feat(leave): add approve endpoint`, `fix(employee): ...`, `docs(business): ...`,
   `chore(infra): ...`, `ci: ...`, `test: ...`.
4. **Push và mở PR vào `dev`** (base = `dev`, kiểm tra kỹ trước khi bấm Create). Mô tả PR viết theo template
   `.github/pull_request_template.md`. Nếu chưa xong mà muốn người khác xem sớm thì mở **Draft PR**, và khi xong thì bấm
   "Ready for review".
5. **Người review góp ý trên PR** (bảng Review bên dưới): người review comment theo dòng hoặc review chung, và chọn "Request changes" nếu có
   góp ý bắt buộc sửa. Góp ý bắt buộc phải ghi rõ "cần sửa"; góp ý tùy chọn ghi "nit:".
6. **Người làm sửa trên chính nhánh đó**, commit rồi `git push`, và PR tự thêm commit mới. Người làm trả lời từng comment ("đã sửa ở
   <commit>") hoặc bấm "Resolve conversation", rồi bấm "Re-request review". Hai bên lặp lại bước 5–6 tới khi PR được approve.
7. Trước khi merge, nhánh phải đã kéo `dev` mới nhất về (`git pull origin dev`) và hết xung đột; PR code phải có CI xanh
   (lint, test, build). PR làm tính năng phải cập nhật 4 file của tính năng trong cùng PR (trạng thái AC, hiện trạng, migration
   và biến môi trường mới, test mới), theo [`docs/features/README.md`](features/README.md#làm-một-tính-năng-theo-tài-liệu-này).
8. Sau khi được approve và CI xanh, **Duong merge** bằng **squash merge** (các commit sửa gộp thành một, lịch sử `dev` vẫn
   gọn), rồi xóa nhánh. Người mở PR không tự merge.
9. Thứ 2 hằng tuần, TV1 mở PR `dev` → `main` và merge bằng **merge commit** (không squash) để giữ commit và tên tác giả của
   từng người.

**Khi nào mới đóng PR:** khi việc bị hủy, không làm nữa; khi hướng làm sai hoàn toàn và phải viết lại từ đầu; hoặc khi PR trùng với một PR khác.
Ngoài 3 trường hợp này, PR chưa đạt thì được để mở và sửa tiếp. Không mở PR thứ hai cho cùng một việc.

> Tuần 9 (2/11 – 7/11) nhóm thử cách "review trên nhánh, ghi góp ý vào file cá nhân, đạt mới mở PR". Từ 7/11, nhóm bỏ cách này và
> quay lại review trên PR như trên, vì góp ý tách khỏi PR thì mất ngữ cảnh review. Mục "Góp ý review" trong các file tuần 9
> được giữ lại làm lịch sử, còn góp ý mới ghi trên PR.

### Issue

Nhóm dùng issue trên GitHub để ghi lỗi và việc cần làm, để mỗi PR đều truy được về một yêu cầu.

- Người tạo issue chọn một trong hai mẫu trong `.github/ISSUE_TEMPLATE/`: **Báo lỗi** (`bug.md`) khi hệ thống chạy sai so với tài liệu
  hoặc ca kiểm thử, và **Việc cần làm** (`task.md`) cho một việc trong kế hoạch tuần. Nhóm không mở issue trống.
- Tiêu đề có dạng `[UCn] Mô tả ngắn`, ví dụ `[UC4] Duyệt đơn nghỉ trả lỗi 500 khi đơn đã hủy`. Việc không thuộc tính năng nào thì
  dùng tiền tố theo loại việc như tên nhánh, ví dụ `[infra] Thêm cảnh báo chi phí AWS`.
- Mỗi issue được gắn ba loại nhãn: nhãn loại (`bug` hoặc `task`), nhãn tính năng (`UC1` → `UC8`) và nhãn người làm (`TV1` → `TV4`).
  Người tạo issue cũng gán (assign) issue cho tài khoản GitHub của người làm.
- Báo lỗi phải ghi cách tái hiện, kết quả mong đợi (theo mã AC hoặc ca kiểm thử nếu có), kết quả thực tế và môi trường. Người báo chỉ
  ghi những gì đã chạy thật, theo mục Quy tắc chung bên dưới.
- PR giải quyết issue ghi `Closes #n` trong mô tả PR, để GitHub tự đóng issue khi PR được merge. PR chỉ liên quan mà chưa giải quyết
  xong thì ghi `Refs #n`.

### Review

| PR của | Người review |
|---|---|
| TV1 – code | TV2 (Thanh) xem đúng business rule chưa; TV4 (Duy) xem kết quả có khớp ca kiểm thử không. PR đụng hạ tầng thì thêm TV3 (Bảo) |
| TV2 – business rule | TV1 và TV4 |
| TV3 – hạ tầng, CI/CD, IaC, ADR cloud | TV1 |
| TV4 – ca kiểm thử, biên bản kiểm thử | TV2 và TV1 |

- Mỗi PR ít nhất 1 người approve, trong đó bắt buộc có approve của TV1 (Duong, code owner). Người review phản hồi trong vòng
  24 giờ kể từ khi PR mở hoặc được "Re-request review".
- Review phải để lại dấu vết trên GitHub (comment hoặc review trên PR). Review chỉ nói trong nhóm chat thì không tính.
- PR của TV1 được merge bằng quyền bypass sau khi CI xanh và người review trong bảng đã xem.

### Quy tắc chung

- Ai làm việc nào thì tự commit và mở PR bằng **tài khoản GitHub của mình**. Không commit hộ người khác. Khi nhóm trưởng
  quyết định làm thay một việc trễ hạn, PR ghi rõ việc đó của ai và lý do làm thay.
- Kết quả kiểm thử, biên bản và issue chỉ ghi những gì đã chạy thật, kèm ngày, môi trường, commit; việc chưa chạy được thì ghi
  vào mục "chưa kiểm", không ghi Đạt/Không đạt.
- Branch protection (ruleset trên GitHub): `main` và `dev` bắt buộc qua PR, có approve của Duong, cấm force push và xóa nhánh, chỉ Duong merge được. Khi CI chạy được thì ruleset thêm điều kiện CI phải xanh.
- Không sửa lịch sử của nhánh người khác (không force push lên nhánh không phải của mình, không bao giờ force push `dev`, `main`).

### Checklist: thêm một trường hồ sơ nhân viên

**Trường chính** (cột của `employee.employee`):

1. Viết migration thêm cột (trường nhạy cảm thì thêm vào `employee.employee_sensitive` và mã hóa qua `FieldCrypto`); cập nhật
   [database schema](architecture/database-schema.md) trong cùng PR.
2. Sửa entity và DTO (`CreateEmployeeDto`, `UpdateEmployeeDto`) kèm validation. Chỉ HR được ghi thẳng; trường mà nhân viên được đề xuất
   (qua yêu cầu cập nhật, FR-1.9) thì thêm vào `SELF_EDITABLE` **và** vào mục `personal` trong `profile-schema.ts`. Trường tổ
   chức cần ghi giá trị cũ, mới trong audit thì thêm vào `ORG_FIELDS` (`employee-audit.ts`).
3. Chạy `npm run openapi` (backend) rồi `npm run gen:api` (frontend) để sinh lại type; TypeScript sẽ báo các chỗ chưa xử lý.
4. Thêm một dòng `FieldDef` trong `frontend/src/pages/employee/employee-fields.ts` (form HR). Test `employee-fields.spec.ts`
   (backend) kiểm `editableBy` có khớp `SELF_EDITABLE` không.

**Mục hồ sơ mới** (dòng trong `employee.profile_item`, không cần migration): khai báo nhóm, mức xem, `available` trong
`profile-sections.ts`; khai báo trường, ai nhập (`proposeBy`, `hrOnly`), số dòng tối đa trong `profile-schema.ts`; thêm mã mục vào danh
sách mục dòng ở `frontend/src/profile/SectionPage.tsx`; viết e2e cho việc xem theo mức, gửi yêu cầu (nếu NV) và HR ghi thẳng.

5. TV2 thêm dòng vào ma trận phân quyền; TV4 thêm ca kiểm thử.

## 7. Test

- Logic nghiệp vụ được viết thành hàm thuần và có unit test (`*.spec.ts` cạnh file).
- Mỗi endpoint mới phải có ít nhất một ca e2e cho trường hợp đúng và một ca bị từ chối quyền (`test/app.e2e-spec.ts`).
