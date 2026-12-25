import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Nghỉ theo sự kiện tính hạn mức cộng dồn (8/12/2026): một sự kiện (nhân viên, loại phép, `event_date`) được nhiều đơn,
 * miễn tổng số ngày không vượt `max_days_per_event` (kiểm ở service, dưới khóa advisory theo chủ đơn).
 * Chỉ loại tính theo tháng (thai sản, `max_months_per_event`) vẫn một đơn còn hiệu lực mỗi sự kiện. Partial index không
 * join được `leave_type`, nên index mới chỉ giữ ràng buộc ở service; index cũ bị bỏ.
 */
export class LeaveEventCumulative1733200000000 implements MigrationInterface {
  name = "LeaveEventCumulative1733200000000";

  async up(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS leave.ux_leave_request_event`);
    await q.query(`CREATE INDEX ix_leave_request_event ON leave.leave_request (employee_id, leave_type_id, event_date)
      WHERE event_date IS NOT NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS leave.ix_leave_request_event`);
    await q.query(`CREATE UNIQUE INDEX ux_leave_request_event ON leave.leave_request (employee_id, leave_type_id, event_date)
      WHERE event_date IS NOT NULL AND status IN ('SUBMITTED','PENDING_HR','APPROVED','COMPLETED')`);
  }
}
