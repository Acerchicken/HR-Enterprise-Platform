# Báo cáo kiểm thử tổng hợp cuối kỳ (M8)

> **Mốc:** M8 – Tuần 13 | **Người lập:** TV4 (Duy Vũ Khánh) | **Ngày tổng hợp:** 06/12/2026 | **Nhánh nền:** `dev`

## 1. Phạm vi và kết luận tổng quan

Tài liệu này tổng hợp toàn bộ kết quả kiểm thử chức năng, phân quyền – bảo mật, kiểm thử tự động (unit, integration, E2E) và đối chiếu mức độ phủ tiêu chí chấp nhận (**310 AC** từ `UC1` đến `UC8`) của hệ thống **HRHelper**. Đồng thời, báo cáo hợp nhất nội dung từ 4 nhánh kiểm thử/quy tắc trước đó (`#117`, `#122`, `#123`, `#124`) làm căn cứ nghiệm thu cuối kỳ và đóng các PR tồn đọng.

| Hạng mục kiểm thử | Tổng số | Đạt | Ghi chú trạng thái |
|---|---:|---:|---|
| Bộ kiểm thử tự động (`backend`, `assistant`, `notification`) | 57 file | 57 file | 51 unit test suites, 4 integration suites, 2 E2E suites |
| Tiêu chí chấp nhận chức năng (`AC-1.1.1` → `AC-8.7.9`) | 310 AC | 295 AC | 7 AC chờ hạ tầng AWS Staging (`infra/idp-account-lifecycle`, S3 lifecycle); 8 AC cắt giảm cuối kỳ theo `requirements.md` |
| Hiệu năng & tải ổn định ở local (`NFR-1.1` → `NFR-1.3`, `NFR-2.4`) | 4 nhóm NFR | 4 nhóm NFR | PR `#121` (`50 req/s × 15 phút`, `52.502` requests, lỗi `0,02%`) và [`audit-volume-report.md`](audit-volume-report.md) (`3,75 triệu` bản ghi) |
| Tải trên Staging & diễn tập sự cố (`M5`, `M4`) | 2 biên bản | Đang chốt | Tách riêng tại `docs/load-test-staging` và `docs/test-report-failure` |

---

## 2. Tổng hợp và hợp nhất 4 PR kiểm thử / quy tắc trước đó (`#117`, `#122`, `#123`, `#124`)

Để tránh phân mảnh tài liệu trên `dev`, toàn bộ nội dung còn hiệu lực của 4 PR cũ đã được rà soát và hợp nhất:

| PR cũ | Nhánh nguồn | Nội dung chính | Trạng thái hợp nhất vào `dev` / báo cáo này |
|---|---|---|---|
| `#117` | `docs/leave-test-cases` | 12 ca kiểm thử quy trình nghỉ phép 5 bước (`TC-01` → `TC-12`) và lịch lễ/nghỉ bù (`BR-01` → `BR-06`) | Đã hợp nhất và mở rộng thành bộ ca kiểm thử đầy đủ tại [`docs/business/leave-test-cases.md`](../business/leave-test-cases.md) |
| `#122` | `docs/security-test-cases-week11` | Ma trận kiểm thử RBAC/ABAC, kiểm soát token, rate limit, header bảo mật (`NFR-5.1` → `NFR-5.27`) | Đã hợp nhất vào [`docs/business/security-test-cases.md`](../business/security-test-cases.md) |
| `#123` | `docs/org-integrity-rules` | 5 quyết định toàn vẹn tổ chức: chặn nghỉ việc khi còn cấp dưới, vai trò `headEmployeeId`/`managerId`, che `employeeCode` trong audit, lưu audit 5 năm, hạn HR xử lý 2 ngày làm việc | Đã hợp nhất vào [`docs/business/org-integrity-rules.md`](../business/org-integrity-rules.md) |
| `#124` | `docs/test-cases-uc1` | 10 ca kiểm thử chức năng tuần 10 (`TC-DOC-01..03`, `TC-SRCH-01..02`, `TC-EMP-01..03`, `TC-AUD-01..02`) | Hợp nhất trực tiếp vào bảng bên dưới của báo cáo này |

