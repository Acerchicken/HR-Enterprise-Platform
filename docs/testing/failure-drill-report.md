# Biên bản diễn tập xử lý sự cố trên Staging (M4)

> **Mốc:** M4 | **Người lập:** TV4 (Duy Vũ Khánh) phối hợp TV3 | **Ngày lập:** 06/12/2026 | **Nhánh:** `docs/test-report-failure`

## 1. Mục tiêu và phạm vi diễn tập

Biên bản ghi nhận quy trình phản ứng, hành vi hệ thống và khả năng phục hồi khi xảy ra 6 kịch bản sự cố hạ tầng/dịch vụ/cấu hình trên môi trường **Staging** của **HRHelper**. Các mốc thời gian, log và ảnh chụp thực tế từ phía vận hành AWS Staging sẽ được bổ sung/đối chiếu trực tiếp khi TV3 bàn giao.

| STT | Kịch bản sự cố | Thành phần tác động | Hành vi kỳ vọng & phục hồi | Trạng thái ghi nhận |
|---:|---|---|---|---|
| 1 | Tắt dịch vụ `notification` | ECS `notification` / SQS | Đơn nghỉ phép vẫn xử lý bình thường; thông báo xếp hàng/chờ gửi lại không làm kẹt luồng chính | Đã lên kịch bản `[Chờ TV3 cập nhật mốc giờ/ảnh/log]` |
| 2 | Cấu hình sai khóa LLM (`API key`) | `services/assistant` / LLM config | Trả lỗi cấu hình/fallback rõ ràng, không làm sập toàn bộ API/Assistant | Đã lên kịch bản `[Chờ TV3 cập nhật mốc giờ/ảnh/log]` |
| 3 | Tắt dịch vụ `assistant` | ECS `assistant` | Các chức năng cốt lõi (`UC1`–`UC5`, `UC7`, `UC8`) vẫn hoạt động; tính năng hỏi đáp AI báo lỗi dịch vụ gọn gàng | Đã lên kịch bản `[Chờ TV3 cập nhật mốc giờ/ảnh/log]` |
| 4 | Dừng 1 task của dịch vụ `api` | ECS `api` (`api_min_tasks = 2`) | ALB/ECS duy trì phục vụ qua task còn lại, tỷ lệ lỗi giữ mức thấp (`< 1%`) và tự khôi phục số task | Đã lên kịch bản `[Chờ TV3 cập nhật mốc giờ/ảnh/log]` |
| 5 | Rollback `image_tag` phiên bản | ECS task definitions | Khôi phục về bản image ổn định trước đó, `/api/v1/health` trả `200 OK` | Đã lên kịch bản `[Chờ TV3 cập nhật mốc giờ/ảnh/log]` |
| 6 | Khôi phục PITR cơ sở dữ liệu RDS | Amazon RDS (PostgreSQL) | Khôi phục điểm thời gian trước sự cố và xác minh tính toàn vẹn dữ liệu & audit log | Đã lên kịch bản `[Chờ TV3 cập nhật mốc giờ/ảnh/log]` |

---

## 2. Chi tiết từng ca diễn tập

### Ca 1: Tắt dịch vụ `notification`
* **Thời điểm bắt đầu / kết thúc:** `[Chờ TV3 cập nhật mốc giờ]`
* **Thao tác gây sự cố & phục hồi:** Dừng task/service `notification` trên Staging, tạo/duyệt đơn nghỉ phép kiểm tra luồng nghiệp vụ, sau đó bật lại `notification`.
* **Kết quả quan sát & bằng chứng:** `[Chờ TV3 cập nhật log / ảnh chụp màn hình]`

### Ca 2: Cấu hình sai khóa LLM (`API key`)
* **Thời điểm bắt đầu / kết thúc:** `[Chờ TV3 cập nhật mốc giờ]`
* **Thao tác gây sự cố & phục hồi:** Cập nhật khóa LLM không hợp lệ trên cấu hình `assistant`, gửi câu hỏi thử nghiệm, sau đó khôi phục khóa hợp lệ.
* **Kết quả quan sát & bằng chứng:** `[Chờ TV3 cập nhật log / ảnh chụp màn hình]`

### Ca 3: Tắt dịch vụ `assistant`
* **Thời điểm bắt đầu / kết thúc:** `[Chờ TV3 cập nhật mốc giờ]`
* **Thao tác gây sự cố & phục hồi:** Dừng service `assistant` trên ECS Staging, kiểm tra các route API/UI chính và route trợ lý AI, sau đó bật lại `assistant`.
* **Kết quả quan sát & bằng chứng:** `[Chờ TV3 cập nhật log / ảnh chụp màn hình]`

### Ca 4: Dừng 1 task của dịch vụ `api`
* **Thời điểm bắt đầu / kết thúc:** `[Chờ TV3 cập nhật mốc giờ]`
* **Thao tác gây sự cố & phục hồi:** Khi `api` có tối thiểu 2 task đang chạy, thực hiện dừng 1 task (`aws ecs stop-task`) trong lúc có lưu lượng truy cập và theo dõi ECS tự khởi động lại task thay thế.
* **Kết quả quan sát & bằng chứng:** `[Chờ TV3 cập nhật kết quả k6 / CloudWatch / ảnh chụp]`

### Ca 5: Rollback `image_tag` phiên bản
* **Thời điểm bắt đầu / kết thúc:** `[Chờ TV3 cập nhật mốc giờ]`
* **Thao tác gây sự cố & phục hồi:** Triển khai lại `image_tag` trước đó cho dịch vụ trên Staging và kiểm tra `/api/v1/health` cùng luồng đăng nhập/API.
* **Kết quả quan sát & bằng chứng:** `[Chờ TV3 cập nhật log ECS / ảnh chụp màn hình]`

### Ca 6: Khôi phục PITR cơ sở dữ liệu RDS
* **Thời điểm bắt đầu / kết thúc:** `[Chờ TV3 cập nhật mốc giờ]`
* **Thao tác gây sự cố & phục hồi:** Thực hiện Point-in-Time Recovery (PITR) trên RDS Staging về mốc thời gian xác định và kiểm tra kết nối backend + dữ liệu bảng nghiệp vụ / `audit.audit_log`.
* **Kết quả quan sát & bằng chứng:** `[Chờ TV3 cập nhật mốc giờ khôi phục / ảnh chụp RDS]`