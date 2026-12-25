-- Seed audit 3 năm (~3,75 triệu bản ghi) để đo NFR-2.4 (M15 tuần 13). CHỈ CHẠY TRÊN DB LOCAL.
--
--   PGOPTIONS='-c hr.allow_audit_seed=yes' psql "postgresql://hr:hr@localhost:5432/hr" -f backend/scripts/seed-audit-volume.sql
--
-- Cần chạy `npm run seed` trước (lấy nhân viên, đơn vị, chức danh thật làm đối tượng). Bảng audit append-only (trigger chặn
-- UPDATE, DELETE, TRUNCATE), nên muốn bỏ dữ liệu này thì tạo lại DB local (`docker compose down -v`).
--
-- Phân bố (ước lượng cho 2.000 nhân viên, ~3.400 bản ghi mỗi ngày): đơn nghỉ 45 %, số dư phép 5 %, hồ sơ nhân viên 38 %,
-- tài liệu 5 %, đơn vị, chức danh, ngày lễ, ủy quyền, tài khoản, role 7 %. Thời điểm rải đều 3 năm tới hiện tại, chèn theo thứ tự
-- thời gian như dữ liệu thật (id tăng cùng `at`, đúng giả định của chỉ mục BRIN `ix_audit_at`).
\set ON_ERROR_STOP on
\timing on

DO $$
BEGIN
  IF coalesce(current_setting('hr.allow_audit_seed', true), '') <> 'yes' THEN
    RAISE EXCEPTION 'Từ chối: đặt PGOPTIONS=''-c hr.allow_audit_seed=yes'' để xác nhận đây là DB local';
  END IF;
  IF (SELECT count(*) FROM employee.employee) = 0 THEN
    RAISE EXCEPTION 'Chưa có nhân viên: chạy npm run seed trước';
  END IF;
END $$;

\if :{?rows}
\else
  \set rows 3750000
\endif

BEGIN;

CREATE TEMP TABLE emp ON COMMIT DROP AS
  SELECT row_number() OVER (ORDER BY id) AS k, id FROM employee.employee;
CREATE TEMP TABLE hr_actor ON COMMIT DROP AS
  SELECT row_number() OVER (ORDER BY ua.employee_id) AS k, ua.employee_id AS id
  FROM iam.user_account ua JOIN iam.role_assignment r ON r.user_id = ua.id WHERE r.role IN ('HR', 'ADMIN') AND ua.employee_id IS NOT NULL;
CREATE TEMP TABLE dept ON COMMIT DROP AS SELECT row_number() OVER (ORDER BY id) AS k, id FROM org.department;
CREATE TEMP TABLE pos ON COMMIT DROP AS SELECT row_number() OVER (ORDER BY id) AS k, id FROM org.position;
ALTER TABLE emp ADD PRIMARY KEY (k);
ALTER TABLE hr_actor ADD PRIMARY KEY (k);
ALTER TABLE dept ADD PRIMARY KEY (k);
ALTER TABLE pos ADD PRIMARY KEY (k);
SELECT (SELECT count(*) FROM emp) AS n_emp, (SELECT count(*) FROM hr_actor) AS n_hr,
       (SELECT count(*) FROM dept) AS n_dept, (SELECT count(*) FROM pos) AS n_pos \gset

