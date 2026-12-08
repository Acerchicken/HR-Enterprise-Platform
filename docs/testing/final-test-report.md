# Báo cáo kiểm thử tổng hợp cuối kỳ (M8)

> **Mốc:** M8 – Tuần 13 | **Người lập:** TV4 (Duy Vũ Khánh) | **Ngày cập nhật:** 08/12/2026 | **Nhánh nền:** `dev`

## 1. Phạm vi và kết luận tổng quan

Tài liệu này tổng hợp kết quả kiểm thử tự động (unit, integration, E2E), đối chiếu mức độ phủ **310 tiêu chí chấp nhận (AC)** từ `UC1` đến `UC8`, tổng hợp thực nghiệm trên môi trường **Staging** ngày `07/12/2026` (`M4`, `M5`) và làm rõ trạng thái xử lý các PR kiểm thử tồn đọng (`#117`, `#122`, `#123`, `#124`).

| Hạng mục kiểm thử | Tổng số | Đạt | Ghi chú trạng thái & truy vết chi tiết |
|---|---:|---:|---|
| Bộ kiểm thử tự động (`backend`, `assistant`, `notification`) | 57 file | 57 file | 51 unit test suites, 4 integration suites, 2 E2E suites trên `dev` |
| Tiêu chí chấp nhận (`AC-1.1.1` → `AC-8.7.9`) | 310 AC | 286 AC đạt đầy đủ | **12 AC** đạt ở Local / chờ hạ tầng & cấu hình Staging; **6 AC** chưa có / chưa đạt chi tiết nhỏ / chưa có bằng chứng kiểm thử; **6 AC** cắt giảm phạm vi cuối kỳ (liệt kê đích danh ở bảng dưới) |
| Hiệu năng & tải ở môi trường local | 2 hạng mục | 2 đạt | **Đạt:** đo tải audit 3 năm (`3,75 triệu` bản ghi, [`audit-volume-report.md`](audit-volume-report.md)) và kịch bản tải local `50 req/s × 15m` (`52.502` req, lỗi `0,02%`, PR `#121` đã merge ngày `06/12/2026`, xem [`tests/load/README.md`](../../tests/load/README.md)) |
| Kiểm thử tải & diễn tập sự cố trên Staging (`M5`, `M4`) | 2 biên bản | Đã đo ngày `07/12/2026` | Chi tiết tại Mục 5 và 2 biên bản chuyên đề: [`load-test-staging-report.md`](load-test-staging-report.md) (PR `#181`), [`failure-drill-report.md`](failure-drill-report.md) (PR `#182`) |

### Bảng truy vết đích danh 24 AC chưa đạt đầy đủ / cắt giảm (`286 + 12 + 6 + 6 = 310 AC`)

| Nhóm phân loại | Số lượng | Danh sách mã AC cụ thể | Lý do & trạng thái hiện tại trong `requirements.md` |
|---|---:|---|---|
| **1. Đạt ở Local, chờ đồng bộ hạ tầng/cấu hình AWS Staging** | **12 AC** | `AC-8.3.1`, `AC-8.3.2`, `AC-8.3.3`, `AC-8.3.4`, `AC-8.3.6`, `AC-8.4.2`, `AC-8.4.3`, `AC-8.6.2` *(8 AC)*;<br>`AC-8.1.2`, `AC-8.1.7`, `AC-8.1.8`, `AC-8.1.9` *(4 AC)* | 8 AC đồng bộ vòng đời tài khoản IdP đã đạt trên Keycloak Local (`worker.e2e-spec.ts`), trên Staging chờ `infra/idp-account-lifecycle`.<br>4 AC luồng đăng nhập/token/Hosted UI Cognito *(chưa đạt ở S)* chờ hoàn thiện cấu hình & kiểm chứng trên Staging. |
| **2. Chưa triển khai / chưa đạt chi tiết nhỏ / chưa có bằng chứng kiểm thử** | **6 AC** | `AC-1.14.5`, `AC-2.9.3`, `AC-8.1.4`, `AC-8.5.5`, `AC-3.5.3`, `AC-4.2.6` | `AC-1.14.5` *(chưa có)*: cảnh báo vượt ngưỡng 429 trên dashboard vận hành.<br>`AC-2.9.3` *(chưa có)*: đồng bộ danh sách chọn người duyệt thay theo trưởng đơn vị giữa UC2 và UC4.<br>`AC-8.1.4` *(chưa đạt ở L)*: khóa tạm sau 5 lần nhập sai mật khẩu trong 15 phút trên Keycloak Local.<br>`AC-8.5.5` *(chưa chốt cách làm ở S)*: quy trình ADMIN đặt lại MFA trên Staging.<br>`AC-3.5.3` *(chưa có bằng chứng)*: trả `409` khi tái sử dụng `Idempotency-Key` với payload khác.<br>`AC-4.2.6` *(chưa có bằng chứng)*: đổi quản lý trực tiếp khi đơn nghỉ đang chờ duyệt. |
| **3. Cắt giảm phạm vi cuối kỳ theo `requirements.md`** | **6 AC** | `AC-7.4.1` *(1 AC)*;<br>`AC-8.2.1` → `AC-8.2.5` *(5 AC)* | `AC-7.4.1` *(chưa có)*: ghi audit log sự kiện đăng nhập IdP.<br>`FR-8.2` (`AC-8.2.1` → `AC-8.2.5`, *chưa có*): luồng quên mật khẩu tự phục vụ ngoài phạm vi triển khai cuối kỳ. |