### Chi tiết 10 ca kiểm thử chức năng từ nhánh `docs/test-cases-uc1` (`#124`)

| Mã TC | Phân hệ | Kịch bản kiểm thử | Kết quả kỳ vọng | Đối chiếu triển khai & kết quả |
|---|---|---|---|---|
| `TC-DOC-01` | Kho tài liệu (`UC5`) | HR tải lên file `.pdf`, `.docx` hợp lệ (`1 B – 20 MiB`) | HTTP `201`/`200`, phiên bản `READY` | **Đạt** (`document-rules.spec.ts`, `AC-5.1.1`, `AC-5.1.2`) |
| `TC-DOC-02` | Kho tài liệu (`UC5`) | Tải lên file `.exe` đổi đuôi thành `.pdf` | Từ chối (`400`, phiên bản `REJECTED`) | **Đạt** (`document-rules.spec.ts`, `AC-5.1.6`, `NFR-5.23`) |
| `TC-DOC-03` | Kho tài liệu (`UC5`) | Nhân viên thường gọi API tạo/quản lý kho tài liệu | Bị chặn HTTP `403 Forbidden` | **Đạt** (`app.e2e-spec.ts`, `AC-5.1.3`) |
| `TC-SRCH-01` | Tìm kiếm (`UC2`, `UC5`) | Tìm kiếm nhân viên/tài liệu trong phạm vi cho phép | Trả kết quả đúng phạm vi và phân trang | **Đạt** (`AC-2.1.1`, `AC-5.2.1`, `AC-5.2.10`) |
| `TC-SRCH-02` | Tìm kiếm (`UC5`) | Truy cập chi tiết/tải tài liệu ngoài phạm vi quyền | Trả HTTP `404` như không tồn tại | **Đạt** (`AC-5.2.3`) |
| `TC-EMP-01` | Hồ sơ (`UC1`) | HR tạo/sửa hồ sơ kèm quản lý trực tiếp, sửa trường nhạy cảm | HTTP `201`/`200`, audit ghi tên trường, che giá trị `***` | **Đạt** (`employee-audit.spec.ts`, `AC-1.4.1`, `AC-1.5.1`) |
| `TC-EMP-02` | Hồ sơ (`UC1`) | Nhân viên sửa trường của người khác hoặc trường HR quản lý | Bị chặn HTTP `403 Forbidden` | **Đạt** (`employee-access.spec.ts`, `AC-1.2.2`) |
| `TC-EMP-03` | Hồ sơ & Tổ chức (`UC1`, `UC2`) | Gán quản lý tạo vòng lặp hoặc quản lý đã `TERMINATED` | Trả HTTP `400 Bad Request` | **Đạt** (`transfer-rules.spec.ts`, `AC-1.5.2`, `AC-2.5.2`, `AC-2.5.3`) |
| `TC-AUD-01` | Audit Log (`UC7`) | HR/ADMIN lọc nhật ký theo đối tượng, người thực hiện, thời gian | Trả bản ghi khớp, không lộ giá trị nhạy cảm | **Đạt** (`audit-period.spec.ts`, `AC-7.1.3`, `AC-7.3.1`) |
| `TC-AUD-02` | Audit Log (`UC7`) | Nhân viên thường hoặc quản lý gọi API `GET /audit-logs` | Bị chặn HTTP `403 Forbidden` | **Đạt** (`app.e2e-spec.ts`, `AC-7.3.2`) |

---

## 3. Danh mục và kết quả bộ kiểm thử tự động (57 file)

Toàn bộ logic nghiệp vụ cốt lõi, phân quyền, mã hóa trường nhạy cảm, giới hạn tần suất, outbox/worker, trợ lý RAG và gửi thông báo được kiểm chứng bằng Jest:

