<!-- claude-projects-attribution: {"github_login":"Acerchicken"} -->
_Requested by **Duong** · [project thread](https://claude.ai/code/project/chan_01N6yKpPguyMJVMCaa8FRVxN?thread=cmsg_01N6yKpPguyMJVMCaa8FRVxNQ2JWih1oVain2nY8CCLigW)_

## Vấn đề
Nghỉ cưới, tang, con kết hôn và nghỉ khi vợ sinh đang giới hạn **một đơn cho mỗi sự kiện**, và hạn mức áp cho đơn đó. Nhân viên cần nghỉ tang 1 ngày tuần này và 1 ngày tuần sau thì đơn thứ hai bị 409, nên buộc phải xin 3 ngày một lần. Ngược lại, đổi `eventDate` sang ngày khác là xin thêm được.

## Thay đổi
- Hạn mức là **tổng số ngày cho một sự kiện** (cùng nhân viên, loại phép, `eventDate`), cộng dồn các đơn chưa bị từ chối, chưa bị hủy. Điều 115 BLLĐ 2019 chỉ quy định số ngày cho mỗi sự kiện, không bắt nghỉ liền một lần.
- Vượt tổng thì trả 400 kèm `fields.endDate` "đã xin X ngày, còn Y ngày". Thai sản (tính theo tháng) vẫn một đơn mỗi lần sinh (409).
- Migration `LeaveEventCumulative`: bỏ unique index `ux_leave_request_event`, thêm index thường `ix_leave_request_event`. Tổng được kiểm trong transaction dưới khóa advisory theo chủ đơn có sẵn, nên hai đơn song song không cùng vượt.
- Form tạo đơn ghi "cộng dồn các đơn cùng ngày sự kiện".
- Docs: `leave-types-holidays.md` (3 ngày/sự kiện, ví dụ nghỉ tang, HR đối chiếu ngày sự kiện với giấy tờ), BR-01, TC-24, AC-3.1.4, AC-3.2.6, spec UC3 (E12, E13, 13.3, 13.5), `database-schema.md`.

## Kiểm thử
- Unit leave 43/43, e2e 155/155 (Postgres 16 local), `npm run lint` backend và frontend đều qua.
- e2e mới: 1 + 1 ngày hợp lệ, thêm 2 ngày bị 400 "còn 1 ngày", thêm 1 ngày hợp lệ.
- Migration chạy, revert, chạy lại đều qua.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01KbewUt3TzudcYNiL5j6csd