---

## 2. Đối chiếu trạng thái 4 PR kiểm thử tồn đọng (`#117`, `#122`, `#123`, `#124`) & 10 ca đối chiếu bổ sung

Các PR kiểm thử cũ đã được rà soát từng nhánh trước khi đóng:

| PR cũ | Nhánh nguồn | Nội dung thực tế của PR | Quyết định xử lý tại M8 |
|---|---|---|---|
| `#117` | `docs/test-cases-uc3-uc4` | Sửa `docs/business/leave-test-cases.md` và `test.md` của UC3, UC4 | **Lấy phần quy trình nghỉ phép & lịch lễ:** nội dung ca kiểm thử `TC-01` → `TC-12` và nghiệp vụ nghỉ lễ/nghỉ bù đã hợp nhất vào [`docs/business/leave-test-cases.md`](../business/leave-test-cases.md) trên `dev`; không lấy phần chỉnh sửa rời rạc ở `test.md` UC3/UC4 vì đã truy vết tập trung tại Mục 4. |
| `#122` | `docs/security-test-cases-week11` | Ma trận kiểm thử RBAC/ABAC, token, rate limit, security headers (`NFR-5.1` → `NFR-5.27`) | **Đã hợp nhất đầy đủ** vào [`docs/business/security-test-cases.md`](../business/security-test-cases.md) trên `dev`. |
| `#123` | `docs/test-cases-uc2-uc5-uc7` | Sửa `test.md` của UC2, UC5, UC7 | **Không lấy nguyên trạng:** các kịch bản của UC2, UC5, UC7 đã được kiểm chứng trực tiếp bằng bộ test tự động (`organization.service.spec.ts`, `transfer-rules.spec.ts`, `document-rules.spec.ts`, `audit-catalog.spec.ts`, `audit-period.spec.ts`, `app.e2e-spec.ts`) và đối chiếu tại Mục 4. |
| `#124` | `docs/test-report-uc1` | Biên bản chạy `npm test -- employee` cho UC1 (và ghi nhận phần kiểm tay giao diện chưa làm) | **Không lấy nguyên trạng:** kết quả chạy bộ test tự động UC1 đầy đủ và mới nhất trên `dev` đã được tổng hợp tại Mục 3 và Mục 4.1 của báo cáo này. |

### Chi tiết 10 ca kiểm thử đối chiếu mới bổ sung trong báo cáo này (M8)