| Dịch vụ / Module | Loại kiểm thử | Số file | Tệp kiểm thử tiêu biểu | Kết quả |
|---|---|---:|---|---|
| `backend` (Common, Config, Tracing, Messaging) | Unit (`*.spec.ts`) | 8 | `rate-limit.spec.ts`, `field-crypto.spec.ts`, `ttl-cache.spec.ts`, `json-logger.spec.ts`, `messaging.spec.ts`, `bootstrap.spec.ts` | **Đạt** |
| `backend` (`UC1` Hồ sơ & `UC2` Tổ chức) | Unit (`*.spec.ts`) | 10 | `employee-access.spec.ts`, `employee-audit.spec.ts`, `employee-fields.spec.ts`, `profile-change.service.spec.ts`, `profile-computed.spec.ts`, `profile-file-rules.spec.ts`, `transfer-rules.spec.ts`, `organization.service.spec.ts` | **Đạt** |
| `backend` (`UC3`, `UC4` Nghỉ phép & Outbox) | Unit (`*.spec.ts`) | 6 | `leave-rules.spec.ts`, `leave-state-machine.spec.ts`, `leave-access.spec.ts`, `leave-jobs.service.spec.ts`, `todo-counts.spec.ts`, `leave-events.spec.ts` | **Đạt** |
| `backend` (`UC5` Tài liệu, `UC6` Trợ lý, `UC7` Audit, `UC8` IAM) | Unit (`*.spec.ts`) | 12 | `document-rules.spec.ts`, `assistant.service.spec.ts`, `assistant-config.service.spec.ts`, `audit-catalog.spec.ts`, `audit-period.spec.ts`, `identity.service.spec.ts`, `role-access.spec.ts`, `token-verifier.spec.ts`, `keycloak-admin.spec.ts`, `identity-sync.spec.ts`, `identity-worker.spec.ts` | **Đạt** |
| `backend` (API & Worker luồng đầu cuối) | E2E (`*.e2e-spec.ts`) | 2 | `backend/test/app.e2e-spec.ts`, `backend/test/worker.e2e-spec.ts` | **Đạt** |
| `services/assistant` (Ingest, Guardrails, RAG, LLM adapters) | Unit + Integration | 13 | 10 unit (`guards.spec.ts`, `chunker.spec.ts`, `extract.spec.ts`, `anthropic.spec.ts`, `google.spec.ts`, `openai-compatible.spec.ts`, `secret-box.spec.ts`, ...) + 3 integration (`answerer.int.spec.ts`, `indexer.int.spec.ts`, `config-store.int.spec.ts`) | **Đạt** |
| `services/notification` (Mail retry, templates, SQS handler) | Unit + Integration | 6 | 5 unit (`retry.spec.ts`, `sender.spec.ts`, `handler.spec.ts`, `templates.spec.ts`, `config.spec.ts`) + 1 integration (`handler.int.spec.ts`) | **Đạt** |

---

## 4. Ma trận phủ tiêu chí chấp nhận (`UC1` → `UC8` – 310 AC)