INSERT INTO audit.audit_log (actor_id, action, entity_type, entity_id, changed_fields, ip, trace_id, at)
SELECT
  CASE WHEN g.who = 'hr' THEN (SELECT id FROM hr_actor WHERE k = 1 + g.r2 % :n_hr)
       WHEN g.who = 'system' THEN NULL
       ELSE (SELECT id FROM emp WHERE k = 1 + g.r2 % :n_emp) END,
  g.action,
  g.entity_type,
  CASE g.entity_type
    WHEN 'employee' THEN (SELECT id::text FROM emp WHERE k = 1 + g.r3 % :n_emp)
    WHEN 'leave_balance' THEN (SELECT id::text FROM emp WHERE k = 1 + g.r3 % :n_emp)
    -- ~25 đơn mỗi nhân viên mỗi năm, mỗi đơn 3–4 dòng audit: khoảng 150 nghìn đơn trong 3 năm
    WHEN 'leave_request' THEN md5('leave-request-' || (g.r3 % 150000))::uuid::text
    WHEN 'document' THEN md5('document-' || (g.r3 % 300))::uuid::text
    WHEN 'department' THEN (SELECT id::text FROM dept WHERE k = 1 + g.r3 % :n_dept)
    WHEN 'position' THEN (SELECT id::text FROM pos WHERE k = 1 + g.r3 % :n_pos)
    ELSE md5(g.entity_type || '-' || (g.r3 % 2000))::uuid::text
  END,
  CASE g.entity_type
    WHEN 'employee' THEN jsonb_build_object('section', (ARRAY['personal', 'contact', 'job', 'bank'])[1 + g.r3 % 4], 'seed', 'audit-volume')
    WHEN 'leave_request' THEN jsonb_build_object('days', 1 + g.r3 % 5, 'seed', 'audit-volume')
    ELSE jsonb_build_object('seed', 'audit-volume')
  END,
  CASE WHEN g.who = 'system' THEN NULL ELSE '10.0.' || (g.r2 % 250) || '.' || (g.r3 % 250) END,
  md5(g.n::text),
  g.at
FROM (
  SELECT
    n,
    now() - interval '3 years' + (interval '3 years' * (n::float8 / :rows)) AS at,
    -- hai số giả ngẫu nhiên nhưng lặp lại được giữa các lần chạy
    abs(hashint8(n)) AS r2,
    abs(hashint8(n * 7919)) AS r3,
    t.entity_type, t.action, t.who
  FROM generate_series(1::bigint, :rows) AS n
  CROSS JOIN LATERAL (
    SELECT * FROM (VALUES
      -- bucket (0–99) → loại đối tượng, hành động, ai làm
      (0, 'leave_request', 'LEAVE_SUBMIT', 'emp'), (14, 'leave_request', 'LEAVE_APPROVE', 'emp'),
      (27, 'leave_request', 'LEAVE_HR_APPROVE', 'hr'), (33, 'leave_request', 'LEAVE_COMPLETE', 'system'),
      (40, 'leave_request', 'LEAVE_REJECT', 'emp'), (42, 'leave_request', 'LEAVE_CANCEL', 'emp'),
      (44, 'leave_request', 'VIEW_LEAVE_REASON', 'hr'),
      (45, 'leave_balance', 'LEAVE_BALANCE_ADJUST', 'hr'), (49, 'leave_balance', 'LEAVE_RECALCULATE', 'system'),
      (50, 'employee', 'VIEW_SENSITIVE', 'hr'), (62, 'employee', 'UPDATE', 'hr'),
      (70, 'employee', 'PROFILE_CHANGE_SUBMIT', 'emp'), (76, 'employee', 'PROFILE_CHANGE_APPROVE', 'hr'),
      (81, 'employee', 'PROFILE_FILE_DOWNLOAD', 'hr'), (85, 'employee', 'TRANSFER', 'hr'), (87, 'employee', 'CREATE', 'hr'),
      (88, 'document', 'DOCUMENT_UPDATE', 'hr'), (91, 'document', 'DOCUMENT_PUBLISH', 'hr'), (93, 'document', 'DOCUMENT_CREATE', 'hr'),
      (94, 'department', 'UPDATE', 'hr'), (95, 'position', 'UPDATE', 'hr'), (96, 'holiday', 'HOLIDAY_CREATE', 'hr'),
      (97, 'approval_delegation', 'DELEGATION_CREATE', 'emp'), (98, 'user_account', 'ACCOUNT_INVITE', 'hr'),
      (99, 'role_assignment', 'ROLE_GRANT', 'hr')
    ) AS v(lo, entity_type, action, who)
    WHERE v.lo <= abs(hashint8(n * 31)) % 100
    ORDER BY v.lo DESC
    LIMIT 1
  ) AS t
  ORDER BY n
) AS g;

COMMIT;

ANALYZE audit.audit_log;

SELECT count(*) AS tong, min(at) AS tu, max(at) AS den, pg_size_pretty(pg_total_relation_size('audit.audit_log')) AS dung_luong
FROM audit.audit_log;
SELECT entity_type, count(*) FROM audit.audit_log GROUP BY 1 ORDER BY 2 DESC;