*(Các mã `TC-DOC-*`, `TC-SRCH-*`, `TC-EMP-*`, `TC-AUD-*` dưới đây là 10 kịch bản đối chiếu mới được lập trực tiếp trong PR này để ánh xạ yêu cầu nghiệp vụ cốt lõi sang bộ test tự động trên `dev`.)*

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
| `backend` (Common, Config, Tracing, Messaging) | Unit (`*.spec.ts`) | 9 | `rate-limit.spec.ts`, `field-crypto.spec.ts`, `ttl-cache.spec.ts`, `json-logger.spec.ts`, `messaging.spec.ts`, `bootstrap.spec.ts`, `config.spec.ts`, `tracing/start.spec.ts` | **Đạt** |
| `backend` (`UC1` Hồ sơ & `UC2` Tổ chức) | Unit (`*.spec.ts`) | 10 | `employee-access.spec.ts`, `employee-audit.spec.ts`, `employee-fields.spec.ts`, `profile-change.service.spec.ts`, `profile-computed.spec.ts`, `profile-file-rules.spec.ts`, `transfer-rules.spec.ts`, `organization.service.spec.ts` | **Đạt** |
| `backend` (`UC3`, `UC4` Nghỉ phép & Outbox) | Unit (`*.spec.ts`) | 6 | `leave-rules.spec.ts`, `leave-state-machine.spec.ts`, `leave-access.spec.ts`, `leave-jobs.service.spec.ts`, `todo-counts.spec.ts`, `leave-events.spec.ts` | **Đạt** |
| `backend` (`UC5` Tài liệu, `UC6` Trợ lý, `UC7` Audit, `UC8` IAM) | Unit (`*.spec.ts`) | 11 | `document-rules.spec.ts`, `assistant.service.spec.ts`, `assistant-config.service.spec.ts`, `audit-catalog.spec.ts`, `audit-period.spec.ts`, `identity.service.spec.ts`, `role-access.spec.ts`, `token-verifier.spec.ts`, `keycloak-admin.spec.ts`, `identity-sync.spec.ts`, `identity-worker.spec.ts` | **Đạt** |
| `backend` (API & Worker luồng đầu cuối) | E2E (`*.e2e-spec.ts`) | 2 | `backend/test/app.e2e-spec.ts`, `backend/test/worker.e2e-spec.ts` | **Đạt** |
| `services/assistant` (Ingest, Guardrails, RAG, LLM adapters) | Unit + Integration | 13 | 10 unit (`guards.spec.ts`, `chunker.spec.ts`, `extract.spec.ts`, `anthropic.spec.ts`, `google.spec.ts`, `openai-compatible.spec.ts`, `secret-box.spec.ts`, ...) + 3 integration (`answerer.int.spec.ts`, `indexer.int.spec.ts`, `config-store.int.spec.ts`) | **Đạt** |
| `services/notification` (Mail retry, templates, SQS handler) | Unit + Integration | 6 | 5 unit (`retry.spec.ts`, `sender.spec.ts`, `handler.spec.ts`, `templates.spec.ts`, `config.spec.ts`) + 1 integration (`handler.int.spec.ts`) | **Đạt** |

---

## 4. Ma trận phủ tiêu chí chấp nhận (`UC1` → `UC8` – 310 AC)

### 4.1. UC1 – Hồ sơ nhân viên (`76 AC` – `75 Đạt`, `1 chưa có`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-1.1** Xem hồ sơ theo mức quyền | `AC-1.1.1` → `AC-1.1.4` | `employee-access.spec.ts`, `app.e2e-spec.ts`, `security-test-cases.md` | **Đạt** |
| **FR-1.2** Nhân viên tự sửa `phone`, `address` | `AC-1.2.1` → `AC-1.2.3` | `profile-schema.spec.ts`, `profile-change.service.spec.ts` | **Đạt** |
| **FR-1.3** Xem trường nhạy cảm & `VIEW_SENSITIVE` | `AC-1.3.1` → `AC-1.3.5` | `employee-access.spec.ts`, `employee-audit.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-1.4** HR sửa trực tiếp hồ sơ | `AC-1.4.1` → `AC-1.4.4` | `employee-fields.spec.ts`, `employee-audit.spec.ts` | **Đạt** |
| **FR-1.5** HR tạo nhân viên mới | `AC-1.5.1` → `AC-1.5.4` | `app.e2e-spec.ts`, `TC-EMP-01`, `TC-EMP-03` | **Đạt** |
| **FR-1.6** Khóa lạc quan (`version`) | `AC-1.6.1` → `AC-1.6.4` | `profile-change.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-1.7** Cho nhân viên nghỉ việc (`TERMINATED`) | `AC-1.7.1` → `AC-1.7.3` | `transfer-rules.spec.ts`, `org-integrity-rules.md` | **Đạt** |
| **FR-1.8** Giao diện hồ sơ theo nhóm & tải theo mục | `AC-1.8.1` → `AC-1.8.8` | API `summary` & tải từng mục kiểm chứng qua `profile-sections.spec.ts`, `app.e2e-spec.ts` (chưa lập biên bản ảnh chụp thủ công riêng cho responsive `375 px`) | **Đạt** (API & logic; UI thủ công chưa chụp ảnh) |
| **FR-1.9** Yêu cầu cập nhật hồ sơ & HR duyệt | `AC-1.9.1` → `AC-1.9.13` | `profile-change.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-1.10** Tệp đính kèm hồ sơ & ảnh đại diện | `AC-1.10.1` → `AC-1.10.9` | `profile-file-rules.spec.ts` (`AC-1.10.7` lifecycle 30 ngày S3 ở `infra/profile-files`) | **Đạt** |
| **FR-1.11** Lịch sử thay đổi hồ sơ | `AC-1.11.1` → `AC-1.11.4` | `employee-audit.spec.ts`, `TC-AUD-01` | **Đạt** |
| **FR-1.12** Hợp đồng & lịch sử lương | `AC-1.12.1` → `AC-1.12.5` | `profile-sections.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-1.13** Quá trình công tác, mốc thâm niên, nghỉ dài | `AC-1.13.1` → `AC-1.13.3` | `profile-computed.spec.ts`, `transfer-rules.spec.ts` | **Đạt** |
| **FR-1.14** Giới hạn tần suất & kích thước payload | `AC-1.14.1` → `AC-1.14.7` | `rate-limit.spec.ts` (`AC-1.14.5` cảnh báo 429 trên dashboard vận hành chưa triển khai) | `6/7` **Đạt**; `AC-1.14.5` *chưa có* |