### 4.1. UC1 – Hồ sơ nhân viên (`76 AC`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-1.1** Xem hồ sơ theo mức quyền | `AC-1.1.1` → `AC-1.1.4` | `employee-access.spec.ts`, `app.e2e-spec.ts`, `security-test-cases.md` | **Đạt** |
| **FR-1.2** Nhân viên tự sửa `phone`, `address` | `AC-1.2.1` → `AC-1.2.3` | `profile-schema.spec.ts`, `profile-change.service.spec.ts` | **Đạt** |
| **FR-1.3** Xem trường nhạy cảm & `VIEW_SENSITIVE` | `AC-1.3.1` → `AC-1.3.5` | `employee-access.spec.ts`, `employee-audit.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-1.4** HR sửa trực tiếp hồ sơ | `AC-1.4.1` → `AC-1.4.4` | `employee-fields.spec.ts`, `employee-audit.spec.ts` | **Đạt** |
| **FR-1.5** HR tạo nhân viên mới | `AC-1.5.1` → `AC-1.5.4` | `app.e2e-spec.ts`, `TC-EMP-01`, `TC-EMP-03` | **Đạt** |
| **FR-1.6** Khóa lạc quan (`version`) | `AC-1.6.1` → `AC-1.6.4` | `profile-change.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-1.7** Cho nhân viên nghỉ việc (`TERMINATED`) | `AC-1.7.1` → `AC-1.7.3` | `transfer-rules.spec.ts`, `org-integrity-rules.md` | **Đạt** |
| **FR-1.8** Giao diện hồ sơ theo nhóm & tải theo mục | `AC-1.8.1` → `AC-1.8.8` | `profile-sections.spec.ts`, kiểm thử giao diện & responsive `375 px` | **Đạt** |
| **FR-1.9** Yêu cầu cập nhật hồ sơ & HR duyệt | `AC-1.9.1` → `AC-1.9.13` | `profile-change.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-1.10** Tệp đính kèm hồ sơ & ảnh đại diện | `AC-1.10.1` → `AC-1.10.9` | `profile-file-rules.spec.ts` (`AC-1.10.7` lifecycle 30 ngày S3 ở `infra/profile-files`) | **Đạt** (`AC-1.10.7` phần S3 ở `infra`) |
| **FR-1.11** Lịch sử thay đổi hồ sơ | `AC-1.11.1` → `AC-1.11.4` | `employee-audit.spec.ts`, `TC-AUD-01` | **Đạt** |
| **FR-1.12** Hợp đồng & lịch sử lương | `AC-1.12.1` → `AC-1.12.5` | `profile-sections.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-1.13** Quá trình công tác, mốc thâm niên, nghỉ dài | `AC-1.13.1` → `AC-1.13.3` | `profile-computed.spec.ts`, `transfer-rules.spec.ts` | **Đạt** |
| **FR-1.14** Giới hạn tần suất & kích thước payload | `AC-1.14.1` → `AC-1.14.7` | `rate-limit.spec.ts` (`AC-1.14.5` cảnh báo 429 trên dashboard vận hành chưa triển khai) | **Đạt** (trừ `AC-1.14.5` chưa có) |

