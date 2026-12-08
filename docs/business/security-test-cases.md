# Ma trận ca kiểm thử phân quyền và bảo mật (Security Test Cases)

> Đây là tài liệu kiểm thử, dùng để kiểm chứng NFR-5 và ma trận phân quyền trong [SRS](../requirements/SRS.md). Mục lục bộ tài liệu nằm ở [`docs/README.md`](../README.md).

- **Phạm vi (rà 3/12/2026):** bảng này được viết ở tuần 9 và chỉ phủ các API có tới lúc đó (UC1 bản đầu, UC2 cơ bản, luồng nghỉ phép
  5 bước). Các API thêm sau được bổ sung ở mục 5 → 10 (SEC-59 → SEC-146, 3/12/2026, chưa chạy). Danh sách API hiện tại nằm ở [ma trận phân quyền](../security/access-control-matrix.md) và [`openapi.yaml`](../openapi.yaml).
- **Nguyên tắc:** Các API (trừ Health) đều yêu cầu token. Ca bị chặn đối với các API cho phép mọi Role sẽ được kiểm thử bằng thao tác không gửi token (401) hoặc thao tác ngoài phạm vi dữ liệu (403).

## 1. Hệ thống & Audit Log
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Health - Kiểm tra | Không token | `GET /api/v1/health` | `200 OK`, API public không cần token. |
| **SEC-02** | Health - Kiểm tra | Bất kỳ | `POST /api/v1/health` | `404/405`, lỗi sai HTTP Method. |
| **SEC-03** | Audit log - Tìm kiếm | `hr` | `GET /api/v1/audit-logs` | `200 OK`, trả về danh sách log. |
| **SEC-04** | Audit log - Tìm kiếm | `employee` | `GET /api/v1/audit-logs` | `403 Forbidden`, chỉ HR/ADMIN được xem. |

## 2. Tổ chức (Phòng ban & Chức danh)
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-05** | Phòng ban - Xem danh sách | `employee` | `GET /api/v1/departments` | `200 OK`, trả về danh sách phòng ban. |
| **SEC-06** | Phòng ban - Xem danh sách | Không token | `GET /api/v1/departments` | `401 Unauthorized`, yêu cầu đăng nhập. |
| **SEC-07** | Phòng ban - Xem cây | `manager` | `GET /api/v1/departments/tree` | `200 OK`, trả về toàn bộ cây. |
| **SEC-08** | Phòng ban - Xem cây | Không token | `GET /api/v1/departments/tree` | `401 Unauthorized`. |
| **SEC-09** | Phòng ban - Xem chi tiết | `hr` | `GET /api/v1/departments/{id}` | `200 OK`, trả về chi tiết phòng ban. |
| **SEC-10** | Phòng ban - Xem chi tiết | Không token | `GET /api/v1/departments/{id}` | `401 Unauthorized`. |
| **SEC-11** | Phòng ban - Tạo | `admin` | `POST /api/v1/departments` (Body: `{"unitType": "DEPARTMENT", "parentId": "<UUID đơn vị cha>", "name": "IT", "code": "IT01", "office": "Hanoi"}`; từ UC2 bắt buộc loại đơn vị và đơn vị cha, [ADR-14](../architecture/adr/ADR-14-org-unit-types.md)) | `201 Created`, tạo thành công. |
| **SEC-12** | Phòng ban - Tạo | `employee` | `POST /api/v1/departments` | `403 Forbidden`. |
| **SEC-13** | Phòng ban - Cập nhật | `hr` | `PATCH /api/v1/departments/{id}` (Body: `{"name": "HR"}`) | `200 OK`, cập nhật thành công. |
| **SEC-14** | Phòng ban - Cập nhật | `manager` | `PATCH /api/v1/departments/{id}` | `403 Forbidden`. |
| **SEC-15** | Chức danh - Xem danh sách | `employee` | `GET /api/v1/positions` | `200 OK`, trả danh sách chức danh. |
| **SEC-16** | Chức danh - Xem danh sách | Không token | `GET /api/v1/positions` | `401 Unauthorized`. |