### 4.2. UC2 – Tổ chức & danh bạ (`50 AC` – `49 Đạt`, `1 chưa có`)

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
| **FR-2.9** Trưởng, phó đơn vị & quyền (`acting`) | `AC-2.9.1` → `AC-2.9.8` | `organization.service.spec.ts` (`AC-2.9.3` đồng bộ danh sách chọn người duyệt thay UC4 chưa triển khai) | `7/8` **Đạt**; `AC-2.9.3` *chưa có* |
| **FR-2.10** Ngừng hoạt động & sáp nhập đơn vị | `AC-2.10.1` → `AC-2.10.3` | `organization.service.spec.ts`, `app.e2e-spec.ts` | **Đạt** |

### 4.3. UC3 – Tạo và quản lý đơn nghỉ phép (`38 AC` – `37 Đạt`, `1 chưa có bằng chứng`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-3.1** Số dư phép, thâm niên, thử việc, chuyển phép năm | `AC-3.1.1` → `AC-3.1.8` | `leave-rules.spec.ts` (`AC-3.1.3`, `AC-3.1.4`), `profile-computed.spec.ts`, `app.e2e-spec.ts`, `leave-test-cases.md` | **Đạt** |
| **FR-3.2** Tạo đơn nghỉ, tách đơn qua năm lịch, sự kiện | `AC-3.2.1` → `AC-3.2.6` | `leave-rules.spec.ts`, `leave-state-machine.spec.ts`, `app.e2e-spec.ts` (`AC-3.2.4`, `AC-3.2.5`, `AC-3.2.6`) | **Đạt** |
| **FR-3.3** Chống trùng khoảng ngày & nửa ngày khác buổi | `AC-3.3.1` → `AC-3.3.3` | `leave-rules.spec.ts`, `leave-test-cases.md` | **Đạt** |
| **FR-3.4** Trừ cuối tuần, ngày lễ, nghỉ bù | `AC-3.4.1` → `AC-3.4.3` | `leave-rules.spec.ts`, `TC-03`, `TC-04` | **Đạt** |
| **FR-3.5** Chống gửi trùng (`Idempotency-Key`) | `AC-3.5.1` → `AC-3.5.3` | `app.e2e-spec.ts` (`AC-3.5.1`, `AC-3.5.2`); `AC-3.5.3` (trả `409` khi tái sử dụng key với payload khác) chưa có ca test tự động hoặc biên bản chạy tay | `2/3` **Đạt**; `AC-3.5.3` *chưa có bằng chứng* |
| **FR-3.6** Hủy đơn chờ & đề nghị hủy đơn đã duyệt | `AC-3.6.1` → `AC-3.6.7` | `leave-state-machine.spec.ts`, `leave-access.spec.ts`, `app.e2e-spec.ts`, `TC-09`, `TC-10` | **Đạt** |
| **FR-3.7** Tạo đơn hộ bởi HR hoặc quản lý trực tiếp | `AC-3.7.1` → `AC-3.7.4` | `leave-access.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-3.8** HR điều chỉnh mức nền phép năm & hạn mức nghỉ ốm | `AC-3.8.1` → `AC-3.8.4` | `leave-rules.spec.ts`, `leave-access.spec.ts` | **Đạt** |

### 4.4. UC4 – Duyệt, hoàn tất đơn & lịch nghỉ lễ (`44 AC` – `43 Đạt`, `1 chưa có bằng chứng`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-4.1** Danh sách đơn chờ duyệt theo cấp quản lý | `AC-4.1.1` → `AC-4.1.2` | `leave-access.spec.ts`, `todo-counts.spec.ts` | **Đạt** |
| **FR-4.2** Duyệt, từ chối đơn & đổi quản lý giữa chừng | `AC-4.2.1` → `AC-4.2.6` | `leave-state-machine.spec.ts`, `TC-05` → `TC-08` (`AC-4.2.1` → `AC-4.2.5`); `AC-4.2.6` (đổi quản lý trực tiếp khi đơn đang chờ duyệt) chưa có ca test tự động hoặc biên bản chạy tay | `5/6` **Đạt**; `AC-4.2.6` *chưa có bằng chứng* |
| **FR-4.3** Phân công người duyệt thay có thời hạn | `AC-4.3.1` → `AC-4.3.4` | `leave-access.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-4.4** HR duyệt đơn nghỉ của CEO | `AC-4.4.1` → `AC-4.4.2` | `leave-access.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-4.5** Hoàn tất đơn (`COMPLETED`) & xác nhận/bác hủy | `AC-4.5.1` → `AC-4.5.7` | `leave-state-machine.spec.ts`, `app.e2e-spec.ts` (`AC-4.5.3`), `TC-11`, `TC-12` | **Đạt** |
| **FR-4.6** Outbox thông báo chung, chống gửi lặp, nhắc duyệt | `AC-4.6.1` → `AC-4.6.6` | `leave-events.spec.ts` (`AC-4.6.3`, `AC-4.6.5`), `leave-jobs.service.spec.ts`, `services/notification` (`templates.spec.ts`) | **Đạt** |
| **FR-4.7** Xem chi tiết, lịch sử & ẩn lý do nghỉ ốm (`VIEW_SENSITIVE`) | `AC-4.7.1` → `AC-4.7.5` | `leave-access.spec.ts`, `app.e2e-spec.ts` (`AC-4.7.3`, `AC-4.7.4`), `employee-audit.spec.ts` | **Đạt** |
| **FR-4.8** Bước HR duyệt thêm (`PENDING_HR`) theo cấu hình | `AC-4.8.1` → `AC-4.8.8` | `app.e2e-spec.ts` (`AC-4.8.1` → `AC-4.8.4`), `leave-access.spec.ts` (`AC-4.8.5`, `AC-4.8.8`), `leave-state-machine.spec.ts` (`AC-4.8.6`, `AC-4.8.7`) | **Đạt** |
| **FR-4.9** Quản lý lịch nghỉ lễ/nghỉ bù & tính lại đơn | `AC-4.9.1` → `AC-4.9.4` | `leave-rules.spec.ts`, `app.e2e-spec.ts` | **Đạt** |

### 4.5. UC5 – Kho tài liệu nội bộ (`26 AC` – `26 Đạt`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-5.1** Đăng tài liệu qua presigned URL & kiểm tra magic bytes | `AC-5.1.1` → `AC-5.1.9` | `document-rules.spec.ts`, `TC-DOC-01` → `TC-DOC-03` | **Đạt** |
| **FR-5.2** Phân quyền theo đơn vị cha/con, vai trò & tìm không dấu | `AC-5.2.1` → `AC-5.2.10` | `document-rules.spec.ts`, `app.e2e-spec.ts`, `TC-SRCH-01`, `TC-SRCH-02` | **Đạt** |
| **FR-5.3** Quản lý nhiều phiên bản tài liệu | `AC-5.3.1` → `AC-5.3.3` | `document-rules.spec.ts`, `app.e2e-spec.ts` | **Đạt** |
| **FR-5.4** Phát sự kiện đồng bộ sang trợ lý AI qua outbox | `AC-5.4.1` → `AC-5.4.4` | `leave-events.spec.ts`, `indexer.int.spec.ts` | **Đạt** |

### 4.6. UC6 – Trợ lý chính sách nội bộ (`16 AC` – `16 Đạt`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-6.3** Hỏi đáp RAG có trích dẫn, lọc quyền, chống prompt injection & che PII | `AC-6.3.1` → `AC-6.3.9` | `assistant.service.spec.ts`, `guards.spec.ts`, `answerer.int.spec.ts`, `route.spec.ts` | **Đạt** |
| **FR-6.4** ADMIN cấu hình nhà cung cấp LLM, mã hóa API key & fallback | `AC-6.4.1` → `AC-6.4.7` | `assistant-config.service.spec.ts`, `secret-box.spec.ts`, `config-store.int.spec.ts`, `anthropic.spec.ts`, `google.spec.ts`, `openai-compatible.spec.ts` | **Đạt** |

### 4.7. UC7 – Nhật ký kiểm toán (`15 AC` – `14 Đạt`, `1 cắt giảm`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-7.1** Ghi nhận mọi thao tác nghiệp vụ, che giá trị & gắn `traceId` | `AC-7.1.1` → `AC-7.1.4` | `employee-audit.spec.ts`, `tracing.spec.ts`, `TC-AUD-01` | **Đạt** |
| **FR-7.2** Bảng `audit.audit_log` chỉ thêm mới (append-only) | `AC-7.2.1` | Trigger DB + kiểm thử `seed-audit-volume.sql` (`audit-volume-report.md`) | **Đạt** |
| **FR-7.3** Tra cứu, lọc theo giờ VN, ẩn nghỉ phép với `ADMIN` | `AC-7.3.1` → `AC-7.3.8` | `audit-catalog.spec.ts`, `audit-period.spec.ts`, `measure-audit-volume.mjs` | **Đạt** |
| **FR-7.4** Audit sự kiện đăng nhập & cấp/thu hồi vai trò | `AC-7.4.1` → `AC-7.4.2` | `AC-7.4.2` đạt qua `role-access.spec.ts`; `AC-7.4.1` (audit đăng nhập IdP) cắt giảm cuối kỳ theo `requirements.md` | `AC-7.4.2` **Đạt**; `AC-7.4.1` *cắt giảm* |

### 4.8. UC8 – Đăng nhập, MFA và quản lý tài khoản (`45 AC` – `26 Đạt đầy đủ`, `12 đạt ở Local/chờ Staging`, `2 chưa đạt/chưa chốt`, `5 cắt giảm`)

| Yêu cầu | Danh sách AC | Cách kiểm chứng | Trạng thái |
|---|---|---|---|
| **FR-8.1** Đăng nhập OIDC + PKCE S256, phiên làm việc, kiểm token | `AC-8.1.1` → `AC-8.1.12` | `token-verifier.spec.ts`, `identity.service.spec.ts`, `security-test-cases.md` (`7 AC` đạt đầy đủ; `AC-8.1.2, 8.1.7, 8.1.8, 8.1.9` *chưa đạt ở S*; `AC-8.1.4` *chưa đạt ở L*) | `7/12` **Đạt**; `4` chờ S; `1` chưa đạt L |
| **FR-8.2** Luồng quên mật khẩu tự phục vụ | `AC-8.2.1` → `AC-8.2.5` | Ngoài phạm vi triển khai cuối kỳ (`requirements.md`) | `5/5` *cắt giảm cuối kỳ* |
| **FR-8.3** Tự động tạo/cập nhật tài khoản IdP khi tuyển mới/đổi email | `AC-8.3.1` → `AC-8.3.6` | `AC-8.3.5` đạt đầy đủ; `AC-8.3.1..8.3.4, 8.3.6` đạt ở Keycloak Local (`keycloak-admin.spec.ts`, `identity-sync.spec.ts`, `worker.e2e-spec.ts`), Staging chờ `infra/idp-account-lifecycle` | `1` **Đạt**; `5` **Đạt ở Local** (chờ S) |
| **FR-8.4** Khóa tài khoản ngay khi nghỉ việc & mở lại khi khôi phục | `AC-8.4.1` → `AC-8.4.3` | `AC-8.4.1` đạt đầy đủ; `AC-8.4.2`, `AC-8.4.3` đạt ở Local (`worker.e2e-spec.ts`), Staging chờ `infra/idp-account-lifecycle` | `1` **Đạt**; `2` **Đạt ở Local** (chờ S) |
| **FR-8.5** Xác thực hai lớp MFA TOTP | `AC-8.5.1` → `AC-8.5.5` | `AC-8.5.1` → `AC-8.5.3` đạt ở Keycloak Local (PR `#163`); `AC-8.5.4` đạt trên Cognito Staging (`tv4.duy@hr.local` xác thực TOTP thành công); `AC-8.5.5` *(chưa chốt cách làm đặt lại MFA ở S)* | `4/5` **Đạt**; `AC-8.5.5` *chưa chốt ở S* |
| **FR-8.6** Xem trạng thái tài khoản & gửi lại lời mời kích hoạt | `AC-8.6.1` → `AC-8.6.5` | `AC-8.6.1, 8.6.3, 8.6.4, 8.6.5` đạt đầy đủ (`identity.service.spec.ts`); `AC-8.6.2` đạt ở Local, Staging chờ `infra/idp-account-lifecycle` | `4/5` **Đạt**; `AC-8.6.2` **Đạt ở Local** (chờ S) |
| **FR-8.7** ADMIN cấp, thu hồi vai trò `HR`, `ADMIN` & kiểm toán | `AC-8.7.1` → `AC-8.7.9` | `role-access.spec.ts`, `app.e2e-spec.ts` | `9/9` **Đạt** |