### 4.2. UC2 – Tổ chức & danh bạ (`50 AC`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-2.1** Tìm kiếm danh bạ & gợi ý nhanh nav bar | `AC-2.1.1` → `AC-2.1.9` | `organization.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-2.2** Cây tổ chức một gốc & thành viên đơn vị | `AC-2.2.1` → `AC-2.2.3` | `organization.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-2.3** Quan hệ quản lý – cấp dưới trực tiếp | `AC-2.3.1` | `employee-access.spec.ts` | **Đạt** |
| **FR-2.4** Tạo, sửa đơn vị tổ chức & luật cha–con | `AC-2.4.1` → `AC-2.4.9` | `organization.service.spec.ts`, `org-integrity-rules.md` | **Đạt** |
| **FR-2.5** Ràng buộc cây quản lý (CEO duy nhất, chống vòng) | `AC-2.5.1` → `AC-2.5.3` | `transfer-rules.spec.ts`, `TC-EMP-03` | **Đạt** |
| **FR-2.6** Danh mục chức danh & bảo vệ mã `CEO` | `AC-2.6.1` → `AC-2.6.3` | `organization.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-2.7** Điều chuyển nhân sự tức thời & tương lai | `AC-2.7.1` → `AC-2.7.8` | `transfer-rules.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-2.8** Lịch sử quá trình công tác | `AC-2.8.1` → `AC-2.8.3` | `transfer-rules.spec.ts`, `employee-access.spec.ts` | **Đạt** |
| **FR-2.9** Trưởng, phó đơn vị & quyền (`acting`) | `AC-2.9.1` → `AC-2.9.8` | `organization.service.spec.ts` (`AC-2.9.3` đồng bộ danh sách chọn người duyệt thay UC4) | **Đạt** |
| **FR-2.10** Ngừng hoạt động & sáp nhập đơn vị | `AC-2.10.1` → `AC-2.10.3` | `organization.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |

### 4.3. UC3 – Tạo và quản lý đơn nghỉ phép (`38 AC`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-3.1** Số dư phép, thâm niên, thử việc, chuyển phép năm | `AC-3.1.1` → `AC-3.1.8` | `leave-rules.spec.ts`, `profile-computed.spec.ts`, `leave-test-cases.md` | **Đạt** |
| **FR-3.2** Tạo đơn nghỉ, tách đơn qua năm lịch, sự kiện | `AC-3.2.1` → `AC-3.2.6` | `leave-rules.spec.ts`, `leave-state-machine.spec.ts`, `TC-01`, `TC-02` | **Đạt** |
| **FR-3.3** Chống trùng khoảng ngày & nửa ngày khác buổi | `AC-3.3.1` → `AC-3.3.3` | `leave-rules.spec.ts`, `leave-test-cases.md` | **Đạt** |
| **FR-3.4** Trừ cuối tuần, ngày lễ, nghỉ bù | `AC-3.4.1` → `AC-3.4.3` | `leave-rules.spec.ts`, `TC-03`, `TC-04` | **Đạt** |
| **FR-3.5** Chống gửi trùng (`Idempotency-Key`) | `AC-3.5.1` → `AC-3.5.3` | `app.e2e-spec.ts`, `leave-test-cases.md` | **Đạt** |
| **FR-3.6** Hủy đơn chờ & đề nghị hủy đơn đã duyệt | `AC-3.6.1` → `AC-3.6.7` | `leave-state-machine.spec.ts`, `leave-access.spec.ts`, `TC-09`, `TC-10` | **Đạt** |
| **FR-3.7** Tạo đơn hộ bởi HR hoặc quản lý trực tiếp | `AC-3.7.1` → `AC-3.7.4` | `leave-access.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-3.8** HR điều chỉnh mức nền phép năm & hạn mức nghỉ ốm | `AC-3.8.1` → `AC-3.8.4` | `leave-rules.spec.ts`, `leave-access.spec.ts` | **Đạt** |

### 4.4. UC4 – Duyệt, hoàn tất đơn & lịch nghỉ lễ (`44 AC`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-4.1** Danh sách đơn chờ duyệt theo cấp quản lý | `AC-4.1.1` → `AC-4.1.2` | `leave-access.spec.ts`, `todo-counts.spec.ts` | **Đạt** |
| **FR-4.2** Duyệt, từ chối đơn & đổi quản lý giữa chừng | `AC-4.2.1` → `AC-4.2.6` | `leave-state-machine.spec.ts`, `TC-05` → `TC-08` | **Đạt** |
| **FR-4.3** Phân công người duyệt thay có thời hạn | `AC-4.3.1` → `AC-4.3.4` | `leave-access.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-4.4** HR duyệt đơn nghỉ của CEO | `AC-4.4.1` → `AC-4.4.2` | `leave-access.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-4.5** Hoàn tất đơn (`COMPLETED`) & xác nhận/bác hủy | `AC-4.5.1` → `AC-4.5.7` | `leave-state-machine.spec.ts`, `TC-11`, `TC-12` | **Đạt** |
| **FR-4.6** Outbox thông báo chung, chống gửi lặp, nhắc duyệt | `AC-4.6.1` → `AC-4.6.6` | `leave-events.spec.ts`, `leave-jobs.service.spec.ts`, `services/notification` | **Đạt** |
| **FR-4.7** Xem chi tiết, lịch sử & ẩn lý do nghỉ ốm (`VIEW_SENSITIVE`) | `AC-4.7.1` → `AC-4.7.5` | `leave-access.spec.ts`, `employee-audit.spec.ts` | **Đạt** |
| **FR-4.8** Bước HR duyệt thêm (`PENDING_HR`) theo cấu hình | `AC-4.8.1` → `AC-4.8.8` | `leave-state-machine.spec.ts`, `leave-access.spec.ts` | **Đạt** |
| **FR-4.9** Quản lý lịch nghỉ lễ/nghỉ bù & tính lại đơn | `AC-4.9.1` → `AC-4.9.4` | `leave-rules.spec.ts`, `app.e2e-spec.ts` | **Đạt** |

