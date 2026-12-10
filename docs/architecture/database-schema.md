# Database schema – HRHelper (HR Enterprise Platform)

> Đây là phụ lục của [SAD phần 2](SAD-2-software-architecture.md#6-dữ-liệu). File này mô tả cấu trúc database **đúng như code hiện tại**;
> nguồn là các migration trong `backend/src/database/migrations/` và entity trong `backend/src/modules/**/*.entity.ts`.
> Khi hai nguồn lệch nhau, **migration là chuẩn** (database được tạo từ migration, `synchronize` luôn tắt).

| Phiên bản | Ngày | Người viết | Nội dung cập nhật |
|---|---|---|---|
| 1.0 | 13/11/2026 | TV1 Duong | Phiên bản đầu tiên: gồm 7 schema, 17 bảng, tổng hợp theo 4 migration đầu tiên tới `Documents` (tuần 10). |
| 1.1 | 18/11/2026 | TV1 Duong | Cập nhật cho UC1: bổ sung các bảng `iam.rate_limit_counter`, `employee.profile_item`, `employee.profile_change_request`, `employee.profile_file` và cột `employee.avatar_file_id` (qua 3 migration, #85 → #87); đồng thời ghi nhận các trường hợp đọc/ghi chéo schema trong mã nguồn (mục 9). |
| 1.2 | 25/11/2026 | TV1 Duong (Claude viết) | Cập nhật migration `ExceptionGuards`: bổ sung trigger `trg_audit_no_truncate` và cột `employee.profile_change_request.cancel_reason` (phục vụ UC7 E10 và UC1 E29). |

## 1. Tổng quan

- **Một PostgreSQL 16, mỗi module một schema** ([ADR-01](adr/ADR-01-modular-monolith.md) modular monolith, [ADR-02](adr/ADR-02-postgresql.md) data ownership). Local chạy bằng
  docker-compose, còn staging dùng Amazon RDS.
- Các extension gồm `pgcrypto` (hàm `gen_random_uuid()` sinh khóa uuid), `pg_trgm` (index trigram cho tìm kiếm danh bạ), `vector`
  (pgvector, embedding của trợ lý UC6), `unaccent` (full-text không dấu). Local dùng image `infra/postgres-pgvector`
  (postgres:16-alpine thêm pgvector).
- Bảng chỉ được tạo và đổi **qua migration** TypeORM (`npm run migration:run`); chi tiết ở [mục 11](#11-lịch-sử-migration).

| Schema | Module sở hữu (`backend/src/modules/`) | Danh sách bảng | Được tạo ở migration |
|---|---|---|---|
| `iam` | `identity`; `common/rate-limit` | `user_account`, `role_assignment`, `rate_limit_counter` | `InitSchemas`, `RateLimitCounter` |
| `org` | `organization` | `department`, `department_deputy`, `position` | `InitSchemas`, `OrgUnitTypes`, `OrgUnitRoles` |
| `employee` | `employee` | `employee`, `employee_sensitive`, `profile_item`, `profile_change_request`, `profile_file`, `employment_assignment` | `InitSchemas`, `ProfileChangeRequests`, `ProfileFiles`, `EmploymentAssignment` |
| `leave` | `leave` | `leave_type`, `leave_balance`, `leave_request`, `leave_request_history`, `holiday`, `outbox` | `InitSchemas`, `LeaveWorkflow`, `LeaveOutbox` |
| `notification` | Notification service (`services/notification/`, tách ngoài backend, dùng tài khoản `notification_svc`); riêng worker backend cũng ghi mốc job và event tài khoản vào đây | `processed_event` | `LeaveOutbox`, `NotificationServiceRole` |
| `audit` | `audit` | `audit_log` | `InitSchemas` |
| `document` | `document` | `document`, `document_scope`, `document_version` | `Documents` |
| `assistant` | Assistant service (`services/assistant/`, tách ngoài backend) | `document`, `chunk`, `chunk_embedding`, `processed_event` | `AssistantSchema` |

## 2. Quy tắc thiết kế

1. **Không có foreign key chéo schema** ([CONVENTIONS mục 1](../CONVENTIONS.md#1-ranh-giới-module-quan-trọng-nhất), [ADR-02](adr/ADR-02-postgresql.md)).
   Cột trỏ sang bảng của module khác (ví dụ `employee.department_id` → `org.department`) chỉ là **tham chiếu logic**:
   kiểu `uuid`, không có `REFERENCES`, việc kiểm tra tồn tại do service của module sở hữu đảm nhận. Nhờ vậy sau này có
   thể chuyển một schema sang database riêng mà không phải gỡ ràng buộc. Danh sách đầy đủ nằm ở [mục 9](#9-tham-chiếu-logic-chéo-schema).
2. **Foreign key trong cùng schema thì có** và được khai báo ở database (ví dụ `leave_request.leave_type_id` → `leave_type`).
3. **Khóa chính:** bảng nghiệp vụ dùng `uuid` sinh bằng `gen_random_uuid()`; bảng ghi nối tiếp (log, history, outbox) dùng
   `bigserial` để chèn nhanh và có thứ tự. Bảng quan hệ nhiều-nhiều hoặc theo năm dùng khóa chính ghép.
4. **Giá trị liệt kê** (status, role, loại…) được lưu bằng `varchar` + ràng buộc `CHECK (... IN (...))`, không dùng kiểu `enum` của
   PostgreSQL, để khi thêm giá trị chỉ cần một migration đổi `CHECK`.
5. **Thời gian** dùng `timestamptz` (lưu UTC); **ngày** (sinh nhật, ngày nghỉ) dùng `date`. **Số ngày phép** dùng
   `numeric(5,1)` để có nửa ngày (0.5) mà không sai số dấu phẩy động.
6. **Optimistic locking:** bảng có thể bị sửa đồng thời thì có cột `version` (`@VersionColumn` của TypeORM); nếu request gửi `version` cũ
   thì API trả 409.
7. **Ràng buộc nghiệp vụ quan trọng đặt cả ở database** làm chốt chặn cuối nếu code sai: số dư phép không âm, audit không
   sửa được, ngày kết thúc không trước ngày bắt đầu… ([mục 10](#10-ràng-buộc-nghiệp-vụ-ở-database)).
8. Tên bảng, cột đặt theo `snake_case`; entity map sang `camelCase` bằng `@Column({ name: ... })`.

Ký hiệu trong bảng cột bên dưới: **PK** khóa chính, **FK** foreign key (cùng schema), **UQ** unique, **ref** tham chiếu
logic chéo schema (không có ràng buộc), **NN** not null.

## 3. Sơ đồ ERD tổng thể

Đường liền là foreign key có trong database (cùng schema). Đường nét đứt là tham chiếu logic chéo schema, không có ràng buộc.
Sơ đồ chỉ ghi khóa; cột đầy đủ nằm ở sơ đồ của từng schema.

```mermaid
erDiagram
  iam_user_account ||--o{ iam_role_assignment : "có vai trò"
  iam_user_account }o..o| employee_employee : "employee_id (ref)"

  org_department ||--o{ org_department : "parent_id"
  org_department }o..o| employee_employee : "head_employee_id (ref)"
  org_department ||--o{ org_department_deputy : "phó đơn vị"
  org_department_deputy }o..|| employee_employee : "employee_id (ref)"
  employee_employee }o..|| org_department : "department_id (ref)"
  employee_employee }o..|| org_position : "position_id (ref)"
  employee_employee ||--o{ employee_employee : "manager_id"
  employee_employee ||--o| employee_employee_sensitive : "1-1"
  employee_employee ||--o{ employee_profile_item : "dòng các mục"
  employee_employee ||--o{ employee_profile_change_request : "yêu cầu cập nhật"
  employee_employee ||--o{ employee_profile_file : "file hồ sơ"
  employee_profile_item ||--o{ employee_profile_change_request : "item_id"
  employee_profile_item ||--o{ employee_profile_file : "item_id"
  employee_employee ||--o{ employee_employment_assignment : "quá trình công tác"
  employee_employment_assignment }o..|| org_department : "department_id (ref)"
  employee_employment_assignment }o..|| org_position : "position_id (ref)"

  leave_leave_type ||--o{ leave_leave_balance : ""
  leave_leave_type ||--o{ leave_leave_request : ""
  leave_leave_request ||--o{ leave_leave_request_history : ""
  employee_employee ||..o{ leave_leave_balance : "employee_id (ref)"
  employee_employee ||..o{ leave_leave_request : "employee_id, approver_id (ref)"
  leave_leave_request ||..o{ leave_outbox : "aggregate_id (ref)"
  leave_outbox ||..o| notification_processed_event : "event_id = outbox.id (ref)"

  employee_employee ||..o{ audit_audit_log : "actor_id (ref)"

  document_document ||--o{ document_document_scope : ""
  document_document ||--o{ document_document_version : ""
  employee_employee ||..o{ document_document : "created_by (ref)"
```

## 4. Schema `iam` – tài khoản và vai trò

Schema này liên kết người đăng nhập (subject từ Keycloak/Cognito) với hồ sơ nhân viên và lưu vai trò. Role `MANAGER` được suy ra từ
việc có cấp dưới trực tiếp ([ADR-10](adr/ADR-10-manager-role-derived.md)), không bắt buộc phải có dòng trong `role_assignment`.

```mermaid
erDiagram
  user_account ||--o{ role_assignment : "user_id"
  user_account {
    uuid id PK
    varchar subject UK "sub trong token OIDC"
    varchar email UK
    uuid employee_id "ref employee.employee"
    timestamptz last_login_at
    varchar idp_status "PENDING | INVITED | ACTIVE | DISABLED | FAILED"
    timestamptz invited_at
    timestamptz idp_synced_at
    varchar idp_error
    timestamptz created_at
  }
  role_assignment {
    uuid user_id PK,FK
    varchar role PK "EMPLOYEE | MANAGER | HR | ADMIN"
    uuid scope_department_id "ref org.department"
  }
```

### `iam.user_account`

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh duy nhất của tài khoản. |
| `subject` | varchar(255) | UQ, cho phép NULL | Giá trị claim `sub` trong token OIDC. Mang giá trị `NULL` khi tài khoản mới được tạo nhưng chưa đăng nhập lần nào và sẽ được điền tự động ở lần đăng nhập đầu tiên. |
| `email` | varchar(150) | NN, UQ | Email đăng nhập, dùng để liên kết với hồ sơ nhân viên tương ứng. |
| `employee_id` | uuid | ref → `employee.employee.id` | Tham chiếu đến hồ sơ nhân viên của tài khoản; mang giá trị `NULL` đối với các tài khoản kỹ thuật hoặc admin không có hồ sơ nhân viên. |
| `last_login_at` | timestamptz | | Thời điểm đăng nhập gần nhất. |
| `idp_status` | varchar(10) | NN, mặc định `ACTIVE`, CHECK `PENDING`, `INVITED`, `ACTIVE`, `DISABLED`, `FAILED` | Trạng thái đồng bộ tài khoản trên IdP (UC8 FR-8.6). Nhận giá trị `PENDING` khi hồ sơ vừa được tạo hoặc khi HR vừa bấm gửi lời mời; sau đó worker `identity-sync` sẽ chuyển sang `INVITED`, `ACTIVE` (nếu email đã tồn tại trên IdP), `DISABLED` (khi nghỉ việc) hoặc `FAILED`. Khi người dùng đăng nhập lần đầu, trạng thái `PENDING`, `INVITED` hoặc `FAILED` sẽ tự chuyển thành `ACTIVE`. Các dòng dữ liệu có trước UC8 mặc định là `ACTIVE`. Trạng thái "chưa có tài khoản" (`NONE`) không lưu ở đây mà tương ứng với việc chưa có bản ghi nào. |
| `invited_at` | timestamptz | | Thời điểm gửi thư mời kích hoạt gần nhất. |
| `idp_synced_at` | timestamptz | | Thời điểm đồng bộ thành công với IdP gần nhất. |
| `idp_error` | varchar(40) | | Mã lỗi của lần đồng bộ thất bại gần nhất (`IDP_UNAVAILABLE`, `IDP_REJECTED`, `IDP_USER_NOT_FOUND`), không lưu thông báo lỗi gốc từ IdP. Trường này được xóa sạch khi đồng bộ lại thành công hoặc khi HR gửi lại lời mời. |
| `created_at` | timestamptz | NN, mặc định `now()` | Thời điểm tạo bản ghi tài khoản. |

Index `ix_user_account_idp_status (idp_status)` (tạo ở migration `AccountLifecycle`).

### `iam.role_assignment`

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `user_id` | uuid | PK (1/2), FK → `iam.user_account.id` `ON DELETE CASCADE` | Khi xóa tài khoản, toàn bộ bản ghi vai trò liên quan sẽ tự động bị xóa. |
| `role` | varchar(20) | PK (2/2), CHECK `EMPLOYEE`, `MANAGER`, `HR`, `ADMIN` | Một tài khoản có thể sở hữu nhiều vai trò, mỗi vai trò được lưu thành một dòng riêng. |
| `scope_department_id` | uuid | ref → `org.department.id` | Dự phòng cho việc giới hạn vai trò theo phạm vi phòng ban; **hiện tại mã nguồn chưa sử dụng cột này**. |
| `granted_by` | uuid | FK → `iam.user_account.id` `ON DELETE SET NULL` | Tài khoản ADMIN đã thực hiện cấp quyền (UC8 FR-8.7). Mang giá trị `NULL` đối với dữ liệu seed, lệnh `grant-admin` hoặc các bản ghi có trước UC8. |
| `granted_at` | timestamptz | NN, mặc định `now()` | Thời điểm cấp vai trò. |
| `reason` | varchar(200) | | Lý do cấp quyền (bắt buộc dài 5–200 ký tự khi thực hiện qua API). |

Index `ix_role_assignment_role (role)` phục vụ tra cứu nhanh cho trang Phân quyền. API chỉ cho phép ghi các vai trò `HR` và `ADMIN`; `IdentityService` sẽ bỏ qua các dòng `EMPLOYEE` hay `MANAGER` nếu có (do hai vai trò này luôn được suy diễn tự động, theo ADR-18). Thao tác thu hồi quyền sẽ xóa trực tiếp dòng tương ứng, còn lịch sử thay đổi được lưu trong audit log (`ROLE_GRANT`, `ROLE_REVOKE`). Tạo ở migration `RoleAssignmentAudit`.

### `iam.rate_limit_counter`

Bảng lưu bộ đếm giới hạn tần suất theo **ngày** (NFR-5.21, UC1 FR-1.14). Các giới hạn theo phút và theo giờ được đếm trực tiếp trong bộ nhớ của từng instance; riêng giới hạn theo ngày cần tính chính xác trên toàn hệ thống khi API chạy nhiều task ECS nên được lưu tại bảng này (do không dùng Redis theo [ADR-07](adr/ADR-07-no-redis.md)). Bảng không chứa dữ liệu nghiệp vụ và `RateLimitService` sẽ định kỳ dọn dẹp các cửa sổ cũ hơn 2 ngày.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `key` | varchar(200) | PK (1/2) | Khóa định danh có dạng `<userId>:<nhóm>:day`, ví dụ: `…:profile-write:day`. |
| `window_start` | timestamptz | PK (2/2) | Thời điểm bắt đầu ngày (theo múi giờ UTC) của cửa sổ đếm. |
| `count` | integer | NN, mặc định 0 | Số lượt gọi trong cửa sổ hiện tại; được tăng nguyên tử bằng câu lệnh `INSERT … ON CONFLICT DO UPDATE`. |

Index: `ix_rate_limit_counter_window (window_start)` để dọn cửa sổ cũ.

## 5. Schema `org` – cơ cấu tổ chức

```mermaid
erDiagram
  department ||--o{ department : "parent_id"
  department ||--o{ department_deputy : "department_id"
  department {
    uuid id PK
    varchar code UK
    varchar name
    varchar office
    varchar unit_type "COMPANY, CENTER, DEPARTMENT, TEAM"
    varchar status "ACTIVE, INACTIVE"
    uuid parent_id FK "đơn vị cha"
    uuid head_employee_id "ref employee.employee"
    boolean head_acting "Quyền trưởng"
    timestamptz created_at
    timestamptz updated_at
  }
  department_deputy {
    uuid department_id PK, FK
    uuid employee_id PK "ref employee.employee"
    uuid created_by "ref employee.employee"
    timestamptz created_at
  }
  position {
    uuid id PK
    varchar code UK
    varchar title
    smallint level "1..10"
    boolean active
    boolean is_system "CEO"
  }
```

### `org.department`

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh duy nhất của đơn vị. |
| `code` | varchar(20) | NN, UQ | Mã viết tắt của đơn vị (ví dụ: `ENG`). |
| `name` | varchar(150) | NN | Tên đầy đủ của đơn vị. |
| `office` | varchar(50) | NN | Tên văn phòng/chi nhánh (ví dụ: `HN`, `HCM`…). |
| `unit_type` | varchar(12) | NN, CHECK `COMPANY`/`CENTER`/`DEPARTMENT`/`TEAM` | Phân loại đơn vị theo [ADR-14](adr/ADR-14-org-unit-types.md). Quy tắc phân cấp cha-con được kiểm tra tại tầng service (`unit-rules.ts`). |
| `status` | varchar(10) | NN, mặc định `ACTIVE`, CHECK `ACTIVE`/`INACTIVE` | Các đơn vị đã ngừng hoạt động (`INACTIVE`) sẽ bị ẩn khỏi cây tổ chức (FR-2.10). |
| `parent_id` | uuid | FK → `org.department.id` | Tham chiếu đến đơn vị cha; giá trị `NULL` biểu thị nút gốc của cây. Tầng service có logic ngăn chặn tạo vòng lặp. |
| `head_employee_id` | uuid | ref → `employee.employee.id` | Trưởng đơn vị (phải là nhân sự thuộc đơn vị đó hoặc đơn vị cha, được kiểm tra tại tầng service). |
| `head_acting` | boolean | NN, mặc định `false` | Đánh dấu trạng thái "Quyền trưởng" (FR-2.9). |
| `created_at`, `updated_at` | timestamptz | NN, mặc định `now()` | Thời điểm tạo và cập nhật bản ghi gần nhất. |

Hệ thống sử dụng các index: `ix_department_parent (parent_id)` để truy vấn nhanh cây tổ chức và các đơn vị con; `ix_department_head (head_employee_id) WHERE head_employee_id IS NOT NULL` để tìm các vai trò trưởng đơn vị của một nhân sự (phục vụ lúc điều chuyển hoặc nghỉ việc); và `ux_department_company` (unique chỉ áp dụng cho dòng `unit_type = 'COMPANY'`) để đảm bảo toàn hệ thống chỉ có đúng một Công ty. Ràng buộc CHECK `ck_department_company_root` đảm bảo một đơn vị là Công ty khi và chỉ khi `parent_id` mang giá trị `NULL`.

### `org.department_deputy`

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `department_id` | uuid | PK, FK → `org.department.id` | Mã đơn vị tổ chức. |
| `employee_id` | uuid | PK, ref → `employee.employee.id` | Nhân sự giữ vai trò phó đơn vị; số lượng phó tối đa theo từng loại đơn vị được kiểm soát ở tầng service (Công ty: 5, Trung tâm: 3, Phòng: 3, Nhóm: 0). |
| `created_by` | uuid | ref → `employee.employee.id` | Người thực hiện gán vai trò. |
| `created_at` | timestamptz | NN, mặc định `now()` | Thời điểm gán vai trò. |

Index `ix_department_deputy_employee (employee_id)` hỗ trợ gỡ nhanh vai trò phó đơn vị khi nhân viên nghỉ việc (AC-2.9.8).

### `org.position`

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh duy nhất của chức danh. |
| `code` | varchar(20) | NN, UQ | Mã chức danh. |
| `title` | varchar(100) | NN | Tên hiển thị của chức danh. |
| `level` | smallint | NN, CHECK `level BETWEEN 1 AND 10` | Cấp bậc của chức danh (từ 1 đến 10). |
| `active` | boolean | NN, mặc định `true` | Khi ngừng sử dụng (`false`), chức danh sẽ không xuất hiện trong danh sách chọn mới, nhưng những người đang giữ chức danh này vẫn giữ nguyên (AC-2.6.2). |
| `is_system` | boolean | NN, mặc định `false` | Đánh dấu chức danh hệ thống (ví dụ `CEO` = `true`), chỉ cho phép đổi tên chứ không được xóa hay sửa mã (AC-2.6.3). |

## 6. Schema `employee` – hồ sơ nhân viên

```mermaid
erDiagram
  employee ||--o{ employee : "manager_id"
  employee ||--o| employee_sensitive : "employee_id"
  employee ||--o{ profile_item : "employee_id"
  employee ||--o{ profile_change_request : "employee_id"
  employee ||--o{ profile_file : "employee_id"
  profile_item ||--o{ profile_change_request : "item_id"
  profile_item ||--o{ profile_file : "item_id"
  profile_file |o--o| employee : "avatar_file_id"
  employee ||--o{ employment_assignment : "employee_id"
  employment_assignment |o--o{ employment_assignment : "parent_id"
  employee {
    uuid id PK
    varchar employee_code UK
    varchar full_name
    varchar work_email UK
    varchar phone
    date date_of_birth
    varchar address
    uuid department_id "ref org.department"
    uuid position_id "ref org.position"
    uuid manager_id FK "quản lý trực tiếp"
    date hire_date
    varchar status "ACTIVE | ON_LEAVE | TERMINATED"
    uuid avatar_file_id FK "ảnh đại diện đã duyệt"
    int version
    timestamptz created_at
    timestamptz updated_at
  }
  employee_sensitive {
    uuid employee_id PK,FK
    text national_id_enc "AES-256-GCM"
    text bank_account_enc "AES-256-GCM"
    text salary_enc "AES-256-GCM"
    timestamptz updated_at
  }
  profile_item {
    uuid id PK
    uuid employee_id FK
    varchar section "mã mục"
    jsonb data "trường thường"
    text sensitive_data "JSON mã hóa AES-256-GCM"
    uuid created_by
    uuid updated_by
    uuid change_request_id
    int version
    timestamptz deleted_at "xóa mềm"
  }
  profile_change_request {
    uuid id PK
    uuid employee_id FK
    varchar section
    varchar action "CREATE | UPDATE | DELETE"
    uuid item_id FK
    int base_version
    jsonb proposed
    text proposed_sensitive "mã hóa"
    uuid_array file_ids
    varchar status "PENDING | APPROVED | REJECTED | CANCELLED"
    uuid submitted_by
    uuid reviewed_by
    varchar reject_reason
    varchar cancel_reason "TERMINATED"
    varchar idempotency_key
  }
  profile_file {
    uuid id PK
    uuid employee_id FK
    varchar section
    uuid item_id FK
    varchar storage_key UK
    varchar original_name
    varchar content_type
    int size_bytes
    char sha256
    varchar status "PENDING | PENDING_REVIEW | READY | REJECTED | DELETED"
    uuid uploaded_by
    bool uploaded_by_hr
    uuid change_request_id
  }
```

### `employee.employee`

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh duy nhất của nhân viên. |
| `employee_code` | varchar(20) | NN, UQ | Mã nhân viên (hiển thị trên giao diện và danh bạ). |
| `full_name` | varchar(150) | NN | Họ và tên đầy đủ. |
| `work_email` | varchar(150) | NN, UQ | Email công việc của nhân viên. |
| `phone` | varchar(20) | | Số điện thoại; nhân viên gửi đề xuất qua yêu cầu cập nhật, chỉ được ghi chính thức sau khi HR duyệt (FR-1.9). |
| `date_of_birth` | date | | Ngày sinh của nhân viên. |
| `address` | varchar(255) | | Địa chỉ liên hệ (áp dụng quy trình đề xuất và duyệt tương tự `phone`). |
| `department_id` | uuid | NN, ref → `org.department.id` | Đơn vị công tác hiện tại; tính hợp lệ được kiểm tra qua `OrganizationService`. |
| `position_id` | uuid | NN, ref → `org.position.id` | Chức danh hiện tại. |
| `manager_id` | uuid | FK → `employee.employee.id`, CHECK `manager_id <> id` | Quản lý trực tiếp; là cơ sở để suy diễn vai trò MANAGER và xác định người duyệt đơn nghỉ phép. |
| `hire_date` | date | NN | Ngày bắt đầu làm việc chính thức. |
| `status` | varchar(20) | NN, mặc định `ACTIVE`, CHECK `ACTIVE`, `ON_LEAVE`, `TERMINATED` | Trạng thái làm việc. Tài khoản gắn với hồ sơ `TERMINATED` sẽ bị API từ chối truy cập với mã lỗi 403. |
| `avatar_file_id` | uuid | FK → `employee.profile_file.id` | Ảnh đại diện đã được HR phê duyệt; nếu mang giá trị `NULL`, giao diện sẽ hiển thị chữ cái đầu của tên. |
| `version` | integer | NN, mặc định 1 | Phục vụ optimistic locking. API `PATCH` bắt buộc gửi kèm `version`; khi chỉ thay đổi trường nhạy cảm thì `version` vẫn tăng. |
| `created_at`, `updated_at` | timestamptz | NN, mặc định `now()` | Thời điểm tạo và cập nhật hồ sơ gần nhất. |

Index:

- `ix_employee_department (department_id)` – danh sách thành viên phòng ban, lọc danh bạ theo phòng.
- `ix_employee_manager (manager_id)` – lấy cấp dưới trực tiếp.
- `ix_employee_search` – GIN trigram trên `lower(full_name || ' ' || work_email || ' ' || employee_code)`, cho tìm kiếm
  danh bạ `ILIKE '%từ khóa%'` nhanh trên 2.000+ nhân viên.

### `employee.employee_sensitive`

Bảng này được tách khỏi `employee` để query danh bạ không bao giờ đọc nhầm trường nhạy cảm. Giá trị được mã hóa AES-256-GCM bằng
`FieldCrypto` (`backend/src/common/field-crypto.ts`) trước khi ghi ([ADR-08](adr/ADR-08-field-encryption.md)); audit chỉ ghi **tên** trường đã đổi.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `employee_id` | uuid | PK, FK → `employee.employee.id` `ON DELETE CASCADE` | Liên kết 1-1 với hồ sơ nhân viên tương ứng. |
| `national_id_enc` | text | | Số CCCD/CMND đã được mã hóa. |
| `bank_account_enc` | text | | Số tài khoản ngân hàng đã được mã hóa. |
| `salary_enc` | text | | Mức lương **đang có hiệu lực** đã được mã hóa. Từ #89, lịch sử lương được lưu trong `profile_item` (mục `salary`); cột này được tự động đồng bộ theo mức lương có ngày hiệu lực muộn nhất không vượt quá hôm nay. |
| `updated_at` | timestamptz | NN, mặc định `now()` | Thời điểm cập nhật dữ liệu nhạy cảm gần nhất. |

### `employee.profile_item`

Một bảng chung cho **dòng của mọi mục hồ sơ** (UC1 spec 13.1), thay vì một bảng cho mỗi mục; khi thêm mục mới chỉ cần khai báo ở
`profile-schema.ts`, không cần migration. Trường của từng mục được kiểm ở API theo mô tả mục (kiểu, bắt buộc, độ dài, ai nhập).

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK | Mã định danh duy nhất của dòng dữ liệu. |
| `employee_id` | uuid | NN, FK → `employee.employee.id` | Tham chiếu đến chủ hồ sơ. |
| `section` | varchar(40) | NN | Mã mục hồ sơ: `emergency-contacts`, `relatives`, `qualifications`, `bank-account`, `contracts`, `salary`, `insurance-salary`, `tax`, `social-insurance`, `health-insurance`, `allowances`, `rewards-discipline`, `career-history`. |
| `data` | jsonb | NN, mặc định `{}` | Lưu trữ các trường thông tin thông thường của dòng. |
| `sensitive_data` | text | | Chuỗi JSON chứa các trường nhạy cảm của dòng (như mã số thuế người phụ thuộc, mức lương, phụ cấp…), được mã hóa bằng AES-256-GCM. |
| `created_by`, `updated_by` | uuid | | Mã người thực hiện (nhân viên đề xuất được HR duyệt hoặc HR ghi trực tiếp). |
| `change_request_id` | uuid | | Mã yêu cầu cập nhật đã tạo hoặc sửa dòng này (mang giá trị `NULL` nếu HR ghi trực tiếp). |
| `version` | integer | NN, mặc định 1 | Phục vụ optimistic locking riêng cho từng dòng (AC-1.6.4). |
| `created_at`, `updated_at` | timestamptz | NN | Thời điểm tạo và cập nhật dòng gần nhất. |
| `deleted_at` | timestamptz | | Thời điểm xóa mềm (soft delete). |

Index: `ix_profile_item_section (employee_id, section) WHERE deleted_at IS NULL`.

Số tài khoản ngân hàng không nằm trong `sensitive_data` của mục `bank-account` mà vẫn ở `employee_sensitive.bank_account_enc`
(dữ liệu có từ trước); dòng của mục chỉ giữ ngân hàng, chi nhánh, chủ tài khoản.

### `employee.profile_change_request`

Bảng lưu yêu cầu cập nhật hồ sơ (FR-1.9): nhân viên đề xuất, HR duyệt hoặc từ chối. Thao tác duyệt dùng chung hàm ghi với thao tác HR sửa thẳng.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK | Mã định danh của yêu cầu cập nhật. |
| `employee_id` | uuid | NN, FK → `employee.employee.id` | Tham chiếu đến nhân viên chủ hồ sơ. |
| `section` | varchar(40) | NN | Mã mục cần thay đổi; trong đó `personal` đại diện cho các trường chính (điện thoại, địa chỉ), còn `cv` và `avatar` là các mục chỉ chứa file. |
| `action` | varchar(10) | NN, CHECK `CREATE`, `UPDATE`, `DELETE` | Loại thao tác yêu cầu (tạo mới, cập nhật hoặc xóa). |
| `item_id` | uuid | FK → `employee.profile_item.id` | Tham chiếu tới dòng mục hồ sơ bị sửa hoặc xóa; mang giá trị `NULL` đối với trường chính, mục một dòng chưa khởi tạo hoặc yêu cầu thêm dòng mới. |
| `base_version` | integer | | Phiên bản (`version`) của hồ sơ hoặc dòng tại thời điểm gửi yêu cầu; nếu đến lúc duyệt mà `version` thực tế đã bị lệch, hệ thống trả lỗi 409 (E19). |
| `proposed` | jsonb | NN | Dữ liệu đề xuất mới (chỉ gồm các trường thông thường). |
| `proposed_sensitive` | text | | Chuỗi JSON chứa các trường nhạy cảm được đề xuất, đã qua mã hóa. |
| `file_ids` | uuid[] | NN, mặc định `{}` | Danh sách ID file đính kèm (hoặc ID file đề nghị xóa đối với thao tác `DELETE` ở mục chỉ gồm file). |
| `status` | varchar(10) | NN, CHECK `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED` | Trạng thái xử lý của yêu cầu cập nhật. |
| `submitted_by`, `submitted_at` | uuid, timestamptz | NN | Người gửi yêu cầu và thời điểm gửi. |
| `reviewed_by`, `reviewed_at` | uuid, timestamptz | | Nhân sự HR thực hiện duyệt/từ chối và thời điểm xử lý. |
| `reject_reason` | varchar(500) | | Lý do từ chối; chỉ hiển thị cho chủ hồ sơ và HR, **không** ghi vào audit log. |
| `acknowledged_at` | timestamptz | | Thời điểm nhân viên xác nhận đã xem thông báo bị từ chối. |
| `cancel_reason` | varchar(20) | | Mang giá trị `TERMINATED` khi hệ thống tự hủy yêu cầu do chủ hồ sơ nghỉ việc (UC1 E29, migration `ExceptionGuards`); mang giá trị `NULL` khi người gửi tự hủy. |
| `idempotency_key` | varchar(100) | NN, UQ `(submitted_by, idempotency_key)` | Khóa chống gửi trùng: nếu gửi lại với cùng khóa, hệ thống trả về yêu cầu đã tạo trước đó (AC-1.9.12). |

Index:

- `uq_profile_change_pending_place (employee_id, section, item_id) WHERE status = 'PENDING' AND item_id IS NOT NULL` và
  `uq_profile_change_pending_main (employee_id, section) WHERE status = 'PENDING' AND item_id IS NULL AND action = 'UPDATE'`:
  mỗi chỗ chỉ có một yêu cầu đang chờ (AC-1.9.7).
- `ix_profile_change_status (status, submitted_at)` cho danh sách của HR (cũ nhất trước); `ix_profile_change_employee
  (employee_id, status)`.

### `employee.profile_file`

Bảng lưu file hồ sơ (FR-1.10): CV, bằng cấp, giấy tờ người phụ thuộc, hợp đồng, quyết định, ảnh đại diện. Object nằm ở bucket riêng
`PROFILE_STORAGE_BUCKET`, khóa `profiles/{employeeId}/{fileId}` (ngẫu nhiên, không chứa tên người); file không đi qua API khi
tải lên (presigned PUT 10 phút) và luôn đi qua API khi tải xuống ([ADR-13](adr/ADR-13-document-storage.md)).

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK | Mã định danh của bản ghi file. |
| `employee_id` | uuid | NN, FK → `employee.employee.id` | Tham chiếu đến chủ hồ sơ. |
| `section` | varchar(40) | NN | Mục hồ sơ chứa file: `cv`, `avatar`, `qualifications`, `relatives`, `contracts`, `rewards-discipline`. |
| `item_id` | uuid | FK → `employee.profile_item.id` | Dòng mục hồ sơ gắn kèm file (như bằng cấp, người phụ thuộc, hợp đồng…). |
| `storage_key` | varchar(200) | NN, UQ | Khóa định danh object trên storage. |
| `original_name` | varchar(255) | NN | Tên file gốc khi tải lên; chỉ hiển thị cho chủ hồ sơ và HR, tuyệt đối không ghi vào log hay audit. |
| `content_type` | varchar(100) | NN | Định dạng file hỗ trợ (PDF, DOCX, JPEG, PNG); riêng ảnh đại diện sau khi xử lý luôn có định dạng JPEG. |
| `size_bytes` | integer | NN, CHECK `> 0` | Dung lượng file tính bằng byte (tối đa 10 MiB cho tài liệu thông thường và 2 MiB cho ảnh đại diện). |
| `sha256` | char(64) | NN | Mã băm SHA-256 được hệ thống tính lại trực tiếp từ object khi xác nhận tải lên. |
| `status` | varchar(20) | NN, CHECK `PENDING`, `PENDING_REVIEW`, `READY`, `REJECTED`, `DELETED` | Trạng thái file: `PENDING` (đang chờ client PUT lên storage), `PENDING_REVIEW` (nhân viên đã tải lên, đang chờ HR duyệt yêu cầu kèm file), `READY` (đang được sử dụng chính thức), `REJECTED` (bị từ chối), `DELETED` (đã xóa nhưng HR vẫn có thể tải lại trong vòng 30 ngày). |
| `uploaded_by` | uuid | NN | ID người tải file lên. |
| `uploaded_by_hr` | boolean | NN, mặc định false | Đánh dấu nếu file do HR tải lên: file sẽ chuyển sang `READY` ngay lập tức và nhân viên không thể đề xuất xóa. |
| `change_request_id` | uuid | | Mã yêu cầu cập nhật đi kèm với file này. |
| `created_at`, `deleted_at` | timestamptz | | Thời điểm tạo và thời điểm đánh dấu xóa. |

Index: `ix_profile_file_employee (employee_id, section, status)`; `uq_profile_file_ready_sha (employee_id, section, sha256)
WHERE status = 'READY'` (cùng nội dung không lưu hai lần, AC-1.10.4). Hạn mức 50 file `READY`, 200 MiB mỗi người được đếm từ bảng
này.

### `employee.employment_assignment`

Bảng lưu quá trình công tác và điều chuyển có ngày hiệu lực (UC2 FR-2.7, FR-2.8). Bảng chỉ thêm dòng; dòng cũ chỉ được đổi `status`,
`effective_to`. Cột `department_id`, `position_id`, `manager_id` của `employee.employee` vẫn là giá trị hiện tại.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh của bản ghi quá trình công tác. |
| `employee_id` | uuid | NN, FK → `employee.employee.id` | Nhân viên được điều chuyển hoặc bổ nhiệm. |
| `department_id` | uuid | NN, ref → `org.department.id` | Đơn vị công tác mới. |
| `position_id` | uuid | NN, ref → `org.position.id` | Chức danh mới. |
| `manager_id` | uuid | ref → `employee.employee.id` | Quản lý trực tiếp mới; chỉ cho phép `NULL` đối với vị trí CEO. |
| `effective_from` | date | NN | Ngày bắt đầu có hiệu lực (tính theo giờ Việt Nam). |
| `effective_to` | date | CHECK `>= effective_from - 1` | Ngày kết thúc hiệu lực; mang giá trị `NULL` khi đang có hiệu lực. Nếu điều chuyển hai lần trong cùng một ngày, bản ghi cũ sẽ có độ dài 0 ngày và không hiển thị trên lịch sử. |
| `reason` | varchar(20) | NN, CHECK `HIRE`, `TRANSFER`, `PROMOTION`, `MANAGER_CHANGE`, `CORRECTION` | Lý do thay đổi quá trình công tác. |
| `note` | varchar(500) | | Ghi chú thêm của HR. |
| `status` | varchar(10) | NN, CHECK `SCHEDULED`, `ACTIVE`, `CLOSED`, `CANCELLED`, `FAILED` | Trạng thái của quyết định điều chuyển. |
| `failure_reason` | varchar(300) | | Lý do chi tiết nếu job chạy ngầm không thể áp dụng quyết định điều chuyển (AC-2.7.8). |
| `parent_id` | uuid | FK → `employee.employment_assignment.id` | Tham chiếu tới quyết định gốc trong trường hợp bản ghi này là dòng tự động đổi quản lý cho cấp dưới đi kèm (AC-2.7.6). |
| `head_changes` | jsonb | | Danh sách dạng `[{departmentId, employeeId \| null}]` chỉ định trưởng đơn vị mới cho các đơn vị mà nhân sự này rời đi (AC-2.7.5). |
| `created_by` | uuid | ref → `employee.employee.id` | Nhân sự HR tạo quyết định. |
| `created_at` | timestamptz | NN, mặc định `now()` | Thời điểm tạo bản ghi. |
| `applied_at` | timestamptz | | Thời điểm quyết định được áp dụng chính thức vào hồ sơ. |

Index: `ux_assignment_active (employee_id) WHERE status = 'ACTIVE'` và `ux_assignment_scheduled (employee_id) WHERE status =
'SCHEDULED'` (mỗi người một dòng đang hiệu lực, một điều chuyển chờ); `ix_assignment_due (status, effective_from)` cho job;
`ix_assignment_employee (employee_id, effective_from DESC)` cho quá trình công tác.

## 7. Schema `leave` – nghỉ phép và outbox

```mermaid
erDiagram
  leave_type ||--o{ leave_balance : "leave_type_id"
  leave_type ||--o{ leave_request : "leave_type_id"
  leave_request ||--o{ leave_request_history : "request_id"
  leave_type {
    uuid id PK
    varchar code UK
    varchar name
    numeric max_days_per_year
  }
  leave_balance {
    uuid employee_id PK "ref employee.employee"
    uuid leave_type_id PK,FK
    smallint year PK
    numeric entitled
    numeric used
    numeric pending
  }
  leave_request {
    uuid id PK
    uuid employee_id "ref employee.employee"
    uuid leave_type_id FK
    date start_date
    date end_date
    varchar half_day "AM | PM"
    numeric days
    varchar reason
    varchar status
    uuid approver_id "ref employee.employee"
    int version
    varchar idempotency_key
    timestamptz created_at
    timestamptz updated_at
  }
  leave_request_history {
    bigint id PK
    uuid request_id FK
    varchar from_status
    varchar to_status
    uuid actor_id "ref employee.employee"
    varchar comment
    timestamptz at
  }
  holiday {
    date holiday_date PK
    varchar name
  }
  outbox {
    bigint id PK
    varchar event_type
    uuid aggregate_id "ref leave_request.id"
    jsonb payload
    timestamptz created_at
    timestamptz published_at
    int attempts
    varchar last_error
    varchar trace_context
  }
```

> **Đã có migration `1732500000000-LeaveRules` (21/11/2026, `feat/leave-uc3-uc4`), theo thiết kế 18/11:** UC3, UC4 thêm `leave.leave_request_allocation` (số ngày của đơn theo từng
> năm), đổi số dư sang `numeric(5,2)`, thêm `carried_in` (phép năm chuyển từ năm trước, chốt 21/11), thêm `quota_kind` cho loại phép, `event_date`, `requires_hr_approval`, trạng thái
> `PENDING_HR`, các cột đề nghị hủy và nhắc đơn cho `leave_request`, cột `action` cho lịch sử, `kind` cho ngày lễ. Bảng đủ ở
> [UC3 spec mục 13.6](../features/UC3-create-leave-request/spec.md#136-thiết-kế-dữ-liệu-chung-uc3-uc4), mỗi cột ghi nhánh code
> sẽ thêm nó. Khi migration được merge thì cần cập nhật các bảng dưới và sơ đồ.

### `leave.leave_type`

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh loại phép. |
| `code` | varchar(20) | NN, UQ | Mã loại phép (xem danh mục tại [leave-types-holidays](../business/leave-types-holidays.md)). |
| `name` | varchar(100) | NN | Tên hiển thị của loại phép. |
| `max_days_per_year` | numeric(5,1) | NN, CHECK `>= 0` | Số ngày phép tối đa được hưởng mỗi năm. |

### `leave.leave_balance`

Mỗi nhân viên có một dòng riêng cho từng loại phép trong mỗi năm.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `employee_id` | uuid | PK (1/3), ref → `employee.employee.id` | Tham chiếu đến nhân viên. |
| `leave_type_id` | uuid | PK (2/3), FK → `leave.leave_type.id` | Tham chiếu đến loại phép. |
| `year` | smallint | PK (3/3) | Năm áp dụng số dư phép. |
| `entitled` | numeric(5,1) | NN, mặc định 0 | Tổng số ngày phép được hưởng trong năm. |
| `used` | numeric(5,1) | NN, mặc định 0 | Số ngày đã sử dụng (tính cho các đơn đã được duyệt). |
| `pending` | numeric(5,1) | NN, mặc định 0 | Số ngày đang tạm giữ cho các đơn ở trạng thái `SUBMITTED`. |

Ràng buộc CHECK `used >= 0 AND pending >= 0 AND used + pending <= entitled` đảm bảo hệ thống không bao giờ cho phép xin nghỉ vượt quá số dư, kể cả khi có hai request chạy song song.

### `leave.leave_request`

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh của đơn nghỉ phép. |
| `employee_id` | uuid | NN, ref → `employee.employee.id` | Nhân viên tạo đơn xin nghỉ. |
| `leave_type_id` | uuid | NN, FK → `leave.leave_type.id` | Loại phép xin nghỉ. |
| `start_date`, `end_date` | date | NN, CHECK `end_date >= start_date` | Ngày bắt đầu và ngày kết thúc kỳ nghỉ. |
| `half_day` | varchar(2) | CHECK `AM`, `PM`; CHECK `ck_leave_request_half_day_single`: chỉ cho phép khi `start_date = end_date` | Chỉ định nghỉ nửa ngày (BR-04); mang giá trị `NULL` nếu nghỉ cả ngày. |
| `days` | numeric(5,1) | NN, CHECK `> 0` | Tổng số ngày bị trừ phép, đã tự động loại trừ ngày cuối tuần và ngày lễ (BR-03). |
| `reason` | varchar(500) | | Lý do xin nghỉ phép. |
| `status` | varchar(20) | NN, CHECK `SUBMITTED`, `APPROVED`, `REJECTED`, `COMPLETED`, `CANCELLED` | Trạng thái hiện tại của đơn theo state machine (`leave-state-machine.ts`). |
| `approver_id` | uuid | ref → `employee.employee.id` | Người đã ra quyết định duyệt/từ chối; mang giá trị `NULL` khi đơn đang chờ duyệt hoặc nhân viên chưa có người duyệt hợp lệ (BR-06). |
| `version` | integer | NN, mặc định 1 | Phục vụ optimistic locking: nếu hai người cùng duyệt một lúc, người thao tác sau sẽ nhận lỗi 409. |
| `idempotency_key` | varchar(100) | NN; UQ `(employee_id, idempotency_key)` | Khóa chống trùng từ header `Idempotency-Key`, đảm bảo bấm gửi hai lần chỉ tạo duy nhất một đơn. |
| `created_at`, `updated_at` | timestamptz | NN, mặc định `now()` | Thời điểm tạo và cập nhật đơn gần nhất. |

Index: `ix_leave_request_employee (employee_id, status)` phục vụ màn hình "Đơn của tôi"; `ix_leave_request_approver (approver_id, status)` phục vụ tra cứu danh sách đơn theo người duyệt.

### `leave.leave_request_history`

Bảng lưu lại toàn bộ lịch sử chuyển đổi trạng thái của đơn nghỉ phép theo cơ chế chỉ ghi thêm.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | bigserial | PK | Mã định danh tự tăng của bản ghi lịch sử. |
| `request_id` | uuid | NN, FK → `leave.leave_request.id` | Tham chiếu đến đơn nghỉ phép. |
| `from_status` | varchar(20) | | Trạng thái trước khi chuyển (mang giá trị `NULL` ở bước tạo đơn). |
| `to_status` | varchar(20) | NN | Trạng thái mới sau khi chuyển. |
| `actor_id` | uuid | NN, ref → `employee.employee.id` | Người thực hiện thao tác. |
| `comment` | varchar(500) | | Ghi chú kèm theo khi duyệt hoặc từ chối. |
| `at` | timestamptz | NN, mặc định `now()` | Thời điểm thực hiện thao tác. |

### `leave.holiday`

Bảng lưu trữ danh sách các ngày nghỉ lễ được miễn trừ khi tính số ngày phép (BR-03). Migration `LeaveWorkflow` đã nạp sẵn 13 ngày lễ cho năm 2026.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `holiday_date` | date | PK | Ngày nghỉ lễ. |
| `name` | varchar(100) | NN | Tên gọi của ngày lễ. |

### `leave.outbox`

Bảng cài đặt mẫu transactional outbox: các event được ghi trong **cùng transaction** với thao tác nghiệp vụ, sau đó publisher sẽ đọc các dòng chưa gửi để đẩy lên RabbitMQ (hoặc SQS trên staging), đảm bảo không bao giờ xảy ra tình trạng đơn đã duyệt nhưng bị mất thông báo.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | bigserial | PK | Mã định danh tự tăng, đồng thời được dùng làm ID của event gửi đi (để worker chống xử lý trùng). |
| `event_type` | varchar(50) | NN | Tên loại event, ví dụ: `LeaveRequested`, `LeaveApproved`, `LeaveRejected`, `LeaveCancelled`, `LeaveCompleted`. |
| `aggregate_id` | uuid | NN, ref → `leave.leave_request.id` | ID của đối tượng (đơn nghỉ phép) phát sinh event. |
| `payload` | jsonb | NN | Nội dung chi tiết của event (`leave-events.ts`). |
| `created_at` | timestamptz | NN, mặc định `now()` | Thời điểm ghi nhận event vào outbox. |
| `published_at` | timestamptz | | Thời điểm đẩy thành công lên queue; giá trị `NULL` nghĩa là chưa được gửi. |
| `attempts` | integer | NN, mặc định 0 | Số lần đã thử đẩy event lên queue. |
| `last_error` | varchar(500) | | Thông báo lỗi của lần gửi thất bại gần nhất. |
| `trace_context` | varchar(64) | | Chuỗi W3C `traceparent` của request đã tạo event ([ADR-15](adr/ADR-15-service-extraction.md) bước 4), được ghi qua `writeOutbox`; mang giá trị `NULL` nếu chưa bật tracing. |

Index một phần: `ix_leave_outbox_unpublished (id) WHERE published_at IS NULL` – publisher chỉ quét dòng chưa gửi, bảng
lớn dần cũng không chậm.

## 8. Schema `notification`, `audit`, `document`

### `notification.processed_event`

Bảng ghi event đã xử lý để bỏ qua bản trùng (hàng đợi giao **ít nhất một lần**). Các bên ghi vào bảng gồm:

- Notification service (user `notification_svc`, chỉ có quyền trên schema này): id event, `<id>#<nhóm>` cho từng nhóm người nhận
  đã gửi, dòng `ProfileHrDigest` (`profile-digest-<khoảng>`) khi gửi email gộp cho HR (AC-1.9.13).
- Worker của backend (user chính): id event tài khoản đã đồng bộ sang IdP, mốc ngày của job (`LeaveJob`).

Chỉ mục `ix_processed_event_type_at (event_type, processed_at)` cho câu tìm email gộp gần nhất.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `event_id` | varchar(100) | PK | Giá trị `leave.outbox.id` được lưu dưới dạng chuỗi. |
| `event_type` | varchar(50) | NN | Tên loại event đã xử lý. |
| `processed_at` | timestamptz | NN, mặc định `now()` | Thời điểm hoàn tất xử lý. |

### `audit.audit_log`

```mermaid
erDiagram
  audit_log {
    bigint id PK
    uuid actor_id "ref employee.employee"
    varchar action
    varchar entity_type
    varchar entity_id
    jsonb changed_fields
    varchar ip
    varchar trace_id
    timestamptz at
  }
```

Bảng là append-only ([ADR-09](adr/ADR-09-append-only-audit.md)): trigger `trg_audit_append_only` (theo dòng) gọi hàm `audit.forbid_change()` và báo lỗi với mọi
`UPDATE`/`DELETE`; trigger `trg_audit_no_truncate` (theo câu lệnh, migration `ExceptionGuards`, UC7 E10) chặn `TRUNCATE`. Chủ
bảng vẫn tắt được trigger (seed `--reset` ở dev làm vậy trong giao dịch); tách quyền database là NFR-5.14.
Audit được ghi trong cùng transaction với thao tác nghiệp vụ (`AuditService.record(entry, manager)`).

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | bigserial | PK | Mã định danh tự tăng của bản ghi audit. |
| `actor_id` | uuid | ref → `employee.employee.id` | Người thực hiện hành động; mang giá trị `NULL` đối với các tác vụ tự động của hệ thống. |
| `action` | varchar(50) | NN | Mã hành động, ví dụ: `CREATE`, `UPDATE`, `VIEW_SENSITIVE`, `TRANSFER`, `LEAVE_SUBMIT`, `DOCUMENT_PUBLISH`, `ROLE_GRANT`. Xem danh sách đầy đủ tại [UC7 spec mục 2](../features/UC7-audit-log/spec.md#2-tác-nhân-và-quyền). |
| `entity_type` | varchar(50) | NN | Loại đối tượng bị tác động: `employee`, `department`, `position`, `leave_request`, `leave_balance` (`entity_id` là ID nhân viên), `holiday` (`entity_id` là ngày), `approval_delegation`, `document`, `user_account`, `role_assignment`. |
| `entity_id` | varchar(64) | NN | ID của đối tượng bị tác động (lưu dạng chuỗi để hỗ trợ cả UUID lẫn số nguyên). |
| `changed_fields` | jsonb | | Chi tiết các trường đã thay đổi; riêng đối với trường nhạy cảm thì chỉ ghi tên trường chứ không ghi giá trị. |
| `ip` | varchar(64) | | Địa chỉ IP của client gửi request. |
| `trace_id` | varchar(64) | | Trùng khớp với `traceId` trong log và response lỗi để phục vụ truy vết một request (mang giá trị `NULL` đối với job và worker). |
| `at` | timestamptz | NN, mặc định `now()` | Thời điểm phát sinh sự kiện audit. |

Index: `ix_audit_entity (entity_type, entity_id, at)` – lịch sử một đối tượng; `ix_audit_actor (actor_id, at)` – việc một
người đã làm. `ix_audit_at` BRIN `(at)` – tra cứu chỉ theo khoảng thời gian (migration `AuditTimeIndex`, UC7 D2). Bản ghi được lưu 5 năm
(BR-13); worker `identity-sync` và lệnh `grant-admin` ghi bằng SQL thẳng.

### Schema `document` – kho tài liệu HR (UC5)

```mermaid
erDiagram
  document ||--o{ document_scope : "document_id"
  document ||--o{ document_version : "document_id"
  document {
    uuid id PK
    varchar title
    varchar type "POLICY | PROCESS | GUIDE | FORM | NOTICE"
    boolean scope_all
    boolean hidden
    uuid created_by "ref employee.employee"
    timestamptz created_at
    timestamptz updated_at
    int version
  }
  document_scope {
    uuid document_id PK,FK
    varchar kind PK "DEPARTMENT | ROLE"
    varchar value PK "id phòng ban hoặc tên role"
  }
  document_version {
    uuid id PK
    uuid document_id FK
    int version_no
    varchar status "PENDING | READY | REJECTED"
    varchar object_key
    varchar file_name
    varchar content_type
    int size_bytes
    uuid uploaded_by "ref employee.employee"
    timestamptz created_at
    timestamptz ready_at
  }
```

Quy tắc nghiệp vụ nằm ở [document-rules](../business/document-rules.md).

**`document.document`** – lưu trữ metadata của tài liệu.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh duy nhất của tài liệu. |
| `title` | varchar(200) | NN | Tiêu đề tài liệu. |
| `type` | varchar(20) | NN, CHECK `POLICY`, `PROCESS`, `GUIDE`, `FORM`, `NOTICE` | Phân loại tài liệu. |
| `scope_all` | boolean | NN, mặc định false | Nếu là `true`, toàn bộ nhân viên công ty đều có quyền xem. |
| `hidden` | boolean | NN, mặc định false | Đánh dấu ẩn tài liệu thay vì xóa cứng. |
| `created_by` | uuid | ref → `employee.employee.id` | Người tạo tài liệu. |
| `created_at`, `updated_at` | timestamptz | NN, mặc định `now()` | Thời điểm tạo và cập nhật gần nhất. |
| `version` | integer | NN, mặc định 1 | Phục vụ optimistic locking cho metadata (khác với `version_no` của file đính kèm). |

**`document.document_scope`** – quy định phạm vi được phép xem tài liệu theo cơ chế cộng dồn (DR-02).

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `document_id` | uuid | PK (1/3), FK → `document.document.id` `ON DELETE CASCADE` | Tham chiếu đến tài liệu. |
| `kind` | varchar(12) | PK (2/3), CHECK `DEPARTMENT`, `ROLE` | Loại đối tượng được cấp quyền xem (theo phòng ban hoặc theo vai trò). |
| `value` | varchar(64) | PK (3/3) | Nếu `kind = DEPARTMENT` thì lưu ID của `org.department` dạng chuỗi; nếu `kind = ROLE` thì lưu tên vai trò. |

Index: `ix_document_scope_value (kind, value)` hỗ trợ lọc nhanh danh sách tài liệu người dùng được phép xem theo phòng ban hoặc vai trò.

**`document.document_version`** – mỗi lần tải file lên sẽ tạo một phiên bản mới chứ không ghi đè file cũ (DR-04). File vật lý nằm trên object storage (MinIO/S3Mock ở local, S3 trên staging), còn bảng này chỉ lưu `object_key`.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK, mặc định `gen_random_uuid()` | Mã định danh của phiên bản file. |
| `document_id` | uuid | NN, FK → `document.document.id` `ON DELETE CASCADE` | Tham chiếu đến tài liệu cha. |
| `version_no` | integer | NN; UQ `(document_id, version_no)` | Số thứ tự phiên bản tăng dần (`1, 2, 3…`). |
| `status` | varchar(10) | NN, mặc định `PENDING`, CHECK `PENDING`, `READY`, `REJECTED` | `PENDING` là trạng thái vừa cấp URL upload nhưng chưa xác nhận hoàn tất tải file. |
| `object_key` | varchar(300) | NN | Khóa định danh của object trong bucket. |
| `file_name` | varchar(255) | NN | Tên file gốc khi tải lên. |
| `content_type` | varchar(100) | NN | Kiểu MIME của file. |
| `size_bytes` | integer | NN | Dung lượng file tính bằng byte. |
| `uploaded_by` | uuid | ref → `employee.employee.id` | Người tải phiên bản này lên. |
| `created_at` | timestamptz | NN, mặc định `now()` | Thời điểm tạo phiên bản. |
| `ready_at` | timestamptz | | Thời điểm phiên bản chuyển sang trạng thái `READY`. |

### Schema `assistant` – index của trợ lý chính sách (UC6)

Schema này thuộc assistant service ([ADR-15](adr/ADR-15-service-extraction.md), [ADR-16](adr/ADR-16-policy-assistant.md)); backend không đọc, ghi. Migration nằm ở backend vì chỉ user migration tạo được
extension và role. Service kết nối bằng role `assistant_svc` (tạo `NOLOGIN`, staging đặt mật khẩu ngoài migration), chỉ có
`SELECT, INSERT, UPDATE, DELETE` trên bảng của schema này (cả bảng tạo sau, nhờ `ALTER DEFAULT PRIVILEGES`; chỉ đúng khi migration luôn chạy bằng cùng một user, xem UC6 deploy bước 1). Dữ liệu được ghi theo event tài liệu (UC5 spec 13.2) và dựng lại được bằng
`npm run assistant:sync` ở backend.

**`assistant.document`** – bản sao metadata và phạm vi xem của tài liệu UC5, được cập nhật ghi đè dựa trên event.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | uuid | PK | Trùng khớp với `document.document.id` (không đặt FK do khác chủ sở hữu schema). |
| `title`, `type` | text, varchar(20) | NN | Tiêu đề và phân loại tài liệu. |
| `version_id`, `version_no` | uuid, int | | Phiên bản `READY` đang được đánh chỉ mục; các event thuộc phiên bản nhỏ hơn sẽ bị bỏ qua. |
| `hidden` | boolean | NN | Nếu là `true`, trợ lý sẽ không sử dụng tài liệu này để trả lời câu hỏi. |
| `scope_all`, `scope_department_ids`, `scope_roles` | boolean, uuid[], text[] | NN | Lưu trữ phạm vi được phép xem của tài liệu (DR-06). |
| `index_status` | varchar(10) | CHECK `PENDING`, `INDEXED`, `FAILED` | Trạng thái đánh chỉ mục; `FAILED` khi file không thể trích xuất văn bản. |
| `meta_event_id` | bigint | NN, mặc định 0 | ID outbox của event gần nhất đã cập nhật tiêu đề, loại hoặc phạm vi; các event có ID nhỏ hơn sẽ không ghi đè. |
| `visibility_event_id` | bigint | NN, mặc định 0 | ID outbox của event gần nhất đã cập nhật trạng thái `hidden`. |
| `updated_at` | timestamptz | NN | Thời điểm cập nhật bản ghi gần nhất. |

**`assistant.chunk`** – lưu các đoạn văn bản được chia nhỏ từ phiên bản tài liệu đang đánh chỉ mục (độ dài khoảng 1.500 ký tự, đảm bảo không cắt ngang ranh giới mục hoặc điều).

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | bigserial | PK | Mã định danh tự tăng của đoạn văn bản. |
| `document_id` | uuid | NN, FK → `assistant.document` `ON DELETE CASCADE`; UQ `(document_id, ord)` | Tham chiếu đến tài liệu cha trong schema `assistant`. |
| `version_id` | uuid | NN | ID của phiên bản tài liệu tương ứng. |
| `ord` | int | NN | Số thứ tự của đoạn văn bản trong tài liệu. |
| `heading` | text | NN | Tên mục, điều hoặc số trang, dùng để hiển thị trích dẫn nguồn. |
| `content` | text | NN | Nội dung văn bản thuần của đoạn. |
| `tsv` | tsvector | NN, GIN `ix_chunk_tsv` | Vector tìm kiếm full-text được tính sẵn lúc ghi bằng biểu thức `to_tsvector('simple', unaccent(heading ‖ ' ' ‖ content))`. |

**`assistant.chunk_embedding`** – lưu vector embedding theo từng model; cột `vector` không cố định số chiều để có thể đổi model mà không cần sửa cấu trúc cột.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `chunk_id` | bigint | PK `(chunk_id, model)`, FK → `assistant.chunk` `ON DELETE CASCADE` | Tham chiếu đến đoạn văn bản tương ứng. |
| `model` | varchar(64) | | ID của mô hình embedding (ví dụ: `embeddinggemma-300m`). |
| `embedding` | vector | NN | Vector embedding đã được chuẩn hóa độ dài về 1. |

Mỗi model được tạo một chỉ mục HNSW một phần (partial index) trên biểu thức ép kiểu, ví dụ:
`ix_chunk_embedding_gemma USING hnsw ((embedding::vector(768)) vector_cosine_ops) WHERE model = 'embeddinggemma-300m'`.
Câu truy vấn tìm kiếm bắt buộc phải viết đúng biểu thức ép kiểu và điều kiện lọc này thì PostgreSQL mới sử dụng được chỉ mục.

**`assistant.processed_event`** – gồm các cột `event_id` (PK), `event_type`, `processed_at`: dùng để chống xử lý trùng lặp (do queue giao theo cơ chế ít nhất một lần).

**`assistant.llm_config`** – lưu cấu hình nhà cung cấp AI đang sử dụng do ADMIN thiết lập tại trang `/admin/assistant` (UC6 FR-6.4). Bảng này chỉ chứa duy nhất một dòng.

| Cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Ghi chú |
|---|---|---|---|
| `id` | smallint | PK, CHECK `id = 1` | Khóa chính cố định bằng `1` để đảm bảo chỉ có 1 cấu hình. |
| `provider`, `model` | varchar(30), varchar(100) | NN | `id` của nhà cung cấp trong registry (`services/assistant/src/llm/providers.ts`) và tên model do ADMIN lựa chọn. |
| `base_url` | text | | Dự phòng cho các nhà cung cấp tương thích chuẩn OpenAI tự host; hiện tại luôn là `NULL` (dùng URL mặc định từ registry). |
| `api_key_ciphertext` | text | NN | Chuỗi mã hóa dạng `v1:` + base64(iv, tag, bản mã) dùng thuật toán AES-256-GCM với khóa `ASSISTANT_CONFIG_KEY` và AAD là `provider` ([ADR-08](adr/ADR-08-field-encryption.md)). |
| `api_key_last4` | varchar(4) | NN | Lưu 4 ký tự cuối của API key để hiển thị trên giao diện dạng `••••abcd` (AC-6.4.4). |
| `enabled` | boolean | NN | Trạng thái bật/tắt AI; nếu tắt, nhân viên chỉ nhận được danh sách tài liệu liên quan (AC-6.4.7). |
| `version` | int | NN | Tăng lên sau mỗi lần lưu; nếu gửi kèm `version` cũ sẽ trả về lỗi 409. |
| `updated_by` | uuid | | Lưu `employee.employee.id` của ADMIN thực hiện cập nhật (không đặt FK). |
| `updated_at` | timestamptz | NN | Thời điểm cập nhật cấu hình gần nhất. |

## 9. Tham chiếu logic chéo schema

Vì không có foreign key, **service của module sở hữu cột** phải kiểm tra đối tượng tồn tại (qua service được `exports` của
module kia), và việc xóa/đổi ở module kia không tự lan sang. Hiện hệ thống không xóa cứng nhân viên hay phòng ban (nhân viên
nghỉ việc chuyển `TERMINATED`), nên không phát sinh tham chiếu treo.

| Cột tham chiếu | Bảng đích | Ghi chú & Cơ chế kiểm soát |
|---|---|---|
| `iam.user_account.employee_id` | `employee.employee.id` | Tự động ánh xạ theo email khi người dùng đăng nhập. Riêng module Employee ghi trực tiếp vào `iam.user_account` bằng SQL trong giao dịch lưu hồ sơ (`employee/account-events.ts`: tạo dòng `PENDING` khi tạo hồ sơ và cập nhật `email` khi đổi email công ty) do Identity đã phụ thuộc vào Employee. |
| `iam.role_assignment.scope_department_id` | `org.department.id` | Dự phòng, hiện chưa sử dụng. |
| `org.department.head_employee_id` | `employee.employee.id` | Kiểm tra nhân sự đang làm việc và thuộc đúng đơn vị hoặc đơn vị cha (`assertRoleHolders`). |
| `org.department_deputy.employee_id`, `created_by` | `employee.employee.id` | Kiểm tra tương tự trưởng đơn vị; tự động gỡ bỏ vai trò khi nhân sự nghỉ việc hoặc điều chuyển. |
| `employee.employment_assignment.department_id`, `position_id` | `org.department.id`, `org.position.id` | Kiểm tra hợp lệ qua `OrganizationService` khi tạo quyết định điều chuyển; job chạy ngầm sẽ kiểm tra lại trạng thái đơn vị tại thời điểm áp dụng. |
| `employee.employee.department_id` | `org.department.id` | Kiểm tra tính hợp lệ thông qua `OrganizationService`. |
| `employee.employee.position_id` | `org.position.id` | Kiểm tra tính hợp lệ thông qua `OrganizationService`. |
| `leave.leave_balance.employee_id` | `employee.employee.id` | Tham chiếu tới nhân viên sở hữu số dư phép. |
| `leave.leave_request.employee_id`, `approver_id` | `employee.employee.id` | Tham chiếu tới người xin nghỉ và người phê duyệt. |
| `leave.leave_request_history.actor_id` | `employee.employee.id` | Tham chiếu tới người thực hiện chuyển trạng thái đơn. |
| `notification.processed_event.event_id` | `leave.outbox.id` | Lưu dưới dạng chuỗi ký tự. |
| `audit.audit_log.actor_id` | `employee.employee.id` | Tham chiếu tới người thực hiện thao tác. |
| `audit.audit_log.entity_id` | Bảng tương ứng theo `entity_type` | Tham chiếu đa hình. Mọi thao tác trên mục hồ sơ, yêu cầu cập nhật hay file hồ sơ đều ghi `entity_type = employee` và `entity_id` là ID hồ sơ; các thông tin chi tiết về mục, mã dòng, mã yêu cầu hoặc mã file được lưu trong `changed_fields`. |
| `employee.profile_item.created_by`, `updated_by`; `profile_change_request.submitted_by`, `reviewed_by`; `profile_file.uploaded_by` | `employee.employee.id` | Dù nằm trong cùng schema nhưng không khai báo FK (vì người thao tác có thể là nhân sự HR chưa có hồ sơ nhân viên). |
| `leave.outbox.aggregate_id` (đối với event `Profile*`, `BankAccountChanged`) | `employee.profile_change_request.id` | Xem chi tiết tại mục 9 bên dưới và tài liệu hợp đồng event. |
| `iam.rate_limit_counter.key` | `iam.user_account.id` | Được ghép vào bên trong chuỗi khóa. |
| `document.document.created_by`, `document_version.uploaded_by` | `employee.employee.id` | Tham chiếu tới người tạo tài liệu và người tải phiên bản file lên. |
| `document.document_scope.value` (khi `kind = DEPARTMENT`) | `org.department.id` | Lưu dưới dạng chuỗi ký tự. |

**Các trường hợp đọc/ghi chéo schema bằng SQL trực tiếp** (đây là những ngoại lệ có chủ đích so với quy ước CONVENTIONS mục 1, được liệt kê lại để làm căn cứ chỉnh sửa khi tách service):

| Vị trí trong mã nguồn | Thao tác | Bảng truy cập | Lý do thực hiện |
|---|---|---|---|
| `OrganizationService` (`assertRoleHolders`, `deputiesOf`, `headsOf`, `memberCounts`, `positionViews`, ngừng hoạt động đơn vị) | Đọc | `employee.employee` (`status`, `department_id`, `position_id`, `full_name`) | Kiểm tra trưởng/phó đơn vị đang làm việc và thuộc đúng đơn vị (AC-2.9.1), đếm số lượng nhân sự của đơn vị (AC-2.10.1) và người giữ chức danh. Do Employee đã phụ thuộc vào Organization nên không thể gọi ngược lại service. |
| `TransferService.apply` | Đọc | `org.department.status` | Job cần kiểm tra đơn vị đích còn đang hoạt động ngay bên trong transaction áp dụng điều chuyển mà không đi qua lớp cache (AC-2.7.8). |
| `ProfileChangeService.computed` (`long-leaves`) | Đọc | `leave.leave_request`, `leave.leave_type` | Tính toán các kỳ nghỉ dài ngày (AC-1.13.3); do Leave phụ thuộc Employee nên không gọi ngược lại được. |
| `ProfileChangeService` (outbox) | Ghi | `leave.outbox` | Tận dụng bảng outbox và publisher dùng chung để gửi event email yêu cầu cập nhật hồ sơ. **Nợ kỹ thuật:** quy tắc 3 của [hợp đồng event](event-contract.md#6-quy-tắc-khi-đổi-hợp-đồng) yêu cầu tách sang `employee.outbox` riêng. |
| `RoleAdminService` (`list`, `grant`, `revoke`) | Đọc | `employee.employee` (`full_name`, `status`, `department_id`), `org.department.name` | Trang Phân quyền cần hiển thị tên và đơn vị (mức danh bạ), chặn cấp quyền cho người đã nghỉ việc (UC8 E13) và đếm số ADMIN đang hoạt động (E12). Dù Identity đã phụ thuộc Employee nhưng cần lọc và phân trang trong cùng một câu SQL. |
| `RoleAdminService`, `grant-admin.ts` | Ghi | `leave.outbox` | Ghi các event `RoleGranted`, `RoleRevoked` (cùng khoản nợ kỹ thuật như dòng outbox ở trên). |
| `LeaveBalanceService.employeeFacts`, `LeaveService.facts`, `LeaveJobsService` | Đọc | `employee.employee` (`hire_date`, `status`, `manager_id`, `updated_at`), `employee.employment_assignment.effective_to` | Phục vụ tính phép năm (BR-01), xác định quản lý tại thời điểm xử lý (BR-05) và chạy job hủy đơn của nhân viên đã nghỉ việc (UC3 AC-3.1.7) mà không phụ thuộc vào event `EmployeeTerminated` của UC8. |
| `TransferService.terminationImpact` | Đọc | `leave.leave_request` | Hộp thoại xác nhận nghỉ việc cần hiển thị số lượng đơn nghỉ phép sẽ bị hủy (UC3 AC-3.1.7); do Leave phụ thuộc Employee nên không gọi ngược service. |
| `NotificationRecipients` (Leave, trong outbox publisher) | Đọc | `leave.approval_delegation`, `iam.user_account`, `iam.role_assignment`, `employee.employee.status` | Đính kèm sẵn danh sách email người nhận vào event ([ADR-15](adr/ADR-15-service-extraction.md) bước 1), gồm người duyệt thay đang hiệu lực và nhóm HR đang làm việc, giúp notification service không phải đọc schema nào ngoài `notification`. |

## 10. Ràng buộc nghiệp vụ ở database

| Ràng buộc | Bảng áp dụng | Mục đích bảo vệ |
|---|---|---|
| `used + pending <= entitled + carried_in`, các số hạng `>= 0` (`ck_leave_balance_amounts`) | `leave.leave_balance` | Ngăn chặn xin hoặc duyệt vượt quá số dư phép, kể cả khi mã nguồn có lỗi hoặc có nhiều request chạy song song (BR-01, chuyển phép AC-3.1.8). |
| `ux_leave_request_event (employee_id, leave_type_id, event_date)` (có điều kiện) | `leave.leave_request` | Đảm bảo mỗi sự kiện chỉ được tạo một đơn nghỉ phép còn hiệu lực (AC-3.2.6). |
| `end_date >= start_date`, `days > 0` | `leave.leave_request` | Đảm bảo khoảng thời gian nghỉ của đơn luôn hợp lệ. |
| `half_day` chỉ áp dụng khi nghỉ một ngày | `leave.leave_request` | Ngăn chặn áp dụng chế độ nghỉ nửa ngày cho các đơn kéo dài nhiều ngày. |
| UQ `(employee_id, idempotency_key)` | `leave.leave_request` | Đảm bảo gửi trùng request không tạo ra hai đơn nghỉ phép giống nhau. |
| `manager_id <> id` | `employee.employee` | Ngăn chặn trường hợp nhân viên tự trỏ làm quản lý trực tiếp của chính mình. |
| UQ một phần `ux_department_company`, CHECK `ck_department_company_root` | `org.department` | Đảm bảo toàn hệ thống chỉ có đúng một Công ty và Công ty là nút gốc duy nhất của cây tổ chức ([ADR-14](adr/ADR-14-org-unit-types.md)). |
| UQ một phần `ux_assignment_active`, `ux_assignment_scheduled` | `employee.employment_assignment` | Đảm bảo mỗi nhân viên chỉ có một bản ghi đang hiệu lực và tối đa một quyết định điều chuyển đang chờ áp dụng. |
| CHECK `effective_to >= effective_from - 1`, CHECK `reason`, `status` | `employee.employment_assignment` | Đảm bảo quá trình công tác không bị ghi nhận khoảng ngày âm và chỉ nhận các giá trị hợp lệ. |
| Trigger `trg_audit_append_only`, `trg_audit_no_truncate` | `audit.audit_log` | Ngăn chặn mọi hành vi sửa, xóa hoặc `TRUNCATE` dữ liệu audit log. |
| UQ `(document_id, version_no)` | `document.document_version` | Đảm bảo không có hai file bị trùng số thứ tự phiên bản trong cùng một tài liệu. |
| UQ một phần `uq_profile_change_pending_place`, `uq_profile_change_pending_main` | `employee.profile_change_request` | Đảm bảo tại một thời điểm, mỗi trường hoặc mỗi dòng mục hồ sơ chỉ có tối đa một yêu cầu cập nhật đang chờ duyệt. |
| UQ `(submitted_by, idempotency_key)` | `employee.profile_change_request` | Ngăn chặn tạo trùng hai yêu cầu cập nhật khi gửi lại cùng một thao tác. |
| UQ một phần `(employee_id, section, sha256) WHERE status = 'READY'` | `employee.profile_file` | Ngăn chặn lưu trữ hai file có nội dung giống hệt nhau trong cùng một mục hồ sơ. |
| `size_bytes > 0`, CHECK `status` | `employee.profile_file` | Đảm bảo dung lượng file luôn dương và trạng thái file nằm trong danh sách cho phép. |

## 11. Lịch sử migration

| Migration | Tuần | Nội dung thay đổi chính |
|---|---|---|
| `1729900000000-InitSchemas` | 7 | Cài đặt extension `pgcrypto`, `pg_trgm`; khởi tạo 5 schema (`iam`, `org`, `employee`, `leave`, `audit`) cùng 11 bảng và trigger append-only cho audit. |
| `1730200000000-LeaveWorkflow` | 8 | Thêm bảng `leave.holiday` kèm dữ liệu ngày lễ năm 2026; bổ sung cột `leave_request.half_day` và cho phép `approver_id` nhận giá trị NULL. |
| `1730400000000-LeaveOutbox` | 8 | Tạo bảng `leave.outbox` kèm index một phần; khởi tạo schema `notification` và bảng `processed_event`. |
| `1731300000000-Documents` | 10 | Khởi tạo schema `document` gồm 3 bảng: `document`, `document_scope` và `document_version`. |
| `1731700000000-RateLimitCounter` | 11 | Tạo bảng `iam.rate_limit_counter` phục vụ đếm giới hạn tần suất theo ngày (#85). |
| `1731800000000-ProfileChangeRequests` | 11 | Tạo bảng `employee.profile_item` và `employee.profile_change_request` (#86). |
| `1731900000000-ProfileFiles` | 11 | Tạo bảng `employee.profile_file` và bổ sung cột `employee.avatar_file_id` (#87). |
| `1732000000000-OrgUnitTypes` | 11 | Bổ sung `unit_type`, `status`, ràng buộc CHECK và index duy nhất một Công ty cho `org.department`; điền loại đơn vị cho dữ liệu cũ (`feat/org-unit-types`). |
| `1732100000000-OrgUnitRoles` | 11 | Bổ sung `org.department.head_acting`, bảng `org.department_deputy`, cùng `org.position.active` và `is_system` (`feat/department-admin-ui`). |
| `1732200000000-EmploymentAssignment` | 11 | Tạo bảng `employee.employment_assignment`; khởi tạo sẵn một dòng `HIRE` cho mỗi nhân viên hiện có (`feat/employee-transfer`). |
| `1732300000000-RoleAssignmentAudit` | 11 | Bổ sung các cột `granted_by`, `granted_at`, `reason` cho `iam.role_assignment` (UC8 `feat/uc8-role-admin`). |
| `1732400000000-AccountLifecycle` | 11 | Bổ sung các cột theo dõi trạng thái tài khoản trên IdP cho `iam.user_account` (UC8 `feat/uc8-account-lifecycle`). |
| `1732500000000-LeaveRules` | 11 | Phân loại phép theo `quota_kind`, seed các loại phép mới, đổi số dư sang số thập phân, bổ sung phân bổ theo năm, trạng thái `PENDING_HR`, luồng đề nghị hủy, phân loại ngày lễ và người duyệt thay (UC3, UC4 `feat/leave-uc3-uc4`). |
| `1732600000000-AuditTimeIndex` | 12 | Tạo chỉ mục BRIN `audit.ix_audit_at (at)` để tăng tốc tra cứu theo thời gian (UC7 D2, `feat/audit-ui`). |
| `1732700000000-AssistantSchema` | 12 | Cài đặt extension `vector`, `unaccent`; tạo schema `assistant` (4 bảng), chỉ mục HNSW cho EmbeddingGemma và role `assistant_svc` (UC6 `feat/assistant-service`). |
| `1732750000000-AssistantEventOrder` | 12 | Bổ sung `assistant.document.meta_event_id`, `visibility_event_id` để đảm bảo thứ tự event và cấp quyền mặc định trên schema `assistant` cho `assistant_svc`. |
| `1732800000000-AssistantLlmConfig` | 12 | Tạo bảng `assistant.llm_config` lưu cấu hình nhà cung cấp AI và khóa API đã mã hóa (UC6 FR-6.4, `feat/assistant-config`). |
| `1733000000000-NotificationServiceRole` | 12 | Tạo role `notification_svc` (NOLOGIN) chỉ có quyền trên schema `notification` (bao gồm cả bảng tạo sau) và thêm chỉ mục `ix_processed_event_type_at` ([ADR-15](adr/ADR-15-service-extraction.md) bước 1, `feat/notification-service`). |
| `1733100000000-OutboxTraceContext` | 12 | Bổ sung cột `leave.outbox.trace_context` để lưu W3C `traceparent` ([ADR-15](adr/ADR-15-service-extraction.md) bước 4, `feat/tracing-otel`). |

Các lệnh gồm `npm run migration:run` (dev, ts-node), `npm run migration:run:prod` (bản build, dùng trên staging),
`npm run migration:revert` (lùi một migration). Dữ liệu mẫu được nạp bằng `npm run seed`.

**Khi viết migration mới:** người viết làm theo [CONVENTIONS mục 5](../CONVENTIONS.md#5-database-và-migration), sửa entity tương ứng, và
**cập nhật file này trong cùng PR** (bảng cột, sơ đồ, mục 11).