---

## 5. Tổng hợp thực nghiệm trên môi trường Staging (07/12/2026)

Kết quả thực nghiệm trên môi trường **Staging** (`https://d2lu1u91xvflv5.cloudfront.net/api/v1`, commit `875cc875`, 2 ECS API tasks `512 CPU / 1024 MiB`, RDS `db.t4g.micro`) được đồng bộ giữa báo cáo này với [`load-test-staging-report.md`](load-test-staging-report.md) (PR `#181`), [`failure-drill-report.md`](failure-drill-report.md) (PR `#182`) và [`slo-dashboard-cost.md`](../cloud/slo-dashboard-cost.md) (PR `#187`):

### 5.1. Kiểm thử tải & hiệu năng (`M5` – ngày 07/12/2026)

| Kịch bản | Quy mô đo | Kết quả chính (Server-side ALB / X-Ray & Client E2E VN→SG) | Đánh giá SRS |
|---|---|---|---|
| **Smoke (`smoke`)** | `10 req/s × 30s` | `331` req (`200`: `302`, `201`: `26`), `0,00%` lỗi (`328/328` checks) | **Đạt** |
| **Tải chuẩn `NFR` (`Turn A2`)** | `50 req/s × 15m` (`50.814` req `k6` / `50.511` ALB req) | **ALB steady (`Period=900s`):** `p50 = 18,5 ms`, `p95 = 75,9 ms`, `p99 = 274,6 ms`, ALB `5xx = 0` (`100%` availability)<br>**X-Ray `GET` (`n=4.273`):** `p95 = 48,0 ms` (`< 300 ms`)<br>**X-Ray `POST` (`n=816`):** `p95 = 164,0 ms` (`< 500 ms`)<br>**Client E2E (`k6` VN→SG, gồm ~360 ms RTT):** Read `p95 = 435,41 ms`, Write `p95 = 554,21 ms`, Search `p95 = 445,66 ms`, Audit `p95 = 458,37 ms` (`0` lỗi `401`, `99,996%` E2E) | **Đạt NFR-1.1, NFR-1.2, NFR-1.3, NFR-2.4**<br>**NFR-2.1:** chưa có lượt sạch (`k6` `3,43%`, phần lớn là `400` do dữ liệu thử; nếu loại `400` còn `0,02%`) |
| **Failover (`Turn B`)** | `50 req/s × 5m`, dừng `1/2` task API lúc `22:45:55` | ECS thay task mới trong **`49,0s`** (`< 5 phút`); trong ~38s chạy 1 task `0,5 vCPU` (`api_cpu = 93,75%`) phát sinh **`7,46%` lỗi `503/504`** (`1.356 / 18.171` req), ổn định `0` `5xx` từ `22:48:00` | **Không đạt NFR-3.2** (`7,46%` lỗi `> 1%`; phần thời gian thay task `49,0s` đạt `< 5 phút`) |
| **Tăng tải 5× (`Turn C`)** | `10 → 50 → 100 → 250 req/s` (`2m`/bậc, `26.647` req) | `10 rps`: `0,0%` lỗi; `50 rps`: `0,18%` lỗi; `100 rps`: `1,16%` lỗi; `250 rps`: chạm trần `~82 req/s`, `api_cpu = 98,3%`, **`12,42%` lỗi** (`668` `503`), ALB `p95 = 12,07s` | **Không đạt** ở bậc `100–250 req/s` (bão hòa CPU API)<br>**NFR-2.2:** chưa chứng minh được do autoscaling chưa kịp kích hoạt trong bậc 2 phút |
| **Chỉ số liên quan (`SLI 4`, `SLI 5`)** | Đối chiếu SQS & toàn vẹn đơn nghỉ | **Email/SQS (`SLI 4`):** `ApproximateAgeOfOldestMessage` tối đa `4.006s` do SES Sandbox chặn `@hr.local` (`OutboxPending ≤ 6`, age `≤ 1s`)<br>**Toàn vẹn đơn nghỉ (`SLI 5`):** dữ liệu tải đã dọn trước khi xuất SQL đối chiếu độc lập | `SLI 4`: **Chưa đạt / chưa đo được**<br>`SLI 5`: **Chưa có số đối chiếu** |