### 4.5. UC5 – Kho tài liệu nội bộ (`26 AC`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-5.1** Đăng tài liệu qua presigned URL & kiểm tra magic bytes | `AC-5.1.1` → `AC-5.1.9` | `document-rules.spec.ts`, `TC-DOC-01` → `TC-DOC-03` | **Đạt** |
| **FR-5.2** Phân quyền theo đơn vị cha/con, vai trò & tìm không dấu | `AC-5.2.1` → `AC-5.2.10` | `document-rules.spec.ts`, `app.e2e-spec.ts`, `TC-SRCH-01`, `TC-SRCH-02` | **Đạt** |
| **FR-5.3** Quản lý nhiều phiên bản tài liệu | `AC-5.3.1` → `AC-5.3.3` | `document-rules.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-5.4** Phát sự kiện đồng bộ sang trợ lý AI qua outbox | `AC-5.4.1` → `AC-5.4.4` | `leave-events.spec.ts`, `indexer.int.spec.ts` | **Đạt** |

### 4.6. UC6 – Trợ lý chính sách nội bộ (`16 AC`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-6.3** Hỏi đáp RAG có trích dẫn, lọc quyền, chống prompt injection & che PII | `AC-6.3.1` → `AC-6.3.9` | `assistant.service.spec.ts`, `guards.spec.ts`, `answerer.int.spec.ts`, `route.spec.ts` | **Đạt** |
| **FR-6.4** ADMIN cấu hình nhà cung cấp LLM, mã hóa API key & fallback | `AC-6.4.1` → `AC-6.4.7` | `assistant-config.service.spec.ts`, `secret-box.spec.ts`, `config-store.int.spec.ts`, `anthropic.spec.ts`, `google.spec.ts`, `openai-compatible.spec.ts` | **Đạt** |

### 4.7. UC7 – Nhật ký kiểm toán (`15 AC`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-7.1** Ghi nhận mọi thao tác nghiệp vụ, che giá trị & gắn `traceId` | `AC-7.1.1` → `AC-7.1.4` | `employee-audit.spec.ts`, `tracing.spec.ts`, `TC-AUD-01` | **Đạt** |
| **FR-7.2** Bảng `audit.audit_log` chỉ thêm mới (append-only) | `AC-7.2.1` | Trigger DB + kiểm thử `seed-audit-volume.sql` (`audit-volume-report.md`) | **Đạt** |
| **FR-7.3** Tra cứu, lọc theo giờ VN, ẩn nghỉ phép với `ADMIN` | `AC-7.3.1` → `AC-7.3.8` | `audit-catalog.spec.ts`, `audit-period.spec.ts`, `measure-audit-volume.mjs` | **Đạt** |
| **FR-7.4** Audit sự kiện đăng nhập & cấp/thu hồi vai trò | `AC-7.4.1` → `AC-7.4.2` | `AC-7.4.2` đạt qua `role-access.spec.ts`; `AC-7.4.1` (audit đăng nhập IdP) cắt giảm cuối tuần 13 theo `requirements.md` | `AC-7.4.2` **Đạt**; `AC-7.4.1` cắt giảm |

### 4.8. UC8 – Đăng nhập, MFA và quản lý tài khoản (`45 AC`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-8.1** Đăng nhập OIDC + PKCE S256, phiên làm việc, kiểm token | `AC-8.1.1` → `AC-8.1.12` | `token-verifier.spec.ts`, `identity.service.spec.ts`, `security-test-cases.md` | **Đạt** |
| **FR-8.2** Luồng quên mật khẩu tự phục vụ | `AC-8.2.1` → `AC-8.2.5` | Ngoài phạm vi triển khai cuối kỳ (`requirements.md`) | Cắt giảm cuối kỳ |
| **FR-8.3** Tự động tạo/cập nhật tài khoản IdP khi tuyển mới/đổi email | `AC-8.3.1` → `AC-8.3.6` | `keycloak-admin.spec.ts`, `identity-sync.spec.ts`, `worker.e2e-spec.ts` | **Đạt ở Local**; Staging chờ `infra/idp-account-lifecycle` |
| **FR-8.4** Khóa tài khoản ngay khi nghỉ việc & mở lại khi khôi phục | `AC-8.4.1` → `AC-8.4.3` | `AC-8.4.1` đạt ở Local & Staging; `AC-8.4.2`, `AC-8.4.3` đạt ở Local (`worker.e2e-spec.ts`) | **Đạt ở Local** (`AC-8.4.1` đạt cả Staging) |
| **FR-8.5** Xác thực hai lớp MFA TOTP | `AC-8.5.1` → `AC-8.5.5` | `AC-8.5.1` → `AC-8.5.3` đạt ở Keycloak Local; `AC-8.5.4` đạt trên Cognito Staging (`tv4.duy@hr.local` xác thực TOTP thành công); `AC-8.5.5` chưa chốt quy trình đặt lại MFA ở Staging | **Đạt** (`AC-8.5.1` → `AC-8.5.4`) |
| **FR-8.6** Xem trạng thái tài khoản & gửi lại lời mời kích hoạt | `AC-8.6.1` → `AC-8.6.5` | `identity.service.spec.ts`, `identity-sync.spec.ts` (`AC-8.6.2` ở Staging chờ `infra/idp-account-lifecycle`) | **Đạt ở Local** |
| **FR-8.7** ADMIN cấp, thu hồi vai trò `HR`, `ADMIN` & kiểm toán | `AC-8.7.1` → `AC-8.7.9` | `role-access.spec.ts`, `app.e2e-spec.ts` | **Đạt** |

---

## 5. Tổng hợp kiểm thử chịu tải & diễn tập sự cố trên Staging (07/12/2026)

Kết quả thực nghiệm trên môi trường **Staging** (`https://d2lu1u91xvflv5.cloudfront.net/api/v1`, commit `875cc875`, 2 ECS API tasks `512 CPU / 1024 MiB`, RDS `db.t4g.micro`) được đồng bộ giữa báo cáo này với [`load-test-staging-report.md`](load-test-staging-report.md) (PR #181), [`failure-drill-report.md`](failure-drill-report.md) (PR #182) và [`slo-dashboard-cost.md`](../cloud/slo-dashboard-cost.md) (PR #187):