## 3. Hồ sơ nhân viên
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-17** | Hồ sơ - Xem của tôi | `employee` | `GET /api/v1/me` | `200 OK`, trả về tài khoản và `employeeId`. |
| **SEC-18** | Hồ sơ - Xem của tôi | Không token | `GET /api/v1/me` | `401 Unauthorized`. |
| **SEC-19** | Danh bạ - Tìm kiếm | `manager` | `GET /api/v1/employees` | `200 OK`, trả danh sách nhân viên ACTIVE. |
| **SEC-20** | Danh bạ - Tìm kiếm | Không token | `GET /api/v1/employees` | `401 Unauthorized`. |
| **SEC-21** | Hồ sơ - Tạo mới | `hr` | `POST /api/v1/employees` (Body: `{"employeeCode":"E91270","fullName":"Nguyen Van Kiem Thu","workEmail":"sec21-e91270@hr.local","departmentId":"<UUID phòng ban>","positionId":"<UUID chức danh>","managerId":"<UUID của manager>","hireDate":"2026-11-01"}`) | `201 Created`, hồ sơ được tạo. |
| **SEC-22** | Hồ sơ - Tạo mới | `admin` | `POST /api/v1/employees` | `403 Forbidden`, admin không được cấp quyền. |
| **SEC-23** | Hồ sơ - Xem cơ bản | `employee` | `GET /api/v1/employees/{id_khác}` | `200 OK`, chỉ thấy cấp danh bạ. |
| **SEC-24** | Hồ sơ - Xem cơ bản | Không token | `GET /api/v1/employees/{id}` | `401 Unauthorized`. |
| **SEC-25** | Hồ sơ - Cập nhật | `employee` | `PATCH /api/v1/employees/{id_của_mình}` (Body: `{"phone": "0912345678", "version": <hiện tại>}`) | `403 Forbidden` (từ UC1 #86: chỉ HR sửa thẳng; nhân viên gửi `POST /api/v1/employees/{id}/change-requests`, HR duyệt, FR-1.2, FR-1.9). |
| **SEC-26** | Hồ sơ - Cập nhật | `employee` | `PATCH /api/v1/employees/{id_người_khác}` | `403 Forbidden`, không được sửa hồ sơ người khác. |
| **SEC-27** | Danh bạ - Cấp dưới | `manager` | `GET /api/v1/employees/{id}/direct-reports` | `200 OK`, trả danh sách cấp dưới. |
| **SEC-28** | Danh bạ - Cấp dưới | Không token | `GET /api/v1/employees/{id}/direct-reports` | `401 Unauthorized`. |
| **SEC-29** | Danh bạ - Thành viên PB | `employee` | `GET /api/v1/departments/{id}/members` | `200 OK`, trả danh sách thành viên. |
| **SEC-30** | Danh bạ - Thành viên PB | Không token | `GET /api/v1/departments/{id}/members` | `401 Unauthorized`. |
| **SEC-31** | Trường nhạy cảm - Xem | `hr` | `GET /api/v1/employees/{id}?include=sensitive` | `200 OK`, trả về `nationalId`. |
| **SEC-32** | Trường nhạy cảm - Xem | `admin` | `GET /api/v1/employees/{id}?include=sensitive` | `403 Forbidden`. |
| **SEC-33** | Trường nhạy cảm - Cập nhật| `hr` | `PATCH /api/v1/employees/{id}` (Body: `{"nationalId": "012345678912"}`) | `200 OK`. |
| **SEC-34** | Trường nhạy cảm - Cập nhật| `manager` | `PATCH /api/v1/employees/{id}` (Body: `{"nationalId": "012345678912"}`) | `403 Forbidden`. |

## 4. Nghỉ phép
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-35** | Loại phép - Xem DS | `employee` | `GET /api/v1/leave-types` | `200 OK`. |
| **SEC-36** | Loại phép - Xem DS | Không token | `GET /api/v1/leave-types` | `401 Unauthorized`. |
| **SEC-37** | Ngày lễ - Xem DS | `hr` | `GET /api/v1/leave-holidays` | `200 OK`. |
| **SEC-38** | Ngày lễ - Xem DS | Không token | `GET /api/v1/leave-holidays` | `401 Unauthorized`. |
| **SEC-39** | Số dư - Xem của mình | `employee` | `GET /api/v1/leave-balances/me` | `200 OK`. |
| **SEC-40** | Số dư - Xem của mình | Không token | `GET /api/v1/leave-balances/me` | `401 Unauthorized`. |
| **SEC-41** | Đơn - Tạo/gửi | `employee` | `POST /api/v1/leave-requests` (Body: `{"leaveType":"ANNUAL","startDate":"2026-12-14","endDate":"2026-12-14","reason":"Kiem thu phan quyen"}`, header `Idempotency-Key`) | `201 Created`. |
| **SEC-42** | Đơn - Tạo/gửi | Không token | `POST /api/v1/leave-requests` | `401 Unauthorized`. |
| **SEC-43** | Đơn - Xem của mình | `employee` | `GET /api/v1/leave-requests/me` | `200 OK`. |
| **SEC-44** | Đơn - Xem của mình | Không token | `GET /api/v1/leave-requests/me` | `401 Unauthorized`. |
| **SEC-45** | Đơn - DS chờ duyệt | `manager` | `GET /api/v1/leave-requests/pending-approval` | `200 OK`. |
| **SEC-46** | Đơn - DS chờ duyệt | `employee` | `GET /api/v1/leave-requests/pending-approval` | `403 Forbidden`. |
| **SEC-47** | Đơn - DS toàn hệ thống | `hr` | `GET /api/v1/leave-requests` | `200 OK`. |
| **SEC-48** | Đơn - DS toàn hệ thống | `manager` | `GET /api/v1/leave-requests` | `403 Forbidden`. |
| **SEC-49** | Đơn - Xem chi tiết | `manager` (Quản lý trực tiếp) | `GET /api/v1/leave-requests/{id}` | `200 OK`. |
| **SEC-50** | Đơn - Xem chi tiết | `employee` (Không phải chủ đơn) | `GET /api/v1/leave-requests/{id}` | `403 Forbidden`. |
| **SEC-51** | Đơn - Duyệt | `manager` (Quản lý trực tiếp) | `POST /api/v1/leave-requests/{id}/approve` (Body: `{"version":1,"comment":"Dong y duyet"}`) | `200 OK`. |
| **SEC-52** | Đơn - Duyệt | `hr` | `POST /api/v1/leave-requests/{id}/approve` | `403 Forbidden`. |
| **SEC-53** | Đơn - Từ chối | `manager` (Quản lý trực tiếp) | `POST /api/v1/leave-requests/{id}/reject` (Body: `{"version":1,"comment":"Tu choi do trung lich"}`) | `200 OK`. |
| **SEC-54** | Đơn - Từ chối | `admin` | `POST /api/v1/leave-requests/{id}/reject` | `403 Forbidden`. |
| **SEC-55** | Đơn - Hủy | `employee` (Chủ đơn) | `POST /api/v1/leave-requests/{id}/cancel` (Body: `{"version":1,"comment":"Da thu xep duoc cong viec"}`) | `200 OK`. |
| **SEC-56** | Đơn - Hủy | `manager` | `POST /api/v1/leave-requests/{id}/cancel` | `403 Forbidden`. |
| **SEC-57** | Đơn - HR hoàn tất | `hr` | `POST /api/v1/leave-requests/{id}/complete` (Body: `{"version":2,"comment":"Da cap nhat he thong"}`) | `200 OK`. |
| **SEC-58** | Đơn - HR hoàn tất | `manager` | `POST /api/v1/leave-requests/{id}/complete` | `403 Forbidden`. |

> **Trạng thái các ca SEC-59 → SEC-146:** các ca được viết ngày 3/12/2026 từ [ma trận phân quyền](../security/access-control-matrix.md) và `@Roles(...)` ở controller; **chưa chạy**. Kết quả chạy thật được ghi ở biên bản kiểm thử riêng (như [tuần 9](test-report-tuan-09.md)), không ghi vào bảng này. Ca nào ma trận chưa nêu mã lỗi chính xác thì ghi "bị từ chối"; TV4 chốt mã khi chạy.

## 5. Hồ sơ nhân viên mở rộng (UC1, thêm sau tuần 9)
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-59** | Hồ sơ - Trang mặc định | `employee` | `GET /api/v1/employees/{id_của_mình}/summary` | 200 OK, mức danh bạ cộng các mục được xem. |
| **SEC-60** | Hồ sơ - Trang mặc định | Không token | `GET /api/v1/employees/{id}/summary` | 401 Unauthorized. |
| **SEC-61** | Mục hồ sơ - Xem | `employee` | `GET /api/v1/employees/{id_người_khác}/profile/salary` | 404 Not Found, mục ngoài quyền xem không lộ sự tồn tại. |
| **SEC-62** | Mục hồ sơ - HR thêm dòng | `hr` | `POST /api/v1/employees/{id}/profile/{section}` (Body theo mô tả mục) | 201 Created, audit `PROFILE_ITEM_*`. |
| **SEC-63** | Mục hồ sơ - HR thêm dòng | `employee` | `POST /api/v1/employees/{id_của_mình}/profile/{section}` | 403 Forbidden, nhân viên dùng yêu cầu cập nhật. |
| **SEC-64** | Hợp đồng sắp hết hạn | `hr` | `GET /api/v1/contracts/expiring` | 200 OK. |
| **SEC-65** | Hợp đồng sắp hết hạn | `manager` | `GET /api/v1/contracts/expiring` | 403 Forbidden. |
| **SEC-66** | Yêu cầu cập nhật - Gửi | `employee` | `POST /api/v1/employees/{id_của_mình}/change-requests` (header `Idempotency-Key`) | 201 Created, yêu cầu `PENDING`, hồ sơ chưa đổi. |
| **SEC-67** | Yêu cầu cập nhật - Gửi | `employee` | `POST /api/v1/employees/{id_người_khác}/change-requests` | Bị từ chối (chỉ chủ hồ sơ), không tạo yêu cầu. |
| **SEC-68** | Yêu cầu cập nhật - Danh sách | `hr` | `GET /api/v1/change-requests` | 200 OK. |
| **SEC-69** | Yêu cầu cập nhật - Danh sách | `employee` | `GET /api/v1/change-requests` | 403 Forbidden. |
| **SEC-70** | Yêu cầu cập nhật - Duyệt | `hr` | `POST /api/v1/change-requests/{requestId}/approve` (Body `baseVersion`) | 200 OK, hồ sơ được ghi; `baseVersion` lệch trả 409. |
| **SEC-71** | Yêu cầu cập nhật - Duyệt | `manager` | `POST /api/v1/change-requests/{requestId}/approve` | 403 Forbidden. |
| **SEC-72** | File hồ sơ - Tải xuống | `hr` | `GET /api/v1/employees/{id}/files/{fileId}/download` | 200 OK, file đi qua API. |
| **SEC-73** | File hồ sơ - Tải xuống | `manager` (quản lý trực tiếp) | `GET /api/v1/employees/{id}/files/{fileId}/download` | 404 Not Found, quản lý không được xem file. |
| **SEC-74** | File hồ sơ - Xóa trực tiếp | `hr` | `DELETE /api/v1/employees/{id}/files/{fileId}` | 200/204, file bị gắn xóa. |
| **SEC-75** | File hồ sơ - Xóa trực tiếp | `employee` | `DELETE /api/v1/employees/{id_của_mình}/files/{fileId}` | 403 Forbidden. |
| **SEC-76** | Nhật ký hồ sơ | `employee` | `GET /api/v1/employees/{id_của_mình}/history` | 200 OK, không có giá trị trường. |
| **SEC-77** | Nhật ký hồ sơ | `manager` (quản lý trực tiếp) | `GET /api/v1/employees/{id}/history` | 403 Forbidden. |
| **SEC-78** | Nghỉ việc - Ảnh hưởng | `hr` | `GET /api/v1/employees/{id}/termination-impact` | 200 OK. |
| **SEC-79** | Nghỉ việc - Ảnh hưởng | `admin` | `GET /api/v1/employees/{id}/termination-impact` | 403 Forbidden. |
| **SEC-80** | Điều chuyển - Tạo | `hr` | `POST /api/v1/employees/{id}/transfers` (Body: đơn vị, chức danh, quản lý, `effectiveDate`) | 201 Created. |
| **SEC-81** | Điều chuyển - Tạo | `manager` | `POST /api/v1/employees/{id}/transfers` | 403 Forbidden. |
| **SEC-82** | Điều chuyển - Xem, hủy | `hr` | `GET /api/v1/employees/{id}/transfers` | 200 OK. |
| **SEC-83** | Điều chuyển - Xem, hủy | `employee` | `GET /api/v1/employees/{id}/transfers` | 403 Forbidden. |
| **SEC-84** | Chức danh - Tạo | `hr` | `POST /api/v1/positions` | 201 Created. |
| **SEC-85** | Chức danh - Tạo | `admin` | `POST /api/v1/positions` | 403 Forbidden, chỉ HR. |

## 6. Tài khoản đăng nhập và vai trò (UC8)
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-86** | Tài khoản của hồ sơ - Xem | `hr` | `GET /api/v1/employees/{id}/account` | 200 OK, không có mật khẩu hay MFA. |
| **SEC-87** | Tài khoản của hồ sơ - Xem | `admin` | `GET /api/v1/employees/{id}/account` | 403 Forbidden. |
| **SEC-88** | Tài khoản của hồ sơ - Mời | `hr` | `POST /api/v1/employees/{id}/account/invite` | 200 OK khi trạng thái `NONE`, `INVITED`, `FAILED`; trạng thái khác 409. |
| **SEC-89** | Tài khoản của hồ sơ - Mời | `employee` | `POST /api/v1/employees/{id}/account/invite` | 403 Forbidden. |
| **SEC-90** | Vai trò - Xem danh sách | `admin` | `GET /api/v1/admin/role-assignments` | 200 OK, chỉ dòng `HR`, `ADMIN`. |
| **SEC-91** | Vai trò - Xem danh sách | `hr` | `GET /api/v1/admin/role-assignments` | 403 Forbidden. |
| **SEC-92** | Vai trò - Cấp | `admin` | `POST /api/v1/admin/role-assignments` (cấp cho người khác, có lý do) | 201 Created, audit `ROLE_GRANT`. |
| **SEC-93** | Vai trò - Cấp | `admin` | `POST /api/v1/admin/role-assignments` (cấp cho chính mình) | 403 Forbidden. |
| **SEC-94** | Vai trò - Cấp | `hr` | `POST /api/v1/admin/role-assignments` | 403 Forbidden. |
| **SEC-95** | Vai trò - Thu hồi | `admin` | `DELETE /api/v1/admin/role-assignments/{userId}/{role}` (người khác) | 200/204, audit `ROLE_REVOKE`. |
| **SEC-96** | Vai trò - Thu hồi | `admin` | `DELETE /api/v1/admin/role-assignments/{userId}/ADMIN` (ADMIN cuối còn hoạt động) | 409 Conflict. |

## 7. Nghỉ phép bổ sung (UC3, UC4)
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-97** | Số dư - Của người khác | `manager` | `GET /api/v1/leave-balances?employeeId={cấp_dưới_trực_tiếp}` | 200 OK, không có `baseDays`, `note`. |
| **SEC-98** | Số dư - Của người khác | `manager` | `GET /api/v1/leave-balances?employeeId={không_phải_cấp_dưới}` | Bị từ chối, không trả số dư. |
| **SEC-99** | Số dư - Chỉnh mức nền | `hr` | `PUT /api/v1/leave-balances/{employeeId}/{leaveType}/{year}` (Body `version`) | 200 OK, audit `LEAVE_BALANCE_ADJUST`. |
| **SEC-100** | Số dư - Chỉnh mức nền | `manager` | `PUT /api/v1/leave-balances/{employeeId}/{leaveType}/{year}` | 403 Forbidden. |
| **SEC-101** | Đơn - Tạo hộ | `hr` | `POST /api/v1/leave-requests` (Body `employeeId` người khác) | 201 Created, số dư của chủ đơn bị giữ chỗ. |
| **SEC-102** | Đơn - Tạo hộ | `employee` | `POST /api/v1/leave-requests` (Body `employeeId` người khác) | 403 Forbidden. |
| **SEC-103** | Đơn - Tạo hộ | `manager` | `POST /api/v1/leave-requests` (Body `employeeId` không phải cấp dưới trực tiếp) | 403 Forbidden. |
| **SEC-104** | Đơn - Chờ HR | `hr` | `GET /api/v1/leave-requests/pending-hr` | 200 OK. |
| **SEC-105** | Đơn - Chờ HR | `manager` | `GET /api/v1/leave-requests/pending-hr` | 403 Forbidden. |
| **SEC-106** | Đơn - HR duyệt thêm | `hr` (không phải chủ đơn) | `POST /api/v1/leave-requests/{id}/hr-approve` (đơn `PENDING_HR`) | 200 OK, đơn `APPROVED`. |
| **SEC-107** | Đơn - HR duyệt thêm | `hr` (chủ đơn) | `POST /api/v1/leave-requests/{id}/hr-approve` | 403 Forbidden, không tự duyệt đơn của mình. |
| **SEC-108** | Đơn - HR duyệt thêm | `manager` | `POST /api/v1/leave-requests/{id}/hr-approve` | 403 Forbidden. |
| **SEC-109** | Đơn - HR từ chối | `hr` | `POST /api/v1/leave-requests/{id}/hr-reject` (không có `comment`) | 400 Bad Request, bắt buộc lý do. |
| **SEC-110** | Đơn - Đề nghị hủy | `employee` (chủ đơn) | `POST /api/v1/leave-requests/{id}/cancel-request` (đơn `APPROVED`, trước `startDate`) | 200 OK, đơn vẫn `APPROVED`, ghi đề nghị. |
| **SEC-111** | Đơn - Đề nghị hủy | `manager` | `POST /api/v1/leave-requests/{id}/cancel-request` (đơn của người khác) | 403 Forbidden. |
| **SEC-112** | Đơn - Xác nhận hủy | `manager` (quản lý trực tiếp) | `POST /api/v1/leave-requests/{id}/cancel-request/approve` | 200 OK, đơn `CANCELLED`, trả `pending`. |
| **SEC-113** | Đơn - Xác nhận hủy | `employee` | `POST /api/v1/leave-requests/{id}/cancel-request/approve` | 403 Forbidden. |
| **SEC-114** | Người duyệt thay - Tạo | `hr` | `POST /api/v1/leave-delegations` | 201 Created, audit `DELEGATION_CREATE`. |
| **SEC-115** | Người duyệt thay - Tạo | `manager` | `POST /api/v1/leave-delegations` | 403 Forbidden. |
| **SEC-116** | Người duyệt thay - Duyệt | `manager` (người thay, trong khoảng ngày) | `POST /api/v1/leave-requests/{id}/approve` (đơn của cấp dưới người vắng) | 200 OK. |
| **SEC-117** | Người duyệt thay - Duyệt | `manager` (người thay, ngoài khoảng ngày) | `POST /api/v1/leave-requests/{id}/approve` | 403 Forbidden. |
| **SEC-118** | Ngày lễ - Thêm | `hr` | `POST /api/v1/leave-holidays` | 201 Created, không tự sửa đơn đã gửi. |
| **SEC-119** | Ngày lễ - Thêm | `employee` | `POST /api/v1/leave-holidays` | 403 Forbidden. |
| **SEC-120** | Đơn - Tính lại theo lịch lễ | `hr` | `GET /api/v1/leave-requests/affected-by-holidays` và `POST /api/v1/leave-requests/{id}/recalculate` | 200 OK. |
| **SEC-121** | Đơn - Tính lại theo lịch lễ | `manager` | `POST /api/v1/leave-requests/{id}/recalculate` | 403 Forbidden. |

## 8. Kho tài liệu (UC5)
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-122** | Tài liệu - Danh sách | `employee` | `GET /api/v1/documents` | 200 OK, chỉ tài liệu trong phạm vi. |
| **SEC-123** | Tài liệu - Danh sách | Không token | `GET /api/v1/documents` | 401 Unauthorized. |
| **SEC-124** | Tài liệu - Danh sách | `admin` (không gắn hồ sơ) | `GET /api/v1/documents` | 200 OK, danh sách rỗng. |
| **SEC-125** | Tài liệu - Chi tiết | `employee` (ngoài phạm vi) | `GET /api/v1/documents/{id}` | 404 Not Found, như không tồn tại. |
| **SEC-126** | Tài liệu - Tải xuống | `employee` (trong phạm vi) | `GET /api/v1/documents/{id}/download` | 200 OK, file đi qua API. |
| **SEC-127** | Tài liệu - Tải xuống | `employee` (ngoài phạm vi, hoặc vừa chuyển đơn vị) | `GET /api/v1/documents/{id}/download` | 404 Not Found, không phát link tải. |
| **SEC-128** | Kho - Quản lý | `hr` | `GET /api/v1/documents/manage` | 200 OK, thấy cả tài liệu đã ẩn. |
| **SEC-129** | Kho - Quản lý | `employee` | `GET /api/v1/documents/manage` | 403 Forbidden. |
| **SEC-130** | Kho - Tạo | `hr` | `POST /api/v1/documents` (PDF/DOCX ≤ 20 MiB, có phạm vi) | 201 Created. |
| **SEC-131** | Kho - Tạo | `employee` | `POST /api/v1/documents` | 403 Forbidden. |
| **SEC-132** | Kho - Tạo | `admin` | `POST /api/v1/documents` | 403 Forbidden. |
| **SEC-133** | Kho - Ẩn, khôi phục | `hr` | `POST /api/v1/documents/{id}/hide` | 200 OK, tài liệu biến khỏi danh sách của mọi người. |
| **SEC-134** | Kho - Ẩn, khôi phục | `manager` | `POST /api/v1/documents/{id}/hide` | 403 Forbidden. |

## 9. Trợ lý chính sách (UC6)
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-135** | Trợ lý - Hỏi | `employee` | `POST /api/v1/assistant/questions` (Body `question`) | 200 OK, có trích dẫn tài liệu trong phạm vi. |
| **SEC-136** | Trợ lý - Hỏi | Không token | `POST /api/v1/assistant/questions` | 401 Unauthorized. |
| **SEC-137** | Trợ lý - Hỏi | `employee` | `POST /api/v1/assistant/questions` lần thứ 11 trong 1 phút | 429 Too Many Requests, kèm `Retry-After`. |
| **SEC-138** | Cấu hình AI - Xem | `admin` | `GET /api/v1/admin/assistant-config` | 200 OK, chỉ 4 ký tự cuối của API key. |
| **SEC-139** | Cấu hình AI - Xem | `hr` | `GET /api/v1/admin/assistant-config` | 403 Forbidden. |
| **SEC-140** | Cấu hình AI - Sửa | `admin` | `PUT /api/v1/admin/assistant-config` (Body `version`) | 200 OK, audit không chứa key; `version` cũ 409. |
| **SEC-141** | Cấu hình AI - Sửa | `hr` | `PUT /api/v1/admin/assistant-config` | 403 Forbidden. |
| **SEC-142** | Cấu hình AI - Kiểm tra kết nối | `admin` | `POST /api/v1/admin/assistant-config/test` | 200 OK, không lưu key gửi kèm. |
| **SEC-143** | Cấu hình AI - Kiểm tra kết nối | `employee` | `POST /api/v1/admin/assistant-config/test` | 403 Forbidden. |

## 10. Phiên đăng nhập và tài khoản (UC8, ADR-18)
| Mã TC | Dòng ma trận | Tài khoản | Request (Method + Endpoint + Body) | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-144** | Phiên - Token | Token hết hạn hoặc sai chữ ký | `GET /api/v1/me` | 401 Unauthorized. |
| **SEC-145** | Phiên - Nghỉ việc | Tài khoản gắn hồ sơ `TERMINATED` | `GET /api/v1/me` và mọi API khác | 403 Forbidden (AC-1.7.2). |
| **SEC-146** | Phiên - Claim vai trò | Token có claim nhóm `admin` nhưng database không cấp vai trò | `GET /api/v1/admin/role-assignments` | 403 Forbidden, claim vai trò trong token bị bỏ qua ([ADR-18](../architecture/adr/ADR-18-authorization.md)). |