### 5.2. Diễn tập xử lý sự cố trên Staging (`M4` – ngày 07/12/2026)

| Ca | Kịch bản diễn tập | Kết quả & mốc đo thực tế (GMT+7) | Đánh giá |
|---:|---|---|---|
| **1** | Tắt `notification`, gửi lặp 2 event cùng `eventId`, bật lại task | Đẩy tay 2 event vào SQS; xử lý 1 lần lúc `14:48:06.908Z`, bỏ qua bản trùng lúc `14:48:33.760Z`, queue về `0` (SES Sandbox chặn `@hr.local`, chưa kiểm luồng API nghiệp vụ chính lúc tắt service) | **Đạt một phần** (chống trùng & queue đạt) |
| **2** | Nhập LLM API key sai qua Admin Config (`AC-6.3.4`, `NFR-3.4`) | `/assistant/questions` trả fallback `HTTP 200` trong `2,68s ≤ 10s`; `/me` bình thường (`840 ms`) | **Đạt** |
| **3** | Tắt `assistant`, hỏi fallback & đẩy tài liệu chờ ở SQS | Fallback `1,09s`; bật lại task `14:53:11.859Z` tiêu thụ message chờ lúc `14:53:12.734Z` (tài liệu thử lỗi `Invalid PDF structure` nên chưa chứng minh được phần index) | **Đạt một phần** (fallback & queue đạt) |
| **4** | Kill `1/2` task ECS API khi đang tải `50 req/s` (`NFR-3.2`) | Thay task và đạt steady state sau **`49,0s < 5 phút`**, nhưng phát sinh **`7,46%` lỗi `503/504`** (`> 1%`) trong lúc 1 task `0,5 vCPU` gánh tải | **Không đạt NFR-3.2** (`7,46% > 1%`; phần thời gian thay task `49,0s` đạt) |
| **5** | Rollback `deploy-staging.yml` về `image_tag` cũ (`NFR-3.3`) | Hoàn tất sau **`3,80 phút < 15 phút`** (`228,1s`), `/health` trả đúng SHA cũ, đã roll-forward lại (chạy không tải nên chưa đo `5xx < 1%`) | **Đạt phần thời gian NFR-3.3** |
| **6** | Khôi phục RDS PITR sang instance mới (`NFR-4.1`, `NFR-4.2`) | `LatestRestorable=14:34:37Z`, tạo `14:40:33Z` (**RPO ≈ `6 phút` ≤ `1 giờ`**) → `available` `15:08:41Z` (**RTO `28m08s` ≤ `4 giờ`**), kiểm đếm DB mới thành công và đã xóa instance tạm | **Đạt NFR-4.1, NFR-4.2** |