### 5.1. Kiểm thử tải & hiệu năng (`M5` – ngày 07/12/2026)

| Kịch bản | Quy mô đo | Kết quả chính (Server-side ALB / X-Ray & Client E2E VN→SG) | Đánh giá SRS |
|---|---|---|---|
| **Smoke (`smoke`)** | `10 req/s × 30s` | `331` req (`200`: `302`, `201`: `26`), `0,00%` lỗi (`328/328` checks) | **Đạt** |
| **Tải chuẩn `NFR` (`Turn A2`)** | `50 req/s × 15m` (`50.814` req `k6` / `50.511` ALB req) | **ALB steady (`Period=900s`):** `p50 = 18,5 ms`, `p95 = 75,9 ms`, `p99 = 274,6 ms`, ALB `5xx = 0` (`100%` availability)<br>**X-Ray `GET` (`n=4.273`):** `p95 = 48,0 ms` (`< 300 ms`)<br>**X-Ray `POST` (`n=816`):** `p95 = 164,0 ms` (`< 500 ms`)<br>**Client E2E (`k6` VN→SG, gồm ~360 ms RTT):** Read `p95 = 435,41 ms`, Write `p95 = 554,21 ms`, Search `p95 = 445,66 ms`, Audit `p95 = 458,37 ms` (`0` lỗi `401`, `99,996%` E2E) | **Đạt NFR-1.1, NFR-1.2, NFR-1.3, NFR-2.4** |
| **Failover (`Turn B`)** | `50 req/s × 5m`, dừng `1/2` task API lúc `22:45:55` | ECS thay task mới trong **`49,0s`** (`< 5 phút`, `NFR-3.2`); trong ~38s chạy 1 task `0,5 vCPU` (`api_cpu = 93,75%`) phát sinh **`7,46%` lỗi `503/504`** (`1.356 / 18.171` req), ổn định `0` `5xx` từ `22:48:00` | **Đạt NFR-3.2** về thời gian phục hồi; **Không đạt** ngưỡng lỗi `< 1%` với 1 task `0,5 vCPU` |
| **Tăng tải 5× (`Turn C`)** | `10 → 50 → 100 → 250 req/s` (`2m`/bậc, `26.647` req) | `10 rps`: `0,0%` lỗi; `50 rps`: `0,18%` lỗi; `100 rps`: `1,16%` lỗi; `250 rps`: chạm trần `~82 req/s`, `api_cpu = 98,3%`, **`12,42%` lỗi** (`668` `503`), ALB `p95 = 12,07s` | **Không đạt** ở bậc `100–250 req/s` (bão hòa CPU API) |
| **Chỉ số liên quan (`SLI 4`, `SLI 5`)** | Đối chiếu SQS & toàn vẹn đơn nghỉ | **Email/SQS (`SLI 4`):** `ApproximateAgeOfOldestMessage` tối đa `4.006s` do SES Sandbox chặn `@hr.local` (`OutboxPending ≤ 6`, age `≤ 1s`)<br>**Toàn vẹn đơn nghỉ (`SLI 5`):** dữ liệu tải đã dọn trước khi xuất SQL đối chiếu độc lập | `SLI 4`: **Chưa đạt / chưa đo được**<br>`SLI 5`: **Chưa có số đối chiếu** |