### 5.3. Kết quả smoke test giao diện trên Staging (`M2` / `M8`)

* **Kiểm chứng giao diện người dùng (`UC8 → UC6` trên `https://d2lu1u91xvflv5.cloudfront.net`):** Đã thực hiện chạy luồng smoke test thủ công qua các màn hình chính bằng tài khoản Staging (`tv4.duy@hr.local` kèm MFA TOTP – `AC-8.5.4`):
  1. **Đăng nhập & MFA (`UC8`):** Xác thực OIDC/Cognito + TOTP thành công, nạp phiên làm việc (`GET /api/v1/me`) với vai trò `HR` — bằng chứng: [`evidence/m2-01-uc8-login-mfa.png`](evidence/m2-01-uc8-login-mfa.png).
  2. **Hồ sơ & Tổ chức (`UC1`, `UC2`):** Hiển thị đầy đủ thông tin hồ sơ cá nhân và danh bạ nhân sự — bằng chứng: [`evidence/m2-02-uc1-uc2-profile-org.png`](evidence/m2-02-uc1-uc2-profile-org.png).
  3. **Nghỉ phép (`UC3`, `UC4`):** Kiểm tra quỹ phép, tạo và tự hủy đơn nghỉ không lương hoạt động đúng luồng — bằng chứng: [`evidence/m2-03-uc3-uc4-leave.png`](evidence/m2-03-uc3-uc4-leave.png).
  4. **Kho tài liệu & Nhật ký kiểm toán (`UC5`, `UC7`):** Truy cập danh sách tài liệu và tra cứu nhật ký audit đúng phân quyền (`LEAVE_SUBMIT`, `LEAVE_CANCEL` kèm `traceId`) — bằng chứng: [`evidence/m2-04-uc5-uc7-docs-audit.png`](evidence/m2-04-uc5-uc7-docs-audit.png).
  5. **Trợ lý chính sách nội bộ (`UC6`):** Kiểm tra giao diện hỏi đáp trợ lý chính sách (phản hồi guardrail khi câu hỏi nằm ngoài tài liệu được cấp quyền, kèm cơ chế fallback `AC-6.3.4` đã kiểm chứng ngày `07/12/2026`) — bằng chứng: [`evidence/m2-05-uc6-assistant.png`](evidence/m2-05-uc6-assistant.png).