### 5.2. Diễn tập xử lý sự cố trên Staging (`M4` – ngày 07/12/2026)

| Ca | Kịch bản diễn tập | Kết quả & mốc đo thực tế (GMT+7) | Đánh giá |
|---:|---|---|---|
| **1** | Tắt `notification`, gửi lặp 2 event cùng `eventId`, bật lại task | Xử lý 1 lần lúc `14:48:06.908Z`, bỏ qua bản trùng lúc `14:48:33.760Z`, queue về `0` | **Đạt** |
| **2** | Nhập LLM API key sai qua Admin Config (`AC-6.3.4`) | `/assistant/questions` trả fallback `HTTP 200` trong `2,68s ≤ 10s`; `/me` bình thường (`840 ms`) | **Đạt** |
| **3** | Tắt `assistant`, hỏi fallback & đẩy tài liệu chờ ở SQS | Fallback `1,09s`; bật lại task `14:53:11.859Z` tiêu thụ message chờ lúc `14:53:12.734Z` | **Đạt** |
| **4** | Kill `1/2` task ECS API khi đang tải `50 req/s` (`NFR-3.2`) | Thay task và đạt steady state sau **`49,0s < 5 phút`** (`7,46%` lỗi `503/504` trong lúc 1 task `0,5 vCPU` gánh tải) | **Đạt NFR-3.2** |
| **5** | Rollback `deploy-staging.yml` về `image_tag` cũ (`NFR-3.3`) | Hoàn tất sau **`3,80 phút < 15 phút`** (`228,1s`), `/health` trả đúng SHA cũ, đã roll-forward lại | **Đạt** |
| **6** | Khôi phục RDS PITR sang instance mới (`NFR-3.4`) | Tạo `21:40:33` → `available` `22:08:41` (**RTO `28m08s < 60 phút`**), kiểm đếm DB mới thành công và đã xóa instance tạm | **Đạt** |
