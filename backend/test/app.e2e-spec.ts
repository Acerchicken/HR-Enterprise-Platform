/**
 * E2E test chạy với database thật (đã migrate + seed) và AUTH_MODE=dev.
 *   npm run migration:run && npm run seed && npm run test:e2e
 */
process.env.AUTH_MODE = 'dev';
// Cả bộ e2e gọi API rất nhanh bằng vài tài khoản: nới giới hạn chung, giữ nguyên giới hạn hồ sơ để kiểm AC-1.14.x.
process.env.RATE_LIMIT_OVERRIDES = JSON.stringify({ global: { minute: 100000 }, 'profile-write': { minute: 100000 } });
// Assistant service giả (UC6) chạy trong test ở cổng này.
const FAKE_ASSISTANT_PORT = 39181;
process.env.ASSISTANT_URL = `http://127.0.0.1:${FAKE_ASSISTANT_PORT}`;
process.env.ASSISTANT_INTERNAL_TOKEN = 'e2e-internal-token-0001';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadConfig } from '../src/config/config';
import { ObjectStorage } from '../src/modules/document/object-storage';
import { ProfileStorage } from '../src/modules/employee/profile-file.service';
import { FakeBucket, sha256 } from './fake-storage';

/** Bucket hồ sơ giả trong bộ nhớ (máy chạy e2e không cần S3Mock). */
const bucket = new FakeBucket();
/** Kho tài liệu: đặt STORAGE_BUCKET thì dùng S3 thật (S3Mock, staging); không thì bucket giả để nhóm UC5 luôn chạy. */
const docBucket = process.env.STORAGE_BUCKET ? null : new FakeBucket('Kho tài liệu chưa được cấu hình (STORAGE_BUCKET)');

const as = (email: string) => ({ Authorization: `Bearer dev:${email}` });
/** Version hiện tại của hồ sơ (PATCH bắt buộc gửi version, E9). */
let versionOf: (id: string) => Promise<number>;
const EMPLOYEE = as('employee@hr.local');
const MANAGER = as('manager@hr.local');
const HR = as('hr@hr.local');
const ADMIN = as('admin@hr.local');

describe('HRHelper API (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let employeeId: string;
  let managerId: string;
  let strangerId: string;

  /** Điều chuyển hiệu lực hôm nay (UC2 FR-2.7), giữ nguyên cấp dưới nếu có. */
  const transfer = async (id: string, change: { departmentId?: string; positionId?: string; managerId?: string | null }, extra: object = {}) => {
    const e = (await http.get(`/api/v1/employees/${id}`).set(HR)).body;
    const reports = (await http.get(`/api/v1/employees/${id}/direct-reports`).set(HR)).body.map((r: any) => ({ employeeId: r.id, managerId: id }));
    const { vnToday } = await import('../src/modules/employee/transfer-rules');
    return http
      .post(`/api/v1/employees/${id}/transfers`)
      .set(HR)
      .send({ effectiveDate: vnToday(), departmentId: e.departmentId, positionId: e.positionId, managerId: e.managerId, reason: 'CORRECTION', reports, ...change, ...extra });
  };

  beforeAll(async () => {
    let builder = Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ProfileStorage).useValue(bucket);
    if (docBucket) builder = builder.overrideProvider(ObjectStorage).useValue(docBucket);
    const mod = await builder.compile();
    app = mod.createNestApplication();
    configureApp(app, loadConfig());
    await app.init();
    http = request(app.getHttpServer());
    versionOf = async (id: string) => (await http.get(`/api/v1/employees/${id}`).set(HR)).body.version;
    // Bộ đếm theo ngày lưu trong DB: xóa để chạy lại e2e nhiều lần trong ngày không bị 429.
    await app.get((await import('typeorm')).DataSource).query('DELETE FROM iam.rate_limit_counter');

    employeeId = (await http.get('/api/v1/me').set(EMPLOYEE)).body.employee.id;
    managerId = (await http.get('/api/v1/me').set(MANAGER)).body.employee.id;
    const page = await http.get('/api/v1/employees?q=hr.local&size=50').set(EMPLOYEE);
    strangerId = page.body.items.find((e: any) => e.managerId !== managerId && e.id !== employeeId && e.id !== managerId).id;
  });

  // L-01 (biên bản tuần 8): dọn phòng ban do test tạo (mã T-...) để không lẫn vào dữ liệu demo.
  afterAll(async () => {
    const { DataSource } = await import('typeorm');
    await app.get(DataSource).query(`DELETE FROM org.department WHERE code LIKE 'T-%'`);
    await app.close();
  });

  it('health không cần đăng nhập, trả phiên bản đang chạy (NFR-8.5)', async () => {
    await http.get('/api/v1/health').expect(200, { status: 'ok', version: process.env.APP_VERSION || 'dev' });
  });

  it('kết nối database có statement_timeout, câu lệnh chậm bị hủy thay vì treo (SRS 6.14)', async () => {
    const { DataSource: DS } = await import('typeorm');
    const ds = app.get(DS);
    const [{ statement_timeout }] = await ds.query('SHOW statement_timeout');
    expect(statement_timeout).toBe('5s');
    const { isDbTimeout } = await import('../src/common/api-error.filter');
    const err = await ds.transaction(async (m: import('typeorm').EntityManager) => {
      await m.query(`SET LOCAL statement_timeout = '50ms'`);
      return m.query('SELECT pg_sleep(1)').catch((e: unknown) => e);
    }).catch((e: unknown) => e);
    expect(isDbTimeout(err)).toBe(true);
  });

  it('event email mang sẵn người nhận khi đẩy lên queue, notification service không đọc module khác (ADR-15 bước 1)', async () => {
    const { NotificationRecipients } = await import('../src/modules/leave/outbox/notification-recipients');
    const r = app.get(NotificationRecipients);
    const at = '2026-11-26T00:00:00.000Z';
    const requested: any = await r.attach('LeaveRequested', { requestId: 'r-1', employeeId, occurredAt: at, onBehalf: true });
    expect(requested.mail[0]).toMatchObject({ group: 'APPROVERS', to: expect.arrayContaining(['manager@hr.local']) });
    expect(requested.mail[1]).toEqual({ group: 'OWNER', to: ['employee@hr.local'] });
    const submitted: any = await r.attach('ProfileChangeSubmitted', { requestId: 'p-1', employeeId, section: 'contact', status: 'PENDING', occurredAt: at });
    expect(submitted.mail).toEqual([{ group: 'HR', to: expect.arrayContaining(['hr@hr.local']) }]);
    const decided: any = await r.attach('ProfileChangeDecided', { requestId: 'p-1', employeeId, section: 'contact', status: 'APPROVED', occurredAt: at });
    expect(decided.mail).toEqual([{ group: 'OWNER', to: ['employee@hr.local'] }]);
    // Event tài khoản, tài liệu không gửi email: giữ nguyên payload.
    const role = { accountId: 'a-1', email: 'x@hr.local', role: 'HR' };
    expect(await r.attach('RoleGranted', role)).toBe(role);
  });

  it('thiếu token → 401 với format lỗi chuẩn', async () => {
    const res = await http.get('/api/v1/me').expect(401);
    expect(res.body).toMatchObject({ code: 'UNAUTHENTICATED', traceId: expect.any(String) });
  });

  it('/me trả role suy ra từ dữ liệu', async () => {
    expect((await http.get('/api/v1/me').set(EMPLOYEE)).body.roles).toEqual(['EMPLOYEE']);
    expect((await http.get('/api/v1/me').set(MANAGER)).body.roles.sort()).toEqual(['EMPLOYEE', 'MANAGER']);
    expect((await http.get('/api/v1/me').set(HR)).body.roles.sort()).toEqual(['EMPLOYEE', 'HR']);
  });

  it('danh bạ tìm kiếm và phân trang', async () => {
    const res = await http.get('/api/v1/employees?q=Trần Thị Nhân&size=5').set(EMPLOYEE).expect(200);
    expect(res.body.items[0]).toMatchObject({ workEmail: 'employee@hr.local', managerName: 'Nguyễn Văn Quản' });
    const all = await http.get('/api/v1/employees?size=100&page=2').set(EMPLOYEE).expect(200);
    expect(all.body.items).toHaveLength(100);
    expect(all.body.total).toBeGreaterThan(1900);
  });

  it('nhân viên xem hồ sơ người khác chỉ thấy thông tin danh bạ', async () => {
    const res = await http.get(`/api/v1/employees/${strangerId}`).set(EMPLOYEE).expect(200);
    expect(res.body.visibility).toBe('PUBLIC');
    expect(res.body.dateOfBirth).toBeUndefined();
  });

  it('quản lý trực tiếp thấy thông tin cá nhân, không thấy trường nhạy cảm', async () => {
    const res = await http.get(`/api/v1/employees/${employeeId}`).set(MANAGER).expect(200);
    expect(res.body.visibility).toBe('PERSONAL');
    expect(res.body.dateOfBirth).toBeDefined();
    await http.get(`/api/v1/employees/${employeeId}?include=sensitive`).set(MANAGER).expect(403);
    await http.get(`/api/v1/employees/${employeeId}?include=sensitive`).set(ADMIN).expect(403);
  });

  it('HR xem trường nhạy cảm (đã giải mã) và lượt xem được audit', async () => {
    const res = await http.get(`/api/v1/employees/${employeeId}?include=sensitive`).set(HR).expect(200);
    expect(res.body.sensitive.nationalId).toMatch(/^[0-9]{12}$/);
    const logs = await http
      .get(`/api/v1/audit-logs?entity=employee&entityId=${employeeId}`)
      .set(HR)
      .expect(200);
    expect(logs.body.items[0]).toMatchObject({ action: 'VIEW_SENSITIVE' });
  });

  describe('UC1 trang hồ sơ theo mục (AC-1.8.x, AC-1.3.5)', () => {
    const personalKeys = ['dateOfBirth', 'address', 'hireDate', 'status', 'version'];

    it('/me chỉ có tài khoản, vai trò, mã và tên hồ sơ (AC-1.8.7)', async () => {
      const me = (await http.get('/api/v1/me').set(EMPLOYEE).expect(200)).body;
      expect(Object.keys(me.employee).sort()).toEqual(['employeeCode', 'fullName', 'id']);
    });

    it('summary mức danh bạ: không có trường cá nhân, không có mục nào (AC-1.8.4, AC-1.8.7)', async () => {
      const s = (await http.get(`/api/v1/employees/${strangerId}/summary`).set(EMPLOYEE).expect(200)).body;
      expect(s).toMatchObject({ relation: 'OTHER', canEdit: false, sections: [] });
      expect(s.workEmail).toBeDefined();
      expect(s).not.toHaveProperty('contractType');
      for (const k of personalKeys) expect(s).not.toHaveProperty(k);
      expect(JSON.stringify(s).length).toBeLessThan(4096);
    });

    it('summary: quản lý thấy mục mức QL, chủ hồ sơ và HR thấy mọi mục; mục chưa làm có available=false', async () => {
      const asManager = (await http.get(`/api/v1/employees/${employeeId}/summary`).set(MANAGER).expect(200)).body;
      expect(asManager.relation).toBe('MANAGER');
      // Quản lý được thấy loại hợp đồng (mức QL); giá trị là null hoặc loại của hợp đồng đang hiệu lực (test sau có thể đã tạo).
      expect(asManager).toHaveProperty('contractType');
      expect(asManager.sections.map((x: any) => x.code)).not.toContain('salary');
      const asOwner = (await http.get(`/api/v1/employees/${employeeId}/summary`).set(EMPLOYEE).expect(200)).body;
      expect(asOwner.relation).toBe('OWNER');
      expect(asOwner.sections.find((x: any) => x.code === 'salary')).toMatchObject({ available: true, group: 'finance' });
      expect(asOwner.sections.every((x: any) => x.available)).toBe(true);
      for (const k of personalKeys) expect(asOwner).not.toHaveProperty(k);
      const asHr = (await http.get(`/api/v1/employees/${employeeId}/summary`).set(HR).expect(200)).body;
      expect(asHr).toMatchObject({ relation: 'HR', canEdit: true });
      expect(asHr.sections).toHaveLength(asOwner.sections.length);
    });

    it('mục không được xem, chưa làm hoặc không tồn tại đều trả 404 (AC-1.8.6)', async () => {
      await http.get(`/api/v1/employees/${strangerId}/profile/personal`).set(EMPLOYEE).expect(404);
      await http.get(`/api/v1/employees/${employeeId}/profile/salary`).set(MANAGER).expect(404);
      await http.get(`/api/v1/employees/${employeeId}/profile/contracts`).set(MANAGER).expect(404);
      await http.get(`/api/v1/employees/${employeeId}/profile/nope`).set(HR).expect(404);
      await http.get(`/api/v1/employees/${employeeId}/profile/personal`).set(ADMIN).expect(404);
    });

    it('mục cá nhân: quản lý thấy ngày sinh, địa chỉ; chỉ HR có CCCD đã che', async () => {
      const asManager = (await http.get(`/api/v1/employees/${employeeId}/profile/personal`).set(MANAGER).expect(200)).body;
      expect(asManager).toMatchObject({ section: 'personal' });
      expect(asManager).toHaveProperty('dateOfBirth');
      expect(asManager).not.toHaveProperty('nationalId');
      const asHr = (await http.get(`/api/v1/employees/${employeeId}/profile/personal`).set(HR).expect(200)).body;
      expect(asHr.nationalId).toEqual({ hasValue: true, value: null });
      await http.get(`/api/v1/employees/${employeeId}/profile/personal?reveal=true`).set(EMPLOYEE).expect(403);
    });

    it('quản lý gián tiếp (quản lý của quản lý) xem mức QL như quản lý trực tiếp, không xem mức CN (chốt 18/11)', async () => {
      const mgr = (await http.get(`/api/v1/employees/${managerId}`).set(HR).expect(200)).body;
      expect(mgr.managerId).toBeTruthy();
      const skip = (await http.get(`/api/v1/employees/${mgr.managerId}`).set(HR).expect(200)).body;
      const SKIP = as(skip.workEmail);
      const s = (await http.get(`/api/v1/employees/${employeeId}/summary`).set(SKIP).expect(200)).body;
      expect(s.relation).toBe('MANAGER');
      expect(s.sections.map((x: any) => x.code)).toContain('career-history');
      expect((await http.get(`/api/v1/employees/${employeeId}/profile/personal`).set(SKIP).expect(200)).body).toHaveProperty('dateOfBirth');
      expect((await http.get(`/api/v1/employees/${employeeId}`).set(SKIP).expect(200)).body.visibility).toBe('PERSONAL');
      await http.get(`/api/v1/employees/${employeeId}/profile/salary`).set(SKIP).expect(404);
      // Chiều ngược lại (cấp dưới xem cấp trên) và người ngoài nhánh vẫn chỉ mức danh bạ.
      expect((await http.get(`/api/v1/employees/${mgr.managerId}/summary`).set(EMPLOYEE).expect(200)).body.relation).toBe('OTHER');
      expect((await http.get(`/api/v1/employees/${strangerId}/summary`).set(MANAGER).expect(200)).body.relation).not.toBe('MANAGER');
    });

    it('chủ hồ sơ bấm mắt xem lương của mình: có giá trị và audit VIEW_SENSITIVE (AC-1.3.5)', async () => {
      const masked = (await http.get(`/api/v1/employees/${employeeId}/profile/salary`).set(EMPLOYEE).expect(200)).body;
      expect(masked.salary.value).toBeNull();
      const shown = (await http.get(`/api/v1/employees/${employeeId}/profile/salary?reveal=true`).set(EMPLOYEE).expect(200)).body;
      expect(shown.salary.value).toMatch(/^[0-9]+$/);
      const logs = await http.get(`/api/v1/audit-logs?entity=employee&entityId=${employeeId}`).set(HR).expect(200);
      expect(logs.body.items[0]).toMatchObject({ action: 'VIEW_SENSITIVE', actorId: employeeId });
      expect(JSON.stringify(logs.body.items[0])).not.toContain(shown.salary.value);
      const bank = (await http.get(`/api/v1/employees/${employeeId}/profile/bank-account?reveal=true`).set(EMPLOYEE).expect(200)).body;
      expect(bank.rows[0].sensitive.accountNumber.value).toMatch(/^[0-9]{6,20}$/);
    });
  });

  describe('header bảo mật và giới hạn tần suất (NFR-5.21, NFR-5.22, AC-1.14.1, AC-1.14.6, AC-1.14.7)', () => {
    it('mọi response có header bảo mật', async () => {
      const res = await http.get('/api/v1/health').expect(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('body quá 64 KiB → 413', async () => {
      const res = await http
        .patch(`/api/v1/employees/${employeeId}`)
        .set(EMPLOYEE)
        .send({ address: 'x'.repeat(70 * 1024), version: 1 })
        .expect(413);
      expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('lượt tìm kiếm thứ 21 trong một phút → 429 kèm Retry-After, câu báo nêu giới hạn (NFR-5.21, AC-1.14.7)', async () => {
      // Tài khoản riêng (một đồng nghiệp bất kỳ) để không ảnh hưởng test khác. Giới hạn ghi hồ sơ có unit test riêng
      // (rate-limit.spec.ts); e2e nới giới hạn đó vì HR ghi rất nhiều lần trong bộ test.
      const other = (await http.get(`/api/v1/employees/${strangerId}`).set(HR)).body;
      const who = as(other.workEmail);
      for (let i = 0; i < 20; i++) await http.get('/api/v1/employees?q=ngu&size=1').set(who).expect(200);
      const res = await http.get('/api/v1/employees?q=ngu&size=1').set(who).expect(429);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(res.body).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
      expect(res.body.message).toMatch(/20 lượt tìm kiếm mỗi phút/);
    });
  });

  it('nhân viên không xem được audit log', async () => {
    await http.get('/api/v1/audit-logs').set(EMPLOYEE).expect(403);
  });

  it('nhân viên không ghi thẳng hồ sơ, kể cả điện thoại: 403 (AC-1.2.1, AC-1.2.2, E1)', async () => {
    await http.patch(`/api/v1/employees/${employeeId}`).set(EMPLOYEE).send({ phone: '0912000111', version: 1 }).expect(403);
    await http.patch(`/api/v1/employees/${employeeId}`).set(EMPLOYEE).send({ salary: '999999999', version: 1 }).expect(403);
    await http.patch(`/api/v1/employees/${strangerId}`).set(EMPLOYEE).send({ phone: '0912000222', version: 1 }).expect(403);
  });

  it('version cũ → 409 (optimistic locking)', async () => {
    // Gửi version nhỏ hơn version hiện tại: không phụ thuộc hồ sơ đã bị sửa bao nhiêu lần (seed mới có version 1).
    const stale = (await versionOf(employeeId)) - 1;
    const res = await http.patch(`/api/v1/employees/${employeeId}`).set(HR).send({ phone: '0912000333', version: stale });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
  });

  it('dữ liệu sai → 400', async () => {
    await http.patch(`/api/v1/employees/${employeeId}`).set(EMPLOYEE).send({ phone: 'abc' }).expect(400);
    await http.patch(`/api/v1/employees/${employeeId}`).set(EMPLOYEE).send({ unknownField: 1 }).expect(400);
  });

  it('HR không gán được quản lý tạo vòng lặp', async () => {
    const res = await transfer(managerId, { managerId: employeeId });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/vòng/);
  });

  it('HR cập nhật lương: audit chỉ ghi tên trường, không ghi giá trị', async () => {
    const v2 = await versionOf(employeeId);
    await http.patch(`/api/v1/employees/${employeeId}`).set(HR).send({ salary: '25000000', version: v2 }).expect(200);
    const logs = await http.get(`/api/v1/audit-logs?entity=employee&entityId=${employeeId}`).set(HR);
    const update = logs.body.items.find((l: any) => l.action === 'UPDATE' && 'salary' in (l.changedFields ?? {}));
    expect(update.changedFields.salary).toBe('***');
  });

  describe('UC8 FR-8.7: ADMIN cấp, thu hồi vai trò (AC-8.7.x, ADR-18)', () => {
    const path = '/api/v1/admin/role-assignments';
    const db = () => app.get(require('typeorm').DataSource);
    const reason = 'Kiểm thử e2e cấp vai trò';
    let employeeAccount: string;
    let adminAccount: string;

    beforeAll(async () => {
      [{ id: employeeAccount }] = await db().query(`SELECT id FROM iam.user_account WHERE email = 'employee@hr.local'`);
      [{ id: adminAccount }] = await db().query(`SELECT id FROM iam.user_account WHERE email = 'admin@hr.local'`);
      await db().query(`DELETE FROM iam.role_assignment WHERE user_id = $1 AND role IN ('HR', 'ADMIN')`, [employeeAccount]);
    });

    it('chỉ ADMIN gọi được, kể cả HR bị 403 (AC-8.7.5)', async () => {
      await http.get(path).set(HR).expect(403);
      await http.get(path).set(EMPLOYEE).expect(403);
      await http.post(path).set(HR).send({ employeeId, role: 'HR', reason }).expect(403);
      const list = (await http.get(`${path}?role=ADMIN`).set(ADMIN).expect(200)).body;
      expect(list.items.map((r: any) => r.email)).toContain('admin@hr.local');
      expect(list.items.every((r: any) => r.role === 'ADMIN')).toBe(true);
    });

    it('cấp HR: có quyền ngay ở request kế tiếp, có người cấp, lý do, audit, event (AC-8.7.1)', async () => {
      await http.get('/api/v1/audit-logs').set(EMPLOYEE).expect(403);
      const row = (await http.post(path).set(ADMIN).send({ employeeId, role: 'HR', reason: `  ${reason}  ` }).expect(201)).body;
      expect(row).toMatchObject({ userId: employeeAccount, employeeId, role: 'HR', reason, grantedBy: { id: adminAccount } });
      expect((await http.get('/api/v1/me').set(EMPLOYEE)).body.roles).toContain('HR');
      await http.get('/api/v1/audit-logs').set(EMPLOYEE).expect(200);
      const [audit] = await db().query(
        `SELECT actor_id, changed_fields FROM audit.audit_log WHERE action = 'ROLE_GRANT' AND entity_id = $1 ORDER BY id DESC LIMIT 1`,
        [employeeAccount],
      );
      // audit.audit_log.actor_id là id hồ sơ nhân viên (như mọi audit khác), không phải id tài khoản.
      const adminEmployee = (await http.get('/api/v1/me').set(ADMIN)).body.employee.id;
      expect(audit).toMatchObject({ actor_id: adminEmployee, changed_fields: { role: 'HR', reason } });
      const [event] = await db().query(`SELECT payload FROM leave.outbox WHERE event_type = 'RoleGranted' AND aggregate_id = $1 ORDER BY id DESC LIMIT 1`, [employeeAccount]);
      expect(event.payload).toMatchObject({ accountId: employeeAccount, email: 'employee@hr.local', role: 'HR' });
      const found = (await http.get(`${path}?q=employee@hr`).set(ADMIN).expect(200)).body;
      expect(found.items).toEqual([expect.objectContaining({ userId: employeeAccount, role: 'HR' })]);
    });

    it('đã có vai trò → 409; lý do ngắn, vai trò MANAGER → 400 (AC-8.7.6, AC-8.7.7)', async () => {
      await http.post(path).set(ADMIN).send({ employeeId, role: 'HR', reason }).expect(409);
      expect((await http.post(path).set(ADMIN).send({ employeeId, role: 'HR', reason: ' ab ' }).expect(400)).body.fields).toHaveProperty('reason');
      await http.post(path).set(ADMIN).send({ employeeId, role: 'MANAGER', reason }).expect(400);
      const noAccount = (await db().query(
        `SELECT e.id FROM employee.employee e LEFT JOIN iam.user_account a ON a.employee_id = e.id WHERE a.id IS NULL AND e.status <> 'TERMINATED' LIMIT 1`,
      ))[0].id;
      await http.post(path).set(ADMIN).send({ employeeId: noAccount, role: 'HR', reason }).expect(400);
    });

    it('tự cấp cho mình → 403; ADMIN duy nhất tự thu hồi → 409 (AC-8.7.3, AC-8.7.4)', async () => {
      const adminEmployee = (await http.get('/api/v1/me').set(ADMIN)).body.employee.id;
      await http.post(path).set(ADMIN).send({ employeeId: adminEmployee, role: 'HR', reason }).expect(403);
      const [{ n }] = await db().query(`SELECT count(*)::int AS n FROM iam.role_assignment WHERE role = 'ADMIN'`);
      expect(n).toBe(1);
      const res = await http.delete(`${path}/${adminAccount}/ADMIN`).set(ADMIN).send({ reason }).expect(409);
      expect(res.body.message).toContain('ít nhất một ADMIN');
      await http.delete(`${path}/${adminAccount}/HR`).set(ADMIN).send({ reason }).expect(403);
    });

    it('thu hồi HR: mất quyền ở request kế tiếp, audit có lý do (AC-8.7.2)', async () => {
      await http.delete(`${path}/${employeeAccount}/HR`).set(ADMIN).send({ reason: 'ab' }).expect(400);
      await http.delete(`${path}/${employeeAccount}/HR`).set(ADMIN).send({ reason }).expect(204);
      await http.get('/api/v1/audit-logs').set(EMPLOYEE).expect(403);
      await http.delete(`${path}/${employeeAccount}/HR`).set(ADMIN).send({ reason }).expect(404);
      const [audit] = await db().query(`SELECT changed_fields FROM audit.audit_log WHERE action = 'ROLE_REVOKE' AND entity_id = $1 ORDER BY id DESC LIMIT 1`, [employeeAccount]);
      expect(audit.changed_fields).toMatchObject({ role: 'HR', reason });
    });
  });

  describe('UC8 FR-8.3, FR-8.6: tài khoản theo hồ sơ, HR gửi lời mời (AC-8.3.1, AC-8.6.x)', () => {
    const db = () => app.get(require('typeorm').DataSource);
    const account = (id: string) => `/api/v1/employees/${id}/account`;
    let newId: string;
    let email: string;

    it('HR tạo hồ sơ: tài khoản PENDING và event EmployeeCreated trong outbox (AC-8.3.1)', async () => {
      const dept = (await http.get('/api/v1/departments').set(HR)).body.find((d: any) => d.code !== 'HQ');
      const pos = (await http.get('/api/v1/positions').set(HR)).body.find((p: any) => p.code !== 'CEO');
      const code = `E8${String(Date.now() % 10000).padStart(4, '0')}`;
      email = `acc-${code.toLowerCase()}@hr.local`;
      newId = (
        await http
          .post('/api/v1/employees')
          .set(HR)
          .send({ employeeCode: code, fullName: 'Tài Khoản Mới', workEmail: email, departmentId: dept.id, positionId: pos.id, managerId, hireDate: '2026-11-18' })
          .expect(201)
      ).body.id;
      const view = (await http.get(account(newId)).set(HR).expect(200)).body;
      expect(view).toMatchObject({ status: 'PENDING', email, invitedAt: null, error: null });
      const [acc] = await db().query(`SELECT id FROM iam.user_account WHERE employee_id = $1`, [newId]);
      const [evt] = await db().query(`SELECT payload FROM leave.outbox WHERE event_type = 'EmployeeCreated' AND aggregate_id = $1`, [acc.id]);
      expect(evt.payload).toMatchObject({ employeeId: newId, accountId: acc.id, email, fullName: 'Tài Khoản Mới' });
    });

    it('chỉ HR xem và gửi lời mời, kể cả ADMIN bị 403 (AC-8.6.3)', async () => {
      for (const who of [EMPLOYEE, MANAGER, ADMIN]) {
        await http.get(account(newId)).set(who).expect(403);
        await http.post(`${account(newId)}/invite`).set(who).expect(403);
      }
      await http.get(account('00000000-0000-4000-8000-000000000000')).set(HR).expect(404);
    });

    it('PENDING, ACTIVE → 409; nghỉ việc → 400 (AC-8.6.5)', async () => {
      await http.post(`${account(newId)}/invite`).set(HR).expect(409);
      expect((await http.get(account(employeeId)).set(HR)).body.status).toBe('ACTIVE');
      await http.post(`${account(employeeId)}/invite`).set(HR).expect(409);
      const [{ id: terminated }] = await db().query(`SELECT id FROM employee.employee WHERE status = 'TERMINATED' LIMIT 1`);
      await http.post(`${account(terminated)}/invite`).set(HR).expect(400);
    });

    it('FAILED → gửi lại: PENDING, xóa lỗi, event có trạng thái trước, audit (AC-8.6.2)', async () => {
      await db().query(`UPDATE iam.user_account SET idp_status = 'FAILED', idp_error = 'IDP_UNAVAILABLE' WHERE employee_id = $1`, [newId]);
      expect((await http.get(account(newId)).set(HR)).body).toMatchObject({ status: 'FAILED', error: 'IDP_UNAVAILABLE' });
      await http.post(`${account(newId)}/invite`).set(HR).expect(202, { status: 'PENDING' });
      expect((await http.get(account(newId)).set(HR)).body).toMatchObject({ status: 'PENDING', error: null });
      const [acc] = await db().query(`SELECT id FROM iam.user_account WHERE employee_id = $1`, [newId]);
      const [evt] = await db().query(
        `SELECT payload FROM leave.outbox WHERE event_type = 'AccountInviteRequested' AND aggregate_id = $1 ORDER BY id DESC LIMIT 1`,
        [acc.id],
      );
      expect(evt.payload).toMatchObject({ previousStatus: 'FAILED', email });
      const [audit] = await db().query(`SELECT changed_fields FROM audit.audit_log WHERE action = 'ACCOUNT_INVITE' AND entity_id = $1`, [acc.id]);
      expect(audit.changed_fields).toMatchObject({ employeeId: newId, previousStatus: 'FAILED' });
    });

    it('hồ sơ chưa có tài khoản (NONE) → gửi lời mời tạo tài khoản (AC-8.6.4)', async () => {
      await db().query(`DELETE FROM iam.user_account WHERE employee_id = $1`, [newId]);
      expect((await http.get(account(newId)).set(HR)).body).toMatchObject({ status: 'NONE', email });
      await http.post(`${account(newId)}/invite`).set(HR).expect(202);
      const [acc] = await db().query(`SELECT id, email, idp_status FROM iam.user_account WHERE employee_id = $1`, [newId]);
      expect(acc).toMatchObject({ email, idp_status: 'PENDING' });
    });

    it('nghỉ việc, khôi phục, đổi email: event cho worker đồng bộ IdP (AC-8.4.2, AC-8.4.3, AC-8.3.6)', async () => {
      const [acc] = await db().query(`SELECT id FROM iam.user_account WHERE employee_id = $1`, [newId]);
      const events = async () =>
        (await db().query(`SELECT event_type, payload FROM leave.outbox WHERE aggregate_id = $1 ORDER BY id`, [acc.id])).map((r: any) => r.event_type);
      // Lấy version trước khi tạo request: supertest dùng chung server, request lồng nhau làm đóng server.
      const patch = async (body: object) => {
        const version = await versionOf(newId);
        await http.patch(`/api/v1/employees/${newId}`).set(HR).send({ ...body, version }).expect(200);
      };
      await patch({ status: 'TERMINATED' });
      await patch({ status: 'ACTIVE' });
      const changed = email.replace('acc-', 'acc2-');
      await patch({ workEmail: changed });
      expect((await events()).slice(-3)).toEqual(['EmployeeTerminated', 'EmployeeReinstated', 'EmployeeEmailChanged']);
      const [{ email: loginEmail }] = await db().query(`SELECT email FROM iam.user_account WHERE id = $1`, [acc.id]);
      expect(loginEmail).toBe(changed);
    });
  });

  describe('Nghỉ việc thu hồi HR, ADMIN; không cho nghỉ việc ADMIN cuối cùng (ADR-18, UC8 AC-8.7.4)', () => {
    const db = () => app.get(require('typeorm').DataSource);
    const patch = async (id: string, body: object) => {
      const version = await versionOf(id);
      return http.patch(`/api/v1/employees/${id}`).set(HR).send({ ...body, version });
    };

    it('ADMIN cuối cùng: hộp xác nhận báo trước, lưu bị 409, không đổi gì', async () => {
      const adminEmployee = (await http.get('/api/v1/me').set(ADMIN)).body.employee.id;
      const impact = (await http.get(`/api/v1/employees/${adminEmployee}/termination-impact`).set(HR).expect(200)).body;
      expect(impact).toMatchObject({ lastAdmin: true, grantedRoles: ['ADMIN'] });
      const res = await patch(adminEmployee, { status: 'TERMINATED' });
      expect(res.status).toBe(409);
      expect(res.body.message).toContain('ADMIN cuối cùng');
      expect((await http.get('/api/v1/me').set(ADMIN).expect(200)).body.roles).toContain('ADMIN');
    });

    it('HR nghỉ việc mất HR, có audit và event; khôi phục không tự có lại HR', async () => {
      const dept = (await http.get('/api/v1/departments').set(HR)).body.find((d: any) => d.code !== 'HQ');
      const pos = (await http.get('/api/v1/positions').set(HR)).body.find((p: any) => p.code !== 'CEO');
      const code = `E7${String(Date.now() % 10000).padStart(4, '0')}`;
      const id = (
        await http
          .post('/api/v1/employees')
          .set(HR)
          .send({ employeeCode: code, fullName: 'Nhân Sự Thử', workEmail: `term-${code.toLowerCase()}@hr.local`, departmentId: dept.id, positionId: pos.id, managerId, hireDate: '2026-11-18' })
          .expect(201)
      ).body.id;
      await http.post('/api/v1/admin/role-assignments').set(ADMIN).send({ employeeId: id, role: 'HR', reason: 'Kiểm thử nghỉ việc' }).expect(201);
      expect((await http.get(`/api/v1/employees/${id}/termination-impact`).set(HR)).body).toMatchObject({ lastAdmin: false, grantedRoles: ['HR'] });
      expect((await patch(id, { status: 'TERMINATED' })).status).toBe(200);
      const [acc] = await db().query(`SELECT id FROM iam.user_account WHERE employee_id = $1`, [id]);
      expect(await db().query(`SELECT 1 FROM iam.role_assignment WHERE user_id = $1`, [acc.id])).toHaveLength(0);
      const [audit] = await db().query(
        `SELECT changed_fields FROM audit.audit_log WHERE action = 'ROLE_REVOKE' AND entity_id = $1 ORDER BY id DESC LIMIT 1`,
        [acc.id],
      );
      expect(audit.changed_fields).toMatchObject({ role: 'HR', reason: 'Nghỉ việc' });
      const events = (await db().query(`SELECT event_type FROM leave.outbox WHERE aggregate_id = $1 ORDER BY id`, [acc.id])).map((r: any) => r.event_type);
      expect(events.slice(-2)).toEqual(['RoleRevoked', 'EmployeeTerminated']);
      expect((await patch(id, { status: 'ACTIVE' })).status).toBe(200);
      expect(await db().query(`SELECT 1 FROM iam.role_assignment WHERE user_id = $1`, [acc.id])).toHaveLength(0);
    });
  });

  it('cây tổ chức có 1 gốc loại Công ty, mỗi đơn vị có loại, trưởng, số người (AC-2.2.1, AC-2.2.3)', async () => {
    const tree = (await http.get('/api/v1/departments/tree').set(EMPLOYEE).expect(200)).body;
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ code: 'HQ', unitType: 'COMPANY' });
    expect(tree[0].head?.fullName).toBeTruthy();
    const flatTree = (nodes: any[]): any[] => nodes.flatMap((n) => [n, ...flatTree(n.children)]);
    const nodes = flatTree(tree);
    const eng = nodes.find((n) => n.code === 'ENG');
    expect(eng).toMatchObject({ unitType: 'CENTER', parentId: tree[0].id });
    expect(nodes.find((n) => n.code === 'LEG')).toMatchObject({ unitType: 'DEPARTMENT', parentId: tree[0].id });
    expect(nodes.find((n) => n.code === 'ENG-WEB-BE')).toMatchObject({ unitType: 'TEAM' });
    expect(nodes.find((n) => n.code === 'ENG-WEB').memberCount).toBeGreaterThan(0);
    // Cây xếp trung tâm trước phòng đứng riêng.
    const types = tree[0].children.map((c: any) => c.unitType);
    expect(types.indexOf('DEPARTMENT')).toBeGreaterThan(types.lastIndexOf('CENTER'));
    const flat = (await http.get('/api/v1/departments').set(EMPLOYEE)).body;
    expect(flat.length).toBeGreaterThanOrEqual(28); // test khác có thể tạo thêm đơn vị
  });

  it('chi tiết đơn vị có đường dẫn từ gốc và trưởng (AC-2.9.4)', async () => {
    const flat = (await http.get('/api/v1/departments').set(EMPLOYEE)).body;
    const be = flat.find((d: any) => d.code === 'ENG-WEB-BE');
    const detail = (await http.get(`/api/v1/departments/${be.id}`).set(EMPLOYEE).expect(200)).body;
    expect(detail).toMatchObject({ unitType: 'TEAM', status: 'ACTIVE' });
    expect(detail.path.map((p: any) => p.unitType)).toEqual(['COMPANY', 'CENTER', 'DEPARTMENT', 'TEAM']);
    expect(detail.head?.fullName).toBeTruthy();
  });

  it('luật loại cha, loại con (AC-2.4.8, AC-2.4.9)', async () => {
    const flat = (await http.get('/api/v1/departments').set(HR)).body;
    const id = (c: string) => flat.find((d: any) => d.code === c).id;
    const code = () => `T-${Math.floor(Math.random() * 1e6)}`;
    const unit = (name: string, unitType: string, parentId: string) => ({ code: code(), name, office: 'Hà Nội', unitType, parentId });
    // AC-2.4.9: phòng thẳng dưới công ty.
    const leg = (await http.post('/api/v1/departments').set(HR).send(unit('Kiểm soát nội bộ test', 'DEPARTMENT', id('HQ'))).expect(201)).body;
    expect(leg.unitType).toBe('DEPARTMENT');
    // AC-2.4.8: nhóm dưới trung tâm, trung tâm dưới trung tâm, phòng dưới phòng.
    for (const [type, parent] of [['TEAM', 'ENG'], ['CENTER', 'ENG'], ['DEPARTMENT', 'ENG-WEB'], ['COMPANY', 'HQ']]) {
      const res = await http.post('/api/v1/departments').set(HR).send(unit('Sai luật', type, id(parent))).expect(400);
      expect(res.body.message).toBeTruthy();
    }
    // Đổi loại làm đơn vị con sai luật: Trung tâm Công nghệ thành Phòng thì các phòng con nằm dưới phòng.
    await http.patch(`/api/v1/departments/${id('ENG')}`).set(HR).send({ unitType: 'DEPARTMENT' }).expect(400);
    // Chuyển nhóm sang dưới phòng khác: hợp lệ; sang dưới trung tâm: sai luật.
    const team = (await http.post('/api/v1/departments').set(HR).send(unit('Nhóm test', 'TEAM', leg.id)).expect(201)).body;
    await http.patch(`/api/v1/departments/${team.id}`).set(HR).send({ parentId: id('ENG') }).expect(400);
    await http.patch(`/api/v1/departments/${team.id}`).set(HR).send({ parentId: id('ENG-PLT') }).expect(200);
  });

  it('lọc danh bạ theo đơn vị mặc định gồm đơn vị con (AC-2.1.5)', async () => {
    const flat = (await http.get('/api/v1/departments').set(EMPLOYEE)).body;
    const eng = flat.find((d: any) => d.code === 'ENG').id;
    const all = (await http.get(`/api/v1/employees?dept=${eng}&size=1`).set(EMPLOYEE).expect(200)).body.total;
    const own = (await http.get(`/api/v1/employees?dept=${eng}&includeChildren=false&size=1`).set(EMPLOYEE).expect(200)).body.total;
    expect(own).toBeGreaterThanOrEqual(1); // giám đốc trung tâm
    expect(all).toBeGreaterThan(own);
    const members = (await http.get(`/api/v1/departments/${eng}/members?size=1`).set(EMPLOYEE).expect(200)).body.total;
    expect(members).toBe(own);
    const withChildren = (await http.get(`/api/v1/departments/${eng}/members?size=1&includeChildren=true`).set(EMPLOYEE)).body.total;
    expect(withChildren).toBe(all);
  });

  it('thành viên phòng ban và nhân viên trực thuộc', async () => {
    const me = (await http.get(`/api/v1/employees/${employeeId}/summary`).set(EMPLOYEE)).body;
    const members = await http.get(`/api/v1/departments/${me.departmentId}/members?size=5`).set(EMPLOYEE).expect(200);
    expect(members.body.total).toBeGreaterThan(5);
    const reports = await http.get(`/api/v1/employees/${managerId}/direct-reports`).set(EMPLOYEE).expect(200);
    expect(reports.body.map((r: any) => r.id)).toContain(employeeId);
  });

  it('nhân viên không tạo được phòng ban; HR tạo được', async () => {
    const hq = (await http.get('/api/v1/departments').set(EMPLOYEE)).body.find((d: any) => d.code === 'HQ');
    const dto = { code: `T-${Date.now() % 100000}`, name: 'Phòng test', office: 'Hà Nội', unitType: 'DEPARTMENT', parentId: hq.id };
    await http.post('/api/v1/departments').set(EMPLOYEE).send(dto).expect(403);
    await http.post('/api/v1/departments').set(HR).send(dto).expect(201);
  });

  /**
   * Ma trận phân quyền (docs/security/access-control-matrix.md): mỗi dòng có ít nhất một ca được phép và một ca bị chặn.
   * Các dòng đã được kiểm ở test khác trong file này thì không lặp lại.
   */
  describe('ma trận phân quyền', () => {
    const code = () => `T-${Date.now() % 1000000}${Math.floor(Math.random() * 10)}`;

    it('audit log: HR, ADMIN xem được; MANAGER bị chặn', async () => {
      await http.get('/api/v1/audit-logs?size=1').set(ADMIN).expect(200);
      await http.get('/api/v1/audit-logs?size=1').set(HR).expect(200);
      await http.get('/api/v1/audit-logs').set(MANAGER).expect(403);
    });

    it('đọc tổ chức, chức danh, loại phép, ngày lễ: mọi role đã đăng nhập, chưa đăng nhập thì 401', async () => {
      const dept = (await http.get('/api/v1/departments').set(ADMIN).expect(200)).body[0];
      for (const who of [EMPLOYEE, MANAGER, HR, ADMIN]) {
        await http.get(`/api/v1/departments/${dept.id}`).set(who).expect(200);
        await http.get('/api/v1/positions').set(who).expect(200);
        await http.get('/api/v1/leave-types').set(who).expect(200);
        await http.get('/api/v1/leave-holidays').set(who).expect(200);
      }
      await http.get('/api/v1/positions').expect(401);
      await http.get('/api/v1/leave-types').expect(401);
    });

    it('tạo, sửa phòng ban: HR và ADMIN; EMPLOYEE, MANAGER bị chặn; không tạo được vòng lặp', async () => {
      const hq = (await http.get('/api/v1/departments').set(HR)).body.find((d: any) => d.code === 'HQ');
      const dept = (name: string, parentId: string, unitType = 'DEPARTMENT') => ({ code: code(), name, office: 'Hà Nội', unitType, parentId });
      const a = (await http.post('/api/v1/departments').set(ADMIN).send(dept('Phòng test A', hq.id)).expect(201)).body;
      await http.post('/api/v1/departments').set(MANAGER).send(dept('Phòng test', hq.id)).expect(403);
      const b = (await http.post('/api/v1/departments').set(HR).send(dept('Nhóm test B', a.id, 'TEAM')).expect(201)).body;

      await http.patch(`/api/v1/departments/${a.id}`).set(EMPLOYEE).send({ name: 'Đổi tên' }).expect(403);
      await http.patch(`/api/v1/departments/${a.id}`).set(MANAGER).send({ name: 'Đổi tên' }).expect(403);
      await http.patch(`/api/v1/departments/${a.id}`).set(HR).send({ name: 'Phòng test A1' }).expect(200);
      await http.patch(`/api/v1/departments/${a.id}`).set(ADMIN).send({ office: 'Đà Nẵng' }).expect(200);
      await http.patch(`/api/v1/departments/${a.id}`).set(HR).send({ parentId: b.id }).expect(400);
    });

    it('tạo nhân viên: chỉ HR (HR qua được phân quyền, dữ liệu thiếu thì 400)', async () => {
      for (const who of [EMPLOYEE, MANAGER, ADMIN]) {
        await http.post('/api/v1/employees').set(who).send({}).expect(403);
      }
      await http.post('/api/v1/employees').set(HR).send({}).expect(400);
    });

    it('HR tạo nhân viên kèm quản lý và trường nhạy cảm: 201, audit chỉ ghi tên trường nhạy cảm (FR-1.5)', async () => {
      const dept = (await http.get('/api/v1/departments').set(HR)).body.find((d: any) => d.code !== 'HQ');
      const pos = (await http.get('/api/v1/positions').set(HR)).body.find((p: any) => p.code !== 'CEO');
      const code = `E9${String(Date.now() % 10000).padStart(4, '0')}`;
      const res = await http
        .post('/api/v1/employees')
        .set(HR)
        .send({
          employeeCode: code,
          fullName: 'Nhân Viên Mới',
          workEmail: `new-${code.toLowerCase()}@hr.local`,
          departmentId: dept.id,
          positionId: pos.id,
          managerId,
          hireDate: '2026-11-12',
          dateOfBirth: '1998-05-20',
          nationalId: '079098000123',
          salary: '18000000',
        })
        .expect(201);
      expect(res.body).toMatchObject({ employeeCode: code, positionId: pos.id, managerId });
      const sensitive = await http.get(`/api/v1/employees/${res.body.id}?include=sensitive`).set(HR).expect(200);
      expect(sensitive.body.sensitive).toMatchObject({ nationalId: '079098000123', salary: '18000000', bankAccount: null });
      const logs = await http.get(`/api/v1/audit-logs?entity=employee&entityId=${res.body.id}`).set(HR).expect(200);
      const created = logs.body.items.find((l: any) => l.action === 'CREATE');
      expect(created.changedFields).toMatchObject({ nationalId: '***', salary: '***' });
      expect(JSON.stringify(created.changedFields)).not.toContain('079098000123');
      const { DataSource } = await import('typeorm');
      const ds = app.get(DataSource);
      await ds.query('DELETE FROM employee.employee_sensitive WHERE employee_id = $1', [res.body.id]);
      await ds.query('DELETE FROM iam.user_account WHERE employee_id = $1', [res.body.id]).catch(() => undefined);
      await ds.query('DELETE FROM employee.employment_assignment WHERE employee_id = $1', [res.body.id]);
      await ds.query('DELETE FROM employee.employee WHERE id = $1', [res.body.id]);
    });

    it('lỗi validation trả thêm fields theo từng trường', async () => {
      const res = await http.patch(`/api/v1/employees/${employeeId}`).set(EMPLOYEE).send({ phone: 'abc', version: 1 }).expect(400);
      expect(res.body.fields).toEqual({ phone: 'Số điện thoại không hợp lệ' });
      expect(res.body.message).toEqual(['Số điện thoại không hợp lệ']);
    });

    it('xem hồ sơ: chủ hồ sơ PERSONAL, HR mức HR, ADMIN chỉ mức danh bạ; nhân viên không xem trường nhạy cảm', async () => {
      expect((await http.get(`/api/v1/employees/${employeeId}`).set(EMPLOYEE).expect(200)).body.visibility).toBe('PERSONAL');
      expect((await http.get(`/api/v1/employees/${employeeId}`).set(HR).expect(200)).body.visibility).toBe('HR');
      const asAdmin = (await http.get(`/api/v1/employees/${employeeId}`).set(ADMIN).expect(200)).body;
      expect(asAdmin.visibility).toBe('PUBLIC');
      expect(asAdmin.dateOfBirth).toBeUndefined();
      await http.get(`/api/v1/employees/${employeeId}?include=sensitive`).set(EMPLOYEE).expect(403);
    });

    it('sửa hồ sơ: quản lý không sửa hồ sơ cấp dưới; ADMIN không sửa hồ sơ người khác hay trường nhạy cảm', async () => {
      await http.patch(`/api/v1/employees/${employeeId}`).set(MANAGER).send({ phone: '0912000444', version: 1 }).expect(403);
      await http.patch(`/api/v1/employees/${employeeId}`).set(MANAGER).send({ nationalId: '001234567890', version: 1 }).expect(403);
      await http.patch(`/api/v1/employees/${employeeId}`).set(ADMIN).send({ phone: '0912000555', version: 1 }).expect(403);
      await http.patch(`/api/v1/employees/${employeeId}`).set(ADMIN).send({ salary: '1000', version: 1 }).expect(403);
    });

    it('/me và số dư phép của tôi: mọi role, chưa đăng nhập thì 401', async () => {
      expect((await http.get('/api/v1/me').set(ADMIN).expect(200)).body.roles).toContain('ADMIN');
      expect((await http.get('/api/v1/leave-balances/me').set(MANAGER).expect(200)).body.length).toBeGreaterThan(0);
      await http.get('/api/v1/leave-balances/me').expect(401);
    });

    it('danh sách đơn: chờ duyệt cho MANAGER và HR (đơn của CEO); toàn hệ thống chỉ HR', async () => {
      await http.get('/api/v1/leave-requests/pending-approval').set(MANAGER).expect(200);
      await http.get('/api/v1/leave-requests/pending-approval').set(HR).expect(200);
      for (const who of [EMPLOYEE, ADMIN]) {
        await http.get('/api/v1/leave-requests/pending-approval').set(who).expect(403);
      }
      await http.get('/api/v1/leave-requests').set(HR).expect(200);
      for (const who of [MANAGER, ADMIN]) {
        await http.get('/api/v1/leave-requests').set(who).expect(403);
      }
    });
  });

  it('số dư phép của tôi', async () => {
    const res = await http.get('/api/v1/leave-balances/me').set(EMPLOYEE).expect(200);
    expect(res.body.map((b: any) => b.leaveType).sort()).toEqual(['ANNUAL', 'SICK', 'UNPAID']);
  });

  /** Issue #22 (FR-2.5, FR-4.4): một quản lý cho mỗi nhân viên trừ CEO; HR duyệt đơn của CEO. */
  describe('quản lý trực tiếp và CEO', () => {
    let ds: import('typeorm').DataSource;
    let ceo: { id: string; email: string; positionId: string };
    let terminatedId: string;
    let leaveDay: string;

    beforeAll(async () => {
      const { DataSource } = await import('typeorm');
      ds = app.get(DataSource);
      [ceo] = await ds.query(
        `SELECT e.id, e.work_email AS email, e.position_id AS "positionId" FROM employee.employee e
         JOIN org.position p ON p.id = e.position_id WHERE p.code = 'CEO' AND e.status <> 'TERMINATED'`,
      );
      [{ id: terminatedId }] = await ds.query(`SELECT id FROM employee.employee WHERE status = 'TERMINATED' LIMIT 1`);
      // Ngày làm việc đầu tiên sau ít nhất 7 ngày: ghi cứng ngày thì test hỏng khi ngày đó đã qua (không hủy được đơn đã bắt đầu).
      [{ day: leaveDay }] = await ds.query(
        `SELECT to_char(d, 'YYYY-MM-DD') AS day FROM generate_series(now()::date + 7, now()::date + 60, interval '1 day') d
          WHERE extract(isodow FROM d) < 6 AND d::date NOT IN (SELECT holiday_date FROM leave.holiday) ORDER BY d LIMIT 1`,
      );
    });

    it('tạo nhân viên không phải CEO mà thiếu quản lý → 400; tạo CEO thứ hai → 400', async () => {
      const dept = (await http.get('/api/v1/departments').set(HR)).body.find((d: any) => d.code !== 'HQ');
      const positions = (await http.get('/api/v1/positions').set(HR)).body;
      const staff = positions.find((p: any) => p.code !== 'CEO');
      const base = { fullName: 'Kiểm Thử Quản Lý', departmentId: dept.id, hireDate: '2026-11-01' };
      const res = await http
        .post('/api/v1/employees')
        .set(HR)
        .send({ ...base, employeeCode: 'E99001', workEmail: 'no-manager@hr.local', positionId: staff.id })
        .expect(400);
      expect(res.body.message).toMatch(/quản lý trực tiếp/);
      await http
        .post('/api/v1/employees')
        .set(HR)
        .send({ ...base, employeeCode: 'E99002', workEmail: 'second-ceo@hr.local', positionId: ceo.positionId })
        .expect(400);
    });

    it('gán quản lý đã nghỉ việc → 400; gán quản lý cho CEO → 400; bỏ quản lý của nhân viên → 400', async () => {
      expect((await transfer(employeeId, { managerId: terminatedId })).body.message).toMatch(/nghỉ việc/);
      expect((await transfer(ceo.id, { managerId })).body.message).toMatch(/CEO không có quản lý/);
      expect((await transfer(employeeId, { managerId: null })).body.message).toMatch(/quản lý trực tiếp/);
    });

    it('HR duyệt đơn của CEO; quản lý khác không duyệt được; HR thấy đơn CEO trong danh sách chờ duyệt', async () => {
      const CEO = as(ceo.email);
      const created = await http
        .post('/api/v1/leave-requests')
        .set(CEO)
        .set('Idempotency-Key', `ceo-${Date.now()}`)
        .send({ leaveType: 'ANNUAL', startDate: leaveDay, endDate: leaveDay })
        .expect(201);
      const r = created.body;
      try {
        const queue = await http.get('/api/v1/leave-requests/pending-approval').set(HR).expect(200);
        expect(queue.body.items.map((x: any) => x.id)).toContain(r.id);
        expect((await http.get(`/api/v1/leave-requests/${r.id}`).set(HR).expect(200)).body.canDecide).toBe(true);
        await http.post(`/api/v1/leave-requests/${r.id}/approve`).set(MANAGER).send({ version: r.version }).expect(403);
        const ok = await http.post(`/api/v1/leave-requests/${r.id}/approve`).set(HR).send({ version: r.version }).expect(200);
        expect(ok.body.status).toBe('APPROVED');
        // Đề nghị hủy đơn của CEO chỉ HR xác nhận, nên phải hiện trong danh sách chờ HR (review #120).
        await http.post(`/api/v1/leave-requests/${r.id}/cancel-request`).set(CEO).send({ version: ok.body.version, reason: 'Đổi lịch' }).expect(200);
        const hrQueue = (await http.get('/api/v1/leave-requests/pending-hr').set(HR).expect(200)).body.items;
        expect(hrQueue.find((x: any) => x.id === r.id)).toMatchObject({ kind: 'CANCEL_REQUEST' });
      } finally {
        await ds.query('DELETE FROM leave.leave_request_history WHERE request_id = $1', [r.id]);
        await ds.query('DELETE FROM leave.outbox WHERE aggregate_id = $1', [r.id]);
        await ds.query('DELETE FROM leave.leave_request WHERE id = $1', [r.id]);
        await ds.query(
          `UPDATE leave.leave_balance SET pending = GREATEST(pending - 1, 0)
           WHERE employee_id = $1 AND leave_type_id = (SELECT id FROM leave.leave_type WHERE code = 'ANNUAL') AND year = $2`,
          [ceo.id, Number(leaveDay.slice(0, 4))],
        );
      }
    });

    it('HR không duyệt được đơn của nhân viên khác CEO; người duyệt thấy canDecide', async () => {
      const r = (
        await http
          .post('/api/v1/leave-requests')
          .set(EMPLOYEE)
          .set('Idempotency-Key', `nonceo-${Date.now()}`)
          .send({ leaveType: 'ANNUAL', startDate: leaveDay, endDate: leaveDay })
          .expect(201)
      ).body;
      expect((await http.get(`/api/v1/leave-requests/${r.id}`).set(HR).expect(200)).body.canDecide).toBe(false);
      expect((await http.get(`/api/v1/leave-requests/${r.id}`).set(MANAGER).expect(200)).body.canDecide).toBe(true);
      await http.post(`/api/v1/leave-requests/${r.id}/approve`).set(HR).send({ version: r.version }).expect(403);
      await http.post(`/api/v1/leave-requests/${r.id}/cancel`).set(EMPLOYEE).send({ version: r.version }).expect(200);
    });
  });

  /**
   * Kho tài liệu (UC5, document-rules.md). Đặt STORAGE_BUCKET, STORAGE_ENDPOINT… thì chạy với S3 thật (S3Mock); không đặt thì
   * dùng bucket giả trong bộ nhớ.
   */
  describe('kho tài liệu', () => {
    let ds: import('typeorm').DataSource;
    let me: any;
    const pdf = (text: string) => Buffer.from(`%PDF-1.4\n${text}\n%%EOF\n`, 'latin1');
    const zip = Buffer.from('PK\x03\x04....photos/1.jpg.....', 'latin1');

    /** PUT file lên URL tải lên như trình duyệt (bucket giả: ghi thẳng vào bộ nhớ). */
    const putFile = async (up: { url: string; headers: Record<string, string> }, file: Buffer) => {
      if (docBucket) return docBucket.upload(up.url, file);
      const put = await fetch(up.url, { method: 'PUT', headers: up.headers, body: file });
      expect(put.ok).toBe(true);
    };
    const fileSpec = (fileName: string, file: Buffer) => ({ fileName, contentType: 'application/pdf', sizeBytes: file.length });

    /** HR khai báo file, PUT lên presigned URL như trình duyệt, rồi xác nhận. */
    const publish = async (title: string, scope: object, file = pdf(title), fileName = 'tai-lieu.pdf') => {
      const created = await http
        .post('/api/v1/documents')
        .set(HR)
        .send({ title, type: 'POLICY', scope, fileName, contentType: fileName.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: file.length })
        .expect(201);
      const up = created.body.upload;
      await putFile(up, file);
      const confirmed = await http.post(`/api/v1/documents/${created.body.document.id}/versions/${up.versionId}/confirm`).set(HR);
      return { id: created.body.document.id as string, versionId: up.versionId as string, confirmed };
    };

    beforeAll(async () => {
      const { DataSource } = await import('typeorm');
      ds = app.get(DataSource);
      me = (await http.get(`/api/v1/employees/${employeeId}/summary`).set(EMPLOYEE)).body;
      if (docBucket) return;
      // Storage test (S3Mock mới dựng) có thể chưa có bucket.
      const { S3Client, CreateBucketCommand } = await import('@aws-sdk/client-s3');
      const s3 = new S3Client({
        region: process.env.STORAGE_REGION ?? 'ap-southeast-1',
        endpoint: process.env.STORAGE_ENDPOINT,
        forcePathStyle: true,
        credentials: { accessKeyId: process.env.STORAGE_ACCESS_KEY_ID ?? 'x', secretAccessKey: process.env.STORAGE_SECRET_ACCESS_KEY ?? 'x' },
      });
      await s3.send(new CreateBucketCommand({ Bucket: process.env.STORAGE_BUCKET! })).catch(() => undefined);
    });

    afterAll(async () => {
      await ds.query(`DELETE FROM document.document WHERE title LIKE 'E2E %'`);
    });

    it('phạm vi phòng ban gồm phòng ban con; HR ngoài phạm vi không thấy; tải qua API đúng nội dung (DR-02, DR-03, DR-06)', async () => {
      const depts = (await http.get('/api/v1/departments').set(HR)).body;
      const parent = depts.find((d: any) => d.id === me.departmentId).parentId;
      const a = await publish('E2E Quy trình kỹ thuật', { departmentIds: [parent] });
      expect(a.confirmed.status).toBe(200);
      expect(a.confirmed.body.latest).toMatchObject({ versionNo: 1, status: 'READY' });

      const list = await http.get('/api/v1/documents?size=100').set(EMPLOYEE).expect(200);
      expect(list.body.items.map((d: any) => d.id)).toContain(a.id);
      const file = await http.get(`/api/v1/documents/${a.id}/download`).set(EMPLOYEE).buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      }).expect(200);
      expect(file.headers['content-type']).toBe('application/pdf');
      expect((file.body as Buffer).toString('latin1').startsWith('%PDF-1.4')).toBe(true);

      // HR không thuộc phạm vi: không thấy trong danh sách, không xem được, nhưng quản lý được metadata.
      expect((await http.get('/api/v1/documents?size=100').set(HR)).body.items.map((d: any) => d.id)).not.toContain(a.id);
      await http.get(`/api/v1/documents/${a.id}`).set(HR).expect(404);
      await http.get(`/api/v1/documents/${a.id}/download`).set(HR).expect(404);
      expect((await http.get(`/api/v1/documents/manage/${a.id}`).set(HR).expect(200)).body.scope.departmentIds).toEqual([parent]);
    });

    it('nhân viên tìm tài liệu theo từ khóa, không cần dấu; không lộ tài liệu ngoài phạm vi (FR-5.4, AC-5.2.10)', async () => {
      const open = await publish('E2E Quy chế nghỉ phép năm 2026', { all: true });
      const hrOnly = await publish('E2E Quy chế nghỉ phép dành cho HR', { roles: ['HR'] });
      const find = async (who: typeof EMPLOYEE, q: string) =>
        (await http.get(`/api/v1/documents?size=100&q=${encodeURIComponent(q)}`).set(who).expect(200)).body.items.map((d: any) => d.id);

      // Có dấu, không dấu, chữ hoa đều khớp.
      for (const q of ['nghỉ phép', 'nghi phep', 'NGHI PHEP NAM']) expect(await find(EMPLOYEE, q)).toContain(open.id);
      // Khớp từ khóa nhưng ngoài phạm vi thì không hiện (DR-08); HR trong phạm vi thì thấy.
      expect(await find(EMPLOYEE, 'nghi phep')).not.toContain(hrOnly.id);
      expect(await find(HR, 'nghi phep')).toEqual(expect.arrayContaining([open.id, hrOnly.id]));
      // Không khớp; ký tự đặc biệt của LIKE được hiểu đúng chữ.
      expect(await find(EMPLOYEE, 'khong-co-tai-lieu-nay')).toEqual([]);
      expect(await find(EMPLOYEE, '%')).toEqual([]);
      // Từ khóa quá dài bị từ chối.
      await http.get(`/api/v1/documents?q=${'a'.repeat(101)}`).set(EMPLOYEE).expect(400);
      // Trang quản lý của HR cũng tìm không cần dấu.
      const managed = (await http.get('/api/v1/documents/manage?size=100&q=quy%20che%20nghi%20phep').set(HR).expect(200)).body.items.map((d: any) => d.id);
      expect(managed).toEqual(expect.arrayContaining([open.id, hrOnly.id]));
    });

    it('phạm vi theo vai trò; ngoài phạm vi trả 404 như không tồn tại; chỉ HR quản lý kho (DR-02, DR-03, DR-08)', async () => {
      const b = await publish('E2E Chỉ dành cho HR', { roles: ['HR'] });
      expect(b.confirmed.status).toBe(200);
      await http.get(`/api/v1/documents/${b.id}`).set(EMPLOYEE).expect(404);
      await http.get(`/api/v1/documents/00000000-0000-4000-8000-000000000000`).set(EMPLOYEE).expect(404);
      expect((await http.get(`/api/v1/documents/${b.id}`).set(HR).expect(200)).body.title).toBe('E2E Chỉ dành cho HR');
      for (const who of [EMPLOYEE, MANAGER, ADMIN]) {
        await http.post('/api/v1/documents').set(who).send({}).expect(403);
        await http.get('/api/v1/documents/manage').set(who).expect(403);
        await http.post(`/api/v1/documents/${b.id}/hide`).set(who).expect(403);
      }
    });

    it('phiên bản mới không ghi đè phiên bản cũ; mặc định tải bản mới nhất (DR-04)', async () => {
      const c = await publish('E2E Nội quy', { all: true }, pdf('ban 1'));
      const v2 = await http.post(`/api/v1/documents/${c.id}/versions`).set(HR).send(fileSpec('noi-quy-v2.pdf', pdf('ban 2'))).expect(201);
      await putFile(v2.body, pdf('ban 2'));
      await http.post(`/api/v1/documents/${c.id}/versions/${v2.body.versionId}/confirm`).set(HR).expect(200);

      const detail = (await http.get(`/api/v1/documents/${c.id}`).set(EMPLOYEE).expect(200)).body;
      expect(detail.versions.map((v: any) => v.versionNo)).toEqual([2, 1]);
      expect(detail.latest.versionNo).toBe(2);
      const latest = await http.get(`/api/v1/documents/${c.id}/download`).set(EMPLOYEE).expect(200);
      expect(latest.headers['content-disposition']).toContain('noi-quy-v2.pdf');
      const old = await http.get(`/api/v1/documents/${c.id}/versions/${c.versionId}/download`).set(EMPLOYEE).expect(200);
      expect(old.headers['content-disposition']).toContain('tai-lieu.pdf');
    });

    it('file sai định dạng hoặc chưa tải lên bị từ chối (DR-01)', async () => {
      const fake = await publish('E2E File ZIP đổi tên', { all: true }, zip, 'gia-mao.docx');
      expect(fake.confirmed.status).toBe(400);
      expect(fake.confirmed.body.message).toMatch(/định dạng/);
      expect((await http.get(`/api/v1/documents/${fake.id}`).set(EMPLOYEE)).status).toBe(404);

      const big = await http.post('/api/v1/documents').set(HR)
        .send({ title: 'E2E Quá lớn', type: 'FORM', scope: { all: true }, fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 21 * 1024 * 1024 });
      expect(big.status).toBe(400);
      expect(big.body.fields).toHaveProperty('sizeBytes');
      // AC-5.1.4: lỗi kiểm ở service cũng có `fields` để form gắn lỗi đúng ô.
      const noScope = await http.post('/api/v1/documents').set(HR)
        .send({ title: 'E2E Không phạm vi', type: 'FORM', scope: {}, fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 100 });
      expect(noScope.status).toBe(400);
      expect(noScope.body.fields).toEqual({ scope: 'Tài liệu phải có ít nhất một phạm vi xem' });
      const png = await http.post('/api/v1/documents').set(HR)
        .send({ title: 'E2E Ảnh', type: 'FORM', scope: { all: true }, fileName: 'anh.png', contentType: 'image/png', sizeBytes: 100 });
      expect(png.body.fields).toHaveProperty('fileName');
      const mismatch = await http.post('/api/v1/documents').set(HR)
        .send({ title: 'E2E Sai loại', type: 'FORM', scope: { all: true }, fileName: 'a.pdf', contentType: 'application/msword', sizeBytes: 100 });
      expect(mismatch.body.fields).toHaveProperty('contentType');

      const pending = await http.post('/api/v1/documents').set(HR)
        .send({ title: 'E2E Chưa tải', type: 'FORM', scope: { all: true }, fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 100 }).expect(201);
      const r = await http.post(`/api/v1/documents/${pending.body.document.id}/versions/${pending.body.upload.versionId}/confirm`).set(HR);
      expect(r.status).toBe(400);
    });

    it('ẩn tài liệu thì không ai xem được, khôi phục thì xem lại được; đổi phòng ban mất quyền ngay (DR-05, DR-06)', async () => {
      const depts = (await http.get('/api/v1/departments').set(HR)).body;
      const d = await publish('E2E Theo phòng ban', { departmentIds: [me.departmentId] });
      await http.get(`/api/v1/documents/${d.id}`).set(EMPLOYEE).expect(200);

      const hidden = (await http.post(`/api/v1/documents/${d.id}/hide`).set(HR).expect(200)).body;
      expect(hidden.hidden).toBe(true);
      await http.get(`/api/v1/documents/${d.id}`).set(EMPLOYEE).expect(404);
      await http.get(`/api/v1/documents/${d.id}/download`).set(EMPLOYEE).expect(404);
      await http.post(`/api/v1/documents/${d.id}/restore`).set(HR).expect(200);
      await http.get(`/api/v1/documents/${d.id}`).set(EMPLOYEE).expect(200);

      const other = depts.find((x: any) => x.id !== me.departmentId && x.parentId !== me.departmentId && x.code !== 'HQ');
      expect((await transfer(me.id, { departmentId: other.id })).status).toBe(201);
      try {
        await http.get(`/api/v1/documents/${d.id}`).set(EMPLOYEE).expect(404);
      } finally {
        expect((await transfer(me.id, { departmentId: me.departmentId })).status).toBe(201);
      }
    });

    it('event tài liệu cho trợ lý: đăng, sửa, ẩn, khôi phục ghi outbox cùng giao dịch (UC5 13.2, AC-5.4.x, UC6)', async () => {
      const events = async (id: string) =>
        (await ds.query(`SELECT event_type, payload FROM leave.outbox WHERE aggregate_id = $1 ORDER BY id`, [id])) as Array<{ event_type: string; payload: any }>;
      const d = await publish('E2E Event trợ lý', { departmentIds: [me.departmentId], roles: ['HR'] });
      let rows = await events(d.id);
      expect(rows.map((r) => r.event_type)).toEqual(['DocumentPublished']);
      expect(rows[0].payload).toMatchObject({
        documentId: d.id,
        versionId: d.versionId,
        versionNo: 1,
        title: 'E2E Event trợ lý',
        hidden: false,
        scope: { all: false, departmentIds: [me.departmentId], roles: ['HR'] },
      });
      expect(rows[0].payload.objectKey).toMatch(/^documents\//);

      const cur = (await http.get(`/api/v1/documents/manage/${d.id}`).set(HR)).body;
      await http.patch(`/api/v1/documents/${d.id}`).set(HR).send({ title: 'E2E Event trợ lý 2', version: cur.version }).expect(200);
      await http.post(`/api/v1/documents/${d.id}/hide`).set(HR).expect(200);
      await http.post(`/api/v1/documents/${d.id}/restore`).set(HR).expect(200);
      rows = await events(d.id);
      expect(rows.map((r) => r.event_type)).toEqual(['DocumentPublished', 'DocumentUpdated', 'DocumentHidden', 'DocumentRestored']);
      expect(rows[1].payload).toMatchObject({ title: 'E2E Event trợ lý 2', scope: { departmentIds: [me.departmentId], roles: ['HR'] } });

      // Không đổi gì (gửi lại phạm vi cũ) thì không có event.
      const now = (await http.get(`/api/v1/documents/manage/${d.id}`).set(HR)).body;
      await http.patch(`/api/v1/documents/${d.id}`).set(HR).send({ title: 'E2E Event trợ lý 2', version: now.version }).expect(200);
      expect(await events(d.id)).toHaveLength(4);
    });

    it('sửa metadata cần version đúng (optimistic locking)', async () => {
      const e = await publish('E2E Đổi tên', { all: true });
      const cur = (await http.get(`/api/v1/documents/manage/${e.id}`).set(HR)).body;
      await http.patch(`/api/v1/documents/${e.id}`).set(HR).send({ title: 'E2E Đã đổi tên', version: cur.version + 3 }).expect(409);
      const ok = await http.patch(`/api/v1/documents/${e.id}`).set(HR).send({ title: 'E2E Đã đổi tên', version: cur.version }).expect(200);
      expect(ok.body.title).toBe('E2E Đã đổi tên');
      // Gửi lại phạm vi cũ không đổi gì: không tăng version.
      const same = await http.patch(`/api/v1/documents/${e.id}`).set(HR).send({ scope: { all: true }, version: ok.body.version }).expect(200);
      expect(same.body.version).toBe(ok.body.version);
    });

    it('phạm vi chỉ nhận đơn vị đang hoạt động; đơn vị đã có trong phạm vi thì giữ được (AC-5.1.9, D3)', async () => {
      const depts = (await http.get('/api/v1/departments').set(HR)).body;
      const unit = depts.find((x: any) => x.status === 'ACTIVE' && x.id !== me.departmentId && x.parentId);
      const f = await publish('E2E Phạm vi đơn vị', { departmentIds: [unit.id] });
      const { OrganizationService } = await import('../src/modules/organization/organization.service');
      const clearCache = () => (app.get(OrganizationService) as any).deptCache.clear();
      await ds.query(`UPDATE org.department SET status = 'INACTIVE' WHERE id = $1`, [unit.id]);
      clearCache();
      try {
        const created = await http.post('/api/v1/documents').set(HR)
          .send({ title: 'E2E Đơn vị ngừng', type: 'FORM', scope: { departmentIds: [unit.id] }, ...fileSpec('a.pdf', pdf('x')) });
        expect(created.status).toBe(400);
        expect(Object.keys(created.body.fields)).toEqual(['scope.departmentIds']);

        const cur = (await http.get(`/api/v1/documents/manage/${f.id}`).set(HR).expect(200)).body;
        expect(cur.scope.departments).toEqual([{ id: unit.id, name: unit.name, active: false }]);
        await http.patch(`/api/v1/documents/${f.id}`).set(HR).send({ scope: { departmentIds: [unit.id], roles: ['HR'] }, version: cur.version }).expect(200);
      } finally {
        await ds.query(`UPDATE org.department SET status = 'ACTIVE' WHERE id = $1`, [unit.id]);
        clearCache();
      }
    });

    it('trang quản lý: tìm theo tiêu đề, lọc đang hiện, đã ẩn, chưa có bản sẵn sàng', async () => {
      const g = await publish('E2E Lọc 50% đang hiện', { all: true });
      const pending = (await http.post('/api/v1/documents').set(HR)
        .send({ title: 'E2E Lọc chưa tải', type: 'FORM', scope: { all: true }, ...fileSpec('a.pdf', pdf('y')) }).expect(201)).body.document;
      const ids = async (query: string) =>
        (await http.get(`/api/v1/documents/manage?size=100&${query}`).set(HR).expect(200)).body.items.map((d: any) => d.id);

      expect(await ids('q=50%25')).toEqual([g.id]);
      expect(await ids(`q=${encodeURIComponent('e2e lọc')}&state=VISIBLE`)).toEqual([g.id]);
      expect(await ids(`q=${encodeURIComponent('E2E Lọc')}&state=NOT_READY`)).toEqual([pending.id]);
      await http.post(`/api/v1/documents/${g.id}/hide`).set(HR).expect(200);
      expect(await ids(`q=${encodeURIComponent('E2E Lọc')}&state=HIDDEN`)).toEqual([g.id]);
      await http.get('/api/v1/documents/manage?state=OTHER').set(HR).expect(400);
    });

    it('kho chưa cấu hình: danh sách vẫn 200, API đụng tới file trả 503 (AC-5.1.7)', async () => {
      if (!docBucket) return;
      docBucket.enabled = false;
      try {
        await http.get('/api/v1/documents').set(EMPLOYEE).expect(200);
        await http.get('/api/v1/documents/manage').set(HR).expect(200);
        const r = await http.post('/api/v1/documents').set(HR)
          .send({ title: 'E2E Không có kho', type: 'FORM', scope: { all: true }, ...fileSpec('a.pdf', pdf('z')) });
        expect(r.status).toBe(503);
      } finally {
        docBucket.enabled = true;
      }
    });
  });

  describe('UC1 toàn vẹn hồ sơ (AC-1.4.3, 1.4.4, 1.6.2, 1.6.3, 1.7.1, 1.7.2; UC2 AC-2.4.6, 2.4.7)', () => {
    const auditOf = async (id: string) =>
      (await http.get(`/api/v1/audit-logs?entity=employee&entityId=${id}`).set(HR).expect(200)).body.items;

    it('sửa hồ sơ không kèm version → 400 (AC-1.6.2)', async () => {
      await http.patch(`/api/v1/employees/${employeeId}`).set(HR).send({ address: 'Không version' }).expect(400);
    });

    it('chỉ đổi lương cũng tăng version: người mở form cũ nhận 409 (AC-1.6.3)', async () => {
      const v = await versionOf(employeeId);
      await http.patch(`/api/v1/employees/${employeeId}`).set(HR).send({ salary: '26000000', version: v }).expect(200);
      expect(await versionOf(employeeId)).toBe(v + 1);
      await http.patch(`/api/v1/employees/${employeeId}`).set(HR).send({ address: 'HR2 ghi đè', version: v }).expect(409);
    });

    it('audit theo nhóm trường: ngày vào làm có giá trị cũ, mới; địa chỉ chỉ có tên (AC-1.4.3, AC-1.4.4)', async () => {
      const before = (await http.get(`/api/v1/employees/${employeeId}`).set(HR)).body;
      const newDate = before.hireDate === '2016-03-08' ? '2016-03-09' : '2016-03-08';
      await http
        .patch(`/api/v1/employees/${employeeId}`)
        .set(HR)
        .send({ hireDate: newDate, address: `${Date.now() % 1000} Đường Kiểm Thử`, version: before.version })
        .expect(200);
      const log = (await auditOf(employeeId)).find((l: any) => l.action === 'UPDATE' && l.changedFields?.hireDate);
      expect(log.changedFields.hireDate).toEqual({ from: before.hireDate, to: newDate });
      expect(log.changedFields.address).toBe('***');
      expect(JSON.stringify(log.changedFields)).not.toContain('Kiểm Thử');
      const v6 = await versionOf(employeeId);
      await http
        .patch(`/api/v1/employees/${employeeId}`)
        .set(HR)
        .send({ hireDate: before.hireDate, address: before.address, version: v6 })
        .expect(200);
    });

    it('HR sửa email công ty: trùng thì 409; mã nhân viên không sửa được (AC-1.4.4)', async () => {
      const other = (await http.get(`/api/v1/employees/${strangerId}`).set(HR)).body;
      const v7 = await versionOf(employeeId);
      await http
        .patch(`/api/v1/employees/${employeeId}`)
        .set(HR)
        .send({ workEmail: other.workEmail.toUpperCase(), version: v7 })
        .expect(409);
      const v8 = await versionOf(employeeId);
      await http
        .patch(`/api/v1/employees/${employeeId}`)
        .set(HR)
        .send({ employeeCode: 'E99999', version: v8 })
        .expect(400);
    });

    it('không cho nghỉ việc khi còn cấp dưới (AC-1.7.1)', async () => {
      const v9 = await versionOf(managerId);
      const res = await http
        .patch(`/api/v1/employees/${managerId}`)
        .set(HR)
        .send({ status: 'TERMINATED', version: v9 })
        .expect(400);
      expect(res.body.message).toMatch(/cấp dưới/);
    });

    it('người đã nghỉ việc gọi API bằng token còn hạn → 403 (AC-1.7.2)', async () => {
      const positions = (await http.get('/api/v1/positions').set(HR)).body;
      const me = (await http.get(`/api/v1/employees/${employeeId}`).set(HR)).body;
      const email = `leaver-${Date.now() % 100000}@hr.local`;
      const created = (
        await http
          .post('/api/v1/employees')
          .set(HR)
          .send({
            employeeCode: `E9${String(Date.now()).slice(-4)}`,
            fullName: 'Người Sắp Nghỉ',
            workEmail: email,
            departmentId: me.departmentId,
            positionId: positions.find((p: any) => p.code !== 'CEO').id,
            managerId,
            hireDate: '2026-11-01',
          })
          .expect(201)
      ).body;
      const { DataSource } = await import('typeorm');
      const ds = app.get(DataSource);
      try {
        await http.get('/api/v1/me').set(as(email)).expect(200);
        const v10 = await versionOf(created.id);
        await http
          .patch(`/api/v1/employees/${created.id}`)
          .set(HR)
          .send({ status: 'TERMINATED', version: v10 })
          .expect(200);
        await http.get('/api/v1/me').set(as(email)).expect(403);
      } finally {
        await ds.query('DELETE FROM iam.user_account WHERE employee_id = $1', [created.id]);
        await ds.query('DELETE FROM employee.employment_assignment WHERE employee_id = $1', [created.id]);
        await ds.query('DELETE FROM employee.employee WHERE id = $1', [created.id]);
      }
    });

    it('cây tổ chức chỉ một gốc; trưởng đơn vị phải đang làm việc (UC2 AC-2.4.6, AC-2.4.7)', async () => {
      const depts = (await http.get('/api/v1/departments').set(HR)).body;
      const hq = depts.find((d: any) => d.code === 'HQ');
      const child = depts.find((d: any) => d.parentId === hq.id);
      const code = () => `T-${Math.floor(Math.random() * 1e5)}`;
      await http
        .post('/api/v1/departments')
        .set(HR)
        .send({ code: code(), name: 'Gốc thứ hai', office: 'Hà Nội', unitType: 'COMPANY' })
        .expect(400);
      await http.patch(`/api/v1/departments/${child.id}`).set(HR).send({ parentId: null }).expect(400);
      const { DataSource } = await import('typeorm');
      const [{ id: leaver }] = await app.get(DataSource).query(`SELECT id FROM employee.employee WHERE status = 'TERMINATED' LIMIT 1`);
      await http
        .post('/api/v1/departments')
        .set(HR)
        .send({ code: code(), name: 'Trưởng đã nghỉ', office: 'Hà Nội', unitType: 'DEPARTMENT', parentId: hq.id, headEmployeeId: leaver })
        .expect(400);
    });
  });

  describe('UC1 yêu cầu cập nhật hồ sơ và nhật ký (AC-1.2.x, AC-1.6.4, AC-1.9.x, AC-1.11.x)', () => {
    let seq = 0;
    const key = () => ({ 'Idempotency-Key': `e2e-${Date.now()}-${++seq}` });
    const submit = (body: object, who = EMPLOYEE, k = key()) =>
      http.post(`/api/v1/employees/${employeeId}/change-requests`).set(who).set(k).send(body);
    const contact = { fullName: 'Lê Văn Khẩn', relation: 'Cha', phone: '0912 111 222' };

    beforeAll(async () => {
      const { DataSource } = await import('typeorm');
      const ds = app.get(DataSource);
      // Dọn dữ liệu của lần chạy trước để đếm số dòng, số yêu cầu đúng.
      await ds.query(`UPDATE employee.profile_change_request SET status = 'CANCELLED' WHERE employee_id = $1 AND status = 'PENDING'`, [employeeId]);
      await ds.query(`UPDATE employee.profile_item SET deleted_at = now() WHERE employee_id = $1 AND deleted_at IS NULL`, [employeeId]);
    });

    it('sửa điện thoại qua yêu cầu: 202, hồ sơ và version chưa đổi; số sai mẫu 400 (AC-1.2.1, 1.2.3)', async () => {
      const before = (await http.get(`/api/v1/employees/${employeeId}/profile/personal`).set(EMPLOYEE)).body;
      const bad = await submit({ section: 'personal', action: 'UPDATE', proposed: { phone: 'abc' } }).expect(400);
      expect(bad.body.fields.phone).toBeDefined();
      const res = await submit({ section: 'personal', action: 'UPDATE', proposed: { phone: '0912 555 666' } }).expect(202);
      expect(res.body).toMatchObject({ status: 'PENDING', section: 'personal', baseVersion: before.version });
      const after = (await http.get(`/api/v1/employees/${employeeId}/profile/personal`).set(EMPLOYEE)).body;
      expect(after.version).toBe(before.version);
      expect(after.phone).toBe(before.phone);
      expect(after.requests.map((r: any) => r.id)).toContain(res.body.id);
      // Quản lý trực tiếp chỉ thấy dữ liệu hiện tại (AC-1.9.2).
      const asManager = (await http.get(`/api/v1/employees/${employeeId}/profile/personal`).set(MANAGER)).body;
      expect(asManager.requests).toEqual([]);
    });

    it('HR duyệt: hồ sơ đổi, version tăng, audit không có giá trị; duyệt lại trả lại yêu cầu (AC-1.9.4, E20)', async () => {
      const req = (await submit({ section: 'personal', action: 'UPDATE', proposed: { address: `${Date.now() % 1000} Đường Duyệt` } }).expect(202)).body;
      const v = await versionOf(employeeId);
      await http.post(`/api/v1/change-requests/${req.id}/approve`).set(EMPLOYEE).expect(403);
      const ok = await http.post(`/api/v1/change-requests/${req.id}/approve`).set(HR).expect(200);
      expect(ok.body.status).toBe('APPROVED');
      expect(await versionOf(employeeId)).toBe(v + 1);
      const p = (await http.get(`/api/v1/employees/${employeeId}/profile/personal`).set(EMPLOYEE)).body;
      expect(p.address).toMatch(/Đường Duyệt$/);
      await http.post(`/api/v1/change-requests/${req.id}/approve`).set(HR).expect(200);
      const logs = (await http.get(`/api/v1/audit-logs?entity=employee&entityId=${employeeId}`).set(HR)).body.items;
      const approve = logs.filter((l: any) => l.action === 'PROFILE_CHANGE_APPROVE' && l.changedFields.requestId === req.id);
      expect(approve).toHaveLength(1);
      expect(JSON.stringify(approve[0].changedFields)).not.toContain('Đường Duyệt');
    });

    it('thêm liên hệ khẩn cấp: chờ duyệt, từ chối cần lý do; nhân viên thấy lý do, đóng được (AC-1.9.1, 1.9.5)', async () => {
      const req = (await submit({ section: 'emergency-contacts', action: 'CREATE', proposed: contact }).expect(202)).body;
      let section = (await http.get(`/api/v1/employees/${employeeId}/profile/emergency-contacts`).set(EMPLOYEE)).body;
      expect(section.rows).toHaveLength(0);
      expect(section.requests[0]).toMatchObject({ id: req.id, action: 'CREATE', proposed: contact });
      await http.post(`/api/v1/change-requests/${req.id}/reject`).set(HR).send({}).expect(400);
      await http.post(`/api/v1/change-requests/${req.id}/reject`).set(HR).send({ reason: 'Thiếu giấy tờ' }).expect(200);
      section = (await http.get(`/api/v1/employees/${employeeId}/profile/emergency-contacts`).set(EMPLOYEE)).body;
      expect(section.requests[0]).toMatchObject({ status: 'REJECTED', rejectReason: 'Thiếu giấy tờ' });
      const logs = (await http.get(`/api/v1/audit-logs?entity=employee&entityId=${employeeId}`).set(HR)).body.items;
      expect(JSON.stringify(logs.find((l: any) => l.action === 'PROFILE_CHANGE_REJECT'))).not.toContain('Thiếu giấy tờ');
      await http.post(`/api/v1/employees/${employeeId}/change-requests/${req.id}/acknowledge`).set(EMPLOYEE).expect(204);
      section = (await http.get(`/api/v1/employees/${employeeId}/profile/emergency-contacts`).set(EMPLOYEE)).body;
      expect(section.requests).toEqual([]);
    });

    it('Idempotency-Key: gửi lại trả yêu cầu cũ; thiếu key 400; nhân viên hủy được (AC-1.9.12, AC-1.9.2)', async () => {
      const k = key();
      const a = (await submit({ section: 'emergency-contacts', action: 'CREATE', proposed: contact }, EMPLOYEE, k).expect(202)).body;
      const b = (await submit({ section: 'emergency-contacts', action: 'CREATE', proposed: contact }, EMPLOYEE, k).expect(202)).body;
      expect(b.id).toBe(a.id);
      await http
        .post(`/api/v1/employees/${employeeId}/change-requests`)
        .set(EMPLOYEE)
        .send({ section: 'emergency-contacts', action: 'CREATE', proposed: contact })
        .expect(400);
      await http.delete(`/api/v1/employees/${employeeId}/change-requests/${a.id}`).set(EMPLOYEE).expect(204);
      await http.delete(`/api/v1/employees/${employeeId}/change-requests/${a.id}`).set(EMPLOYEE).expect(409);
    });

    it('mục HR quản lý, hồ sơ người khác, sai dữ liệu, quá số dòng → 403, 403, 400, 409 (AC-1.9.8, AC-1.9.9)', async () => {
      await submit({ section: 'salary', action: 'UPDATE', proposed: { salary: '1' } }).expect(403);
      await http
        .post(`/api/v1/employees/${strangerId}/change-requests`)
        .set(EMPLOYEE)
        .set(key())
        .send({ section: 'emergency-contacts', action: 'CREATE', proposed: contact })
        .expect(403);
      await submit({ section: 'emergency-contacts', action: 'CREATE', proposed: { ...contact, relation: 'Bạn' } }).expect(400);
      for (let i = 0; i < 3; i++) await submit({ section: 'emergency-contacts', action: 'CREATE', proposed: contact }).expect(202);
      await submit({ section: 'emergency-contacts', action: 'CREATE', proposed: contact }).expect(409);
    });

    it('duyệt khi dòng đã đổi sau khi gửi → 409; mỗi dòng có version riêng (AC-1.6.4, AC-1.9.6)', async () => {
      const pending = (await http.get(`/api/v1/change-requests?section=emergency-contacts&size=100`).set(HR).expect(200)).body.items.filter(
        (r: any) => r.employeeId === employeeId,
      );
      await http.post(`/api/v1/change-requests/${pending[0].id}/approve`).set(HR).expect(200);
      const row = (await http.get(`/api/v1/employees/${employeeId}/profile/emergency-contacts`).set(EMPLOYEE)).body.rows[0];
      expect(row).toMatchObject({ version: 1, data: contact });
      const upd = (
        await submit({
          section: 'emergency-contacts',
          action: 'UPDATE',
          itemId: row.id,
          baseVersion: row.version,
          proposed: { ...contact, phone: '0912 999 888' },
        }).expect(202)
      ).body;
      // HR sửa thẳng dòng đó trước (A9).
      await http
        .patch(`/api/v1/employees/${employeeId}/profile/emergency-contacts/${row.id}`)
        .set(HR)
        .send({ version: row.version, data: { ...contact, fullName: 'Lê Văn Sửa' } })
        .expect(204);
      await http.post(`/api/v1/change-requests/${upd.id}/approve`).set(HR).expect(409);
    });

    it('người phụ thuộc: mã số thuế mã hóa, chỉ hiện khi bấm mắt; HR xem đề xuất nhạy cảm (AC-1.9.3, 1.9.11)', async () => {
      const req = (
        await submit({
          section: 'relatives',
          action: 'CREATE',
          proposed: { fullName: 'Trần Bé', relation: 'Con', dateOfBirth: '2018-02-03', isDependent: true, taxId: '012345678901', dependentFrom: '2026-01' },
        }).expect(202)
      ).body;
      expect(req.proposed).not.toHaveProperty('taxId');
      expect(req.proposedSensitive.taxId).toEqual({ hasValue: true, value: null });
      const masked = (await http.get(`/api/v1/change-requests/${req.id}`).set(HR).expect(200)).body;
      expect(masked.proposedSensitive.taxId.value).toBeNull();
      const shown = (await http.get(`/api/v1/change-requests/${req.id}?reveal=true`).set(HR).expect(200)).body;
      expect(shown.proposedSensitive.taxId.value).toBe('012345678901');
      await http.post(`/api/v1/change-requests/${req.id}/approve`).set(HR).expect(200);
      const { DataSource } = await import('typeorm');
      const [raw] = await app.get(DataSource).query(`SELECT sensitive_data FROM employee.profile_item WHERE change_request_id = $1`, [req.id]);
      expect(raw.sensitive_data).not.toContain('012345678901');
      const rows = (await http.get(`/api/v1/employees/${employeeId}/profile/relatives?reveal=true`).set(EMPLOYEE).expect(200)).body.rows;
      expect(rows[0].sensitive.taxId.value).toBe('012345678901');
    });

    it('HR xem danh sách chờ, cũ nhất trước; quản lý không xem được (AC-1.9.3)', async () => {
      await http.get('/api/v1/change-requests').set(MANAGER).expect(403);
      const list = (await http.get('/api/v1/change-requests?size=100').set(HR).expect(200)).body.items;
      const times = list.map((r: any) => r.submittedAt);
      expect([...times].sort()).toEqual(times);
      expect(list[0]).toHaveProperty('overdue');
    });

    it('lịch sử thay đổi: chủ hồ sơ và HR xem, không có giá trị; quản lý 403 (AC-1.11.1, 1.11.2)', async () => {
      const h = (await http.get(`/api/v1/employees/${employeeId}/history?size=50`).set(EMPLOYEE).expect(200)).body;
      const actions = h.items.map((x: any) => x.action);
      expect(actions).toEqual(expect.arrayContaining(['PROFILE_CHANGE_SUBMIT', 'PROFILE_CHANGE_APPROVE', 'PROFILE_CHANGE_REJECT']));
      expect(JSON.stringify(h)).not.toContain('Lê Văn Khẩn');
      await http.get(`/api/v1/employees/${employeeId}/history?section=relatives`).set(HR).expect(200);
      await http.get(`/api/v1/employees/${employeeId}/history`).set(MANAGER).expect(403);
    });
  });

  describe('UC1 file hồ sơ (AC-1.10.x, AC-1.14.2, AC-1.14.3)', () => {
    let seq = 0;
    const key = () => ({ 'Idempotency-Key': `e2e-file-${Date.now()}-${++seq}` });
    const pdf = (tag: string) => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from(`e2e ${tag} ${Date.now()} ${Math.random()}`)]);
    const PDF = 'application/pdf';

    /** Xin URL, "PUT" vào bucket giả, xác nhận. */
    const upload = async (who: Record<string, string>, section: string, name: string, type: string, body: Buffer, opts: { declaredSize?: number; itemId?: string | null } = {}) => {
      const r = await http
        .post(`/api/v1/employees/${employeeId}/files`)
        .set(who)
        .send({ section, itemId: opts.itemId, fileName: name, contentType: type, size: opts.declaredSize ?? body.length, sha256: sha256(body) });
      if (r.status !== 201 || r.body.existing) return { req: r, confirm: null as any };
      bucket.upload(r.body.upload.url, body);
      const confirm = await http.post(`/api/v1/employees/${employeeId}/files/${r.body.file.id}/confirm`).set(who);
      return { req: r, confirm };
    };

    beforeAll(async () => {
      const { DataSource } = await import('typeorm');
      const ds = app.get(DataSource);
      await ds.query(`UPDATE employee.employee SET avatar_file_id = NULL WHERE id = $1`, [employeeId]);
      await ds.query(`UPDATE employee.profile_change_request SET status = 'CANCELLED' WHERE employee_id = $1 AND status = 'PENDING'`, [employeeId]);
      await ds.query(`UPDATE employee.profile_file SET status = 'DELETED' WHERE employee_id = $1 AND status <> 'DELETED'`, [employeeId]);
    });

    it('chưa cấu hình bucket hồ sơ: thao tác file 503, xem hồ sơ vẫn chạy (AC-1.10.9)', async () => {
      bucket.enabled = false;
      try {
        await http
          .post(`/api/v1/employees/${employeeId}/files`)
          .set(EMPLOYEE)
          .send({ section: 'cv', fileName: 'cv.pdf', contentType: PDF, size: 10, sha256: sha256(Buffer.from('x')) })
          .expect(503);
        await http.get(`/api/v1/employees/${employeeId}/summary`).set(EMPLOYEE).expect(200);
      } finally {
        bucket.enabled = true;
      }
    });

    it('tải CV: PENDING_REVIEW, audit không có tên file; HR duyệt yêu cầu thì READY (AC-1.10.1, AC-1.9.4)', async () => {
      const { req, confirm } = await upload(EMPLOYEE, 'cv', 'CV Trần Thị Nhân.pdf', PDF, pdf('cv'));
      expect(req.status).toBe(201);
      expect(req.body.upload.expiresInSeconds).toBe(600);
      expect(confirm.status).toBe(200);
      expect(confirm.body.status).toBe('PENDING_REVIEW');
      const logs = (await http.get(`/api/v1/audit-logs?entity=employee&entityId=${employeeId}`).set(HR)).body.items;
      const up = logs.find((l: any) => l.action === 'PROFILE_FILE_UPLOAD' && l.changedFields.fileId === confirm.body.id);
      expect(up.changedFields).toMatchObject({ section: 'cv', contentType: PDF, sha256: expect.any(String) });
      expect(JSON.stringify(up.changedFields)).not.toContain('Trần Thị Nhân'); // tên file gốc; `actorName` là tên người tải, không lưu trong audit

      const cr = (await http.post(`/api/v1/employees/${employeeId}/change-requests`).set(EMPLOYEE).set(key()).send({ section: 'cv', action: 'CREATE', fileIds: [confirm.body.id] }).expect(202)).body;
      expect(cr.files[0]).toMatchObject({ id: confirm.body.id, status: 'PENDING_REVIEW' });
      await http.post(`/api/v1/change-requests/${cr.id}/approve`).set(HR).expect(200);
      const files = (await http.get(`/api/v1/employees/${employeeId}/files?section=cv`).set(EMPLOYEE).expect(200)).body;
      expect(files.find((f: any) => f.id === confirm.body.id).status).toBe('READY');
    });

    it('tải lại cùng nội dung trả file cũ (AC-1.10.4)', async () => {
      const body = pdf('dup');
      const first = await upload(EMPLOYEE, 'cv', 'a.pdf', PDF, body);
      const cr = (await http.post(`/api/v1/employees/${employeeId}/change-requests`).set(EMPLOYEE).set(key()).send({ section: 'cv', action: 'CREATE', fileIds: [first.confirm.body.id] }).expect(202)).body;
      await http.post(`/api/v1/change-requests/${cr.id}/approve`).set(HR).expect(200);
      const again = await upload(EMPLOYEE, 'cv', 'b.pdf', PDF, body);
      expect(again.req.body).toMatchObject({ existing: true, file: { id: first.confirm.body.id } });
    });

    it('nội dung không khớp loại hoặc sai dung lượng: 400, file REJECTED, object bị xóa (AC-1.10.2, E12, E13)', async () => {
      const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('zip giả ' + Date.now())]);
      const fake = await upload(EMPLOYEE, 'cv', 'giả.pdf', PDF, zip);
      expect(fake.confirm.status).toBe(400);
      await http.post(`/api/v1/employees/${employeeId}/files/${fake.req.body.file.id}/confirm`).set(EMPLOYEE).expect(200);
      const files = (await http.get(`/api/v1/employees/${employeeId}/files?section=cv`).set(HR)).body;
      expect(files.map((f: any) => f.id)).not.toContain(fake.req.body.file.id);
      // Chưa PUT lên storage thì 400 và file vẫn chờ.
      const body = pdf('missing');
      const r = await http.post(`/api/v1/employees/${employeeId}/files`).set(EMPLOYEE).send({ section: 'cv', fileName: 'x.pdf', contentType: PDF, size: body.length, sha256: sha256(body) }).expect(201);
      await http.post(`/api/v1/employees/${employeeId}/files/${r.body.file.id}/confirm`).set(EMPLOYEE).expect(400);
      // Khai báo sai: .exe, quá 10 MiB.
      await http.post(`/api/v1/employees/${employeeId}/files`).set(EMPLOYEE).send({ section: 'cv', fileName: 'x.exe', contentType: 'application/octet-stream', size: 5, sha256: sha256(body) }).expect(400);
      await http.post(`/api/v1/employees/${employeeId}/files`).set(EMPLOYEE).send({ section: 'cv', fileName: 'x.pdf', contentType: PDF, size: 11 * 1024 * 1024, sha256: sha256(body) }).expect(400);
    });

    it('tải xuống: attachment, nosniff, không có link storage; người khác 404; HR tải có audit (AC-1.10.5, 1.10.6)', async () => {
      const ready = (await http.get(`/api/v1/employees/${employeeId}/files?section=cv`).set(EMPLOYEE)).body.find((f: any) => f.status === 'READY');
      const res = await http.get(`/api/v1/employees/${employeeId}/files/${ready.id}/download`).set(EMPLOYEE).buffer(true).expect(200);
      expect(res.headers['content-disposition']).toMatch(/^attachment;/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(JSON.stringify(res.headers)).not.toContain('memory://');
      await http.get(`/api/v1/employees/${employeeId}/files/${ready.id}/download`).set(MANAGER).expect(404);
      await http.get(`/api/v1/employees/${employeeId}/files?section=cv`).set(MANAGER).expect(404);
      await http.get(`/api/v1/employees/${employeeId}/files/${ready.id}/download`).set(HR).expect(200);
      const logs = (await http.get(`/api/v1/audit-logs?entity=employee&entityId=${employeeId}`).set(HR)).body.items;
      expect(logs[0]).toMatchObject({ action: 'PROFILE_FILE_DOWNLOAD' });
    });

    it('file HR tải lên: READY ngay, nhân viên không đề xuất xóa được; HR xóa thì nhân viên không tải được (A8, E14, AC-1.10.7)', async () => {
      const hrFile = await upload(HR, 'cv', 'quyết định.pdf', PDF, pdf('hr'));
      expect(hrFile.confirm.body.status).toBe('READY');
      await http.post(`/api/v1/employees/${employeeId}/change-requests`).set(EMPLOYEE).set(key()).send({ section: 'cv', action: 'DELETE', fileIds: [hrFile.confirm.body.id] }).expect(403);
      await http.delete(`/api/v1/employees/${employeeId}/files/${hrFile.confirm.body.id}`).set(EMPLOYEE).expect(403);
      await http.delete(`/api/v1/employees/${employeeId}/files/${hrFile.confirm.body.id}`).set(HR).expect(204);
      await http.get(`/api/v1/employees/${employeeId}/files/${hrFile.confirm.body.id}/download`).set(EMPLOYEE).expect(404);
      await http.get(`/api/v1/employees/${employeeId}/files/${hrFile.confirm.body.id}/download`).set(HR).expect(200);
      expect([...bucket.tags.values()]).toContainEqual({ deleted: 'true' });
    });

    it('ảnh đại diện: cắt 512 × 512, bỏ EXIF; duyệt xong mọi người thấy (AC-1.10.3)', async () => {
      const sharp = (await import('sharp')).default;
      const png = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#0e7490' } })
        .png()
        .withMetadata({ exif: { IFD0: { Copyright: 'GPS test' } } })
        .toBuffer();
      const { confirm } = await upload(EMPLOYEE, 'avatar', 'me.png', 'image/png', png);
      expect(confirm.body).toMatchObject({ status: 'PENDING_REVIEW', contentType: 'image/jpeg' });
      const cr = (await http.post(`/api/v1/employees/${employeeId}/change-requests`).set(EMPLOYEE).set(key()).send({ section: 'avatar', action: 'CREATE', fileIds: [confirm.body.id] }).expect(202)).body;
      expect((await http.get(`/api/v1/employees/${employeeId}/summary`).set(ADMIN)).body.hasAvatar).toBe(false);
      await http.post(`/api/v1/change-requests/${cr.id}/approve`).set(HR).expect(200);
      expect((await http.get(`/api/v1/employees/${employeeId}/summary`).set(ADMIN)).body.hasAvatar).toBe(true);
      const img = await http.get(`/api/v1/employees/${employeeId}/avatar`).set(ADMIN).buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      }).expect(200);
      const m = await sharp(img.body as Buffer).metadata();
      expect([m.width, m.height, m.format]).toEqual([512, 512, 'jpeg']);
      expect(m.exif).toBeUndefined();
      // Ảnh đại diện quá 2 MiB bị từ chối từ khai báo.
      await http.post(`/api/v1/employees/${employeeId}/files`).set(EMPLOYEE).send({ section: 'avatar', fileName: 'a.png', contentType: 'image/png', size: 3 * 1024 * 1024, sha256: sha256(png) }).expect(400);
    });

    it('người khác không tải file lên hồ sơ người khác (404 như không tồn tại)', async () => {
      const body = pdf('other');
      await http
        .post(`/api/v1/employees/${employeeId}/files`)
        .set(MANAGER)
        .send({ section: 'cv', fileName: 'x.pdf', contentType: PDF, size: body.length, sha256: sha256(body) })
        .expect(404);
    });
  });

  describe('UC1 mục HR quản lý và thuế TNCN (FR-1.12, AC-1.9.11)', () => {
    const today = new Date().toISOString().slice(0, 10);
    const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const post = (section: string, data: object) => http.post(`/api/v1/employees/${employeeId}/profile/${section}`).set(HR).send({ data });

    beforeAll(async () => {
      const { DataSource } = await import('typeorm');
      await app.get(DataSource).query(
        `UPDATE employee.profile_item SET deleted_at = now() WHERE employee_id = $1 AND section IN ('contracts', 'salary', 'tax', 'health-insurance') AND deleted_at IS NULL`,
        [employeeId],
      );
      await app.get(DataSource).query(
        `UPDATE employee.profile_change_request SET status = 'CANCELLED' WHERE employee_id = $1 AND section = 'health-insurance' AND status IN ('PENDING', 'APPROVED')`,
        [employeeId],
      );
    });

    it('hợp đồng: quá thời hạn luật cho phép → 400 ở ô Ngày kết thúc; chưa có hợp đồng thì đầu trang trả null (AC-1.12.6, AC-1.12.7)', async () => {
      const s = (await http.get(`/api/v1/employees/${employeeId}/summary`).set(EMPLOYEE).expect(200)).body;
      expect(s.contractType).toBeNull();
      const long = await post('contracts', { type: 'FIXED_TERM', number: 'HĐ-E2E-0', startDate: '2025-01-01', endDate: '2028-01-01' }).expect(400);
      expect(long.body.fields).toHaveProperty('endDate');
      const probation = await post('contracts', { type: 'PROBATION', number: 'HĐ-E2E-0', startDate: '2025-01-01', endDate: '2025-06-30' }).expect(400);
      expect(probation.body.fields).toHaveProperty('endDate');
    });

    it('hợp đồng: HR thêm, trùng khoảng ngày 409; đầu trang hiện loại đang hiệu lực; sắp hết hạn có trong danh sách (AC-1.12.1, 1.12.2, 1.12.5)', async () => {
      await post('contracts', { type: 'FIXED_TERM', number: 'HĐ-E2E-1', startDate: plusDays(-700), endDate: plusDays(20) }).expect(204);
      await post('contracts', { type: 'FIXED_TERM', number: 'HĐ-E2E-2', startDate: today, endDate: plusDays(400) }).expect(409);
      const s = (await http.get(`/api/v1/employees/${employeeId}/summary`).set(MANAGER).expect(200)).body;
      expect(s.contractType).toBe('Hợp đồng lao động xác định thời hạn');
      const expiring = (await http.get('/api/v1/contracts/expiring?days=30').set(HR).expect(200)).body;
      expect(expiring.map((c: any) => c.employeeId)).toContain(employeeId);
      await http.get('/api/v1/contracts/expiring').set(EMPLOYEE).expect(403);
    });

    it('nhân viên xem được mục HR quản lý của mình, không gửi yêu cầu được; quản lý không thấy mục CN (AC-1.12.4, AC-1.9.8)', async () => {
      const own = (await http.get(`/api/v1/employees/${employeeId}/profile/contracts`).set(EMPLOYEE).expect(200)).body;
      expect(own).toMatchObject({ canPropose: false, canEdit: false });
      expect(own.rows[0].data.number).toBe('HĐ-E2E-1');
      await http
        .post(`/api/v1/employees/${employeeId}/change-requests`)
        .set(EMPLOYEE)
        .set({ 'Idempotency-Key': `e2e-hr-${Date.now()}` })
        .send({ section: 'contracts', action: 'CREATE', proposed: { type: 'INDEFINITE', number: 'X', startDate: today } })
        .expect(403);
      await http.post(`/api/v1/employees/${employeeId}/profile/contracts`).set(EMPLOYEE).send({ data: {} }).expect(403);
      await http.get(`/api/v1/employees/${employeeId}/profile/contracts`).set(MANAGER).expect(404);
    });

    it('lương theo ngày hiệu lực: mức cũ giữ lại, "Lương mục tiêu" là mức đang hiệu lực, mã hóa khi lưu (AC-1.12.3)', async () => {
      await post('salary', { amount: '20000000', effectiveDate: '2025-01-01' }).expect(204);
      await post('salary', { amount: '23000000', effectiveDate: '2026-01-01' }).expect(204);
      await post('salary', { amount: '99000000', effectiveDate: '2099-01-01' }).expect(204);
      const masked = (await http.get(`/api/v1/employees/${employeeId}/profile/salary`).set(EMPLOYEE).expect(200)).body;
      expect(masked.rows).toHaveLength(3);
      expect(masked.current).toEqual({ hasValue: true, value: null });
      const shown = (await http.get(`/api/v1/employees/${employeeId}/profile/salary?reveal=true`).set(EMPLOYEE).expect(200)).body;
      expect(shown.current.value).toBe('23000000');
      expect(shown.currentEffectiveDate).toBe('2026-01-01');
      const { DataSource } = await import('typeorm');
      const raw = await app.get(DataSource).query(`SELECT sensitive_data FROM employee.profile_item WHERE employee_id = $1 AND section = 'salary'`, [employeeId]);
      expect(JSON.stringify(raw)).not.toContain('23000000');
      const hr = (await http.get(`/api/v1/employees/${employeeId}?include=sensitive`).set(HR)).body;
      expect(hr.sensitive.salary).toBe('23000000');
      await http.get(`/api/v1/employees/${employeeId}/profile/salary`).set(MANAGER).expect(404);
    });

    it('thuế TNCN: mã số thuế mã hóa, số người phụ thuộc tự đếm (AC-1.9.11)', async () => {
      await http.patch(`/api/v1/employees/${employeeId}/profile/tax/main`).set(HR).send({ version: 0, data: { taxCode: '0123456789' } }).expect(204);
      const tax = (await http.get(`/api/v1/employees/${employeeId}/profile/tax?reveal=true`).set(EMPLOYEE).expect(200)).body;
      expect(tax.rows[0].sensitive.taxCode.value).toBe('0123456789');
      expect(tax.dependents).toBeGreaterThanOrEqual(1);
    });

    it('BHYT: nhân viên đổi nơi khám qua yêu cầu, không sửa số thẻ; đổi lần hai trong quý 409', async () => {
      await http.patch(`/api/v1/employees/${employeeId}/profile/health-insurance/main`).set(HR).send({ version: 0, data: { cardNumber: 'DN4010123456789' } }).expect(204);
      const send = (proposed: object) =>
        http
          .post(`/api/v1/employees/${employeeId}/change-requests`)
          .set(EMPLOYEE)
          .set({ 'Idempotency-Key': `e2e-bhyt-${Date.now()}-${Math.random()}` })
          .send({ section: 'health-insurance', action: 'UPDATE', proposed });
      await send({ cardNumber: '1' }).expect(403);
      const req = (await send({ hospital: 'Bệnh viện Bạch Mai' }).expect(202)).body;
      await http.post(`/api/v1/change-requests/${req.id}/approve`).set(HR).expect(200);
      const row = (await http.get(`/api/v1/employees/${employeeId}/profile/health-insurance`).set(EMPLOYEE)).body.rows[0];
      expect(row.data).toMatchObject({ cardNumber: 'DN4010123456789', hospital: 'Bệnh viện Bạch Mai' });
      await send({ hospital: 'Bệnh viện E' }).expect(409);
    });
  });

  describe('UC1 thông tin tự tính (FR-1.13)', () => {
    it('các mốc trong công ty: thâm niên, mốc 5 năm, phép cộng thêm; quản lý xem được, người khác 404 (AC-1.13.2)', async () => {
      const hire = (await http.get(`/api/v1/employees/${employeeId}`).set(HR)).body.hireDate;
      const m = (await http.get(`/api/v1/employees/${employeeId}/profile/milestones`).set(MANAGER).expect(200)).body;
      expect(m).toMatchObject({ kind: 'computed', hireDate: hire });
      expect(m.annualLeaveBonus).toBe(Math.floor(m.years / 5));
      expect(m.milestones).toHaveLength(Math.floor(m.years / 5));
      await http.get(`/api/v1/employees/${employeeId}/profile/milestones`).set(ADMIN).expect(404);
    });

    it('quá trình công tác: điều chuyển tự vào dòng thời gian; HR thêm giai đoạn trước hệ thống (AC-1.13.1, AC-2.8.1)', async () => {
      const me = (await http.get(`/api/v1/employees/${employeeId}`).set(HR)).body;
      const positions = (await http.get('/api/v1/positions').set(HR)).body;
      const other = positions.find((p: any) => p.id !== me.positionId && p.code !== 'CEO' && p.active);
      expect((await transfer(employeeId, { positionId: other.id })).status).toBe(201);
      expect((await transfer(employeeId, { positionId: me.positionId })).status).toBe(201);
      await http
        .post(`/api/v1/employees/${employeeId}/profile/career-history`)
        .set(HR)
        .send({ data: { from: '2010-01-01', to: '2015-12-31', department: 'Chi nhánh cũ', position: 'Nhân viên', reason: 'Trước khi có hệ thống' } })
        .expect(204);
      const c = (await http.get(`/api/v1/employees/${employeeId}/profile/career-history`).set(MANAGER).expect(200)).body;
      // Đổi rồi đổi lại trong ngày: giai đoạn rỗng không hiện; giai đoạn hiện tại vẫn là chức danh cũ.
      expect(c.periods[0]).toMatchObject({ source: 'AUTO', to: null, position: positions.find((p: any) => p.id === me.positionId).title });
      expect(c.periods.some((p: any) => p.source === 'HR' && p.department === 'Chi nhánh cũ')).toBe(true);
      const raw = (await http.get(`/api/v1/employees/${employeeId}/profile/career-history?raw=true`).set(HR).expect(200)).body;
      expect(raw.rows.length).toBeGreaterThanOrEqual(1);
      await http.get(`/api/v1/employees/${employeeId}/profile/career-history`).set(ADMIN).expect(404);
    });

    it('ngày nghỉ dài: danh sách đơn ≥ 14 ngày làm việc và khoảng tạm nghỉ (AC-1.13.3)', async () => {
      const l = (await http.get(`/api/v1/employees/${employeeId}/profile/long-leaves`).set(MANAGER).expect(200)).body;
      expect(Array.isArray(l.rows)).toBe(true);
      expect(l.rows.every((r: any) => r.source === 'STATUS' || r.days >= 14)).toBe(true);
    });
  });

  describe('UC2 trưởng, phó, ngừng hoạt động đơn vị, chức danh (FR-2.6, FR-2.9, FR-2.10)', () => {
    const units = async () => (await http.get('/api/v1/departments').set(HR)).body as any[];
    const unitOf = async (code: string) => (await units()).find((d) => d.code === code);
    const detail = async (id: string, who = HR) => (await http.get(`/api/v1/departments/${id}`).set(who)).body;
    const code = () => `T-${Math.floor(Math.random() * 1e6)}`;

    it('trưởng, phó thuộc đơn vị hoặc đơn vị cha, đang làm việc, không quá số phó (AC-2.9.1, AC-2.9.6)', async () => {
      const team = await unitOf('ENG-WEB-BE');
      const web = await unitOf('ENG-WEB');
      const eng = await unitOf('ENG');
      const sal = await unitOf('SAL');
      const before = await detail(team.id);
      const { DataSource } = await import('typeorm');
      const [{ id: leaver }] = await app.get(DataSource).query(`SELECT id FROM employee.employee WHERE status = 'TERMINATED' LIMIT 1`);
      try {
        // Kiêm nhiệm: Giám đốc trung tâm làm "Quyền Trưởng nhóm".
        await http.patch(`/api/v1/departments/${team.id}`).set(HR).send({ headEmployeeId: eng.headEmployeeId, headActing: true }).expect(200);
        const d = await detail(team.id, EMPLOYEE);
        expect(d.head).toMatchObject({ id: eng.headEmployeeId, acting: true });
        // Người nhánh khác, người đã nghỉ: 400.
        await http.patch(`/api/v1/departments/${team.id}`).set(HR).send({ headEmployeeId: sal.headEmployeeId }).expect(400);
        await http.patch(`/api/v1/departments/${team.id}`).set(HR).send({ headEmployeeId: leaver }).expect(400);
        // Nhóm không có phó.
        await http.patch(`/api/v1/departments/${team.id}`).set(HR).send({ deputyEmployeeIds: [web.headEmployeeId] }).expect(400);
      } finally {
        await http.patch(`/api/v1/departments/${team.id}`).set(HR).send({ headEmployeeId: before.headEmployeeId, headActing: false }).expect(200);
      }
      // Phòng: tối đa 3 phó; phó không trùng trưởng.
      const webDetail = await detail(web.id);
      expect(webDetail.deputies.length).toBeGreaterThanOrEqual(1); // seed có Phó phòng
      const members = (await http.get(`/api/v1/departments/${web.id}/members?size=10`).set(HR)).body.items.map((m: any) => m.id);
      const others = members.filter((id: string) => id !== web.headEmployeeId);
      await http.patch(`/api/v1/departments/${web.id}`).set(HR).send({ deputyEmployeeIds: others.slice(0, 4) }).expect(400);
      await http.patch(`/api/v1/departments/${web.id}`).set(HR).send({ deputyEmployeeIds: [web.headEmployeeId] }).expect(400);
      const ids = webDetail.deputies.map((x: any) => x.id);
      // Danh sách chọn trưởng, phó: gồm người của đơn vị cha (HR).
      const pick = (await http.get(`/api/v1/employees?dept=${team.id}&includeAncestors=true&size=100`).set(HR).expect(200)).body;
      expect(pick.total).toBeGreaterThan((await http.get(`/api/v1/departments/${team.id}/members?size=1`).set(HR)).body.total);
      // Đổi phó có audit (AC-2.9.5).
      const extra = others.find((id: string) => !ids.includes(id));
      await http.patch(`/api/v1/departments/${web.id}`).set(HR).send({ deputyEmployeeIds: [...ids, extra] }).expect(200);
      expect((await detail(web.id)).deputies.map((x: any) => x.id)).toContain(extra);
      await http.patch(`/api/v1/departments/${web.id}`).set(HR).send({ deputyEmployeeIds: ids }).expect(200);
      const logs = (await http.get(`/api/v1/audit-logs?entity=department&entityId=${web.id}`).set(HR)).body.items;
      expect(logs.some((l: any) => l.changedFields?.deputies?.added?.includes(extra))).toBe(true);
    });

    it('ngừng hoạt động: còn người hoặc đơn vị con thì 409; đã trống thì ẩn khỏi cây, gỡ trưởng kiêm nhiệm (AC-2.10.1, AC-2.10.2)', async () => {
      const web = await unitOf('ENG-WEB');
      const res = await http.patch(`/api/v1/departments/${web.id}`).set(HR).send({ status: 'INACTIVE' }).expect(409);
      expect(res.body.details).toMatchObject({ activeChildren: 3 });
      expect(res.body.details.members).toBeGreaterThan(0);
      await http.patch(`/api/v1/departments/${(await unitOf('HQ')).id}`).set(HR).send({ status: 'INACTIVE' }).expect(400);

      const leg = await unitOf('LEG');
      const unit = (
        await http
          .post('/api/v1/departments')
          .set(HR)
          .send({ code: code(), name: 'Nhóm sắp giải thể', office: 'Hà Nội', unitType: 'TEAM', parentId: leg.id, headEmployeeId: leg.headEmployeeId })
          .expect(201)
      ).body;
      await http.patch(`/api/v1/departments/${unit.id}`).set(EMPLOYEE).send({ status: 'INACTIVE' }).expect(403);
      await http.patch(`/api/v1/departments/${unit.id}`).set(HR).send({ status: 'INACTIVE' }).expect(200);
      const tree = JSON.stringify((await http.get('/api/v1/departments/tree').set(HR)).body);
      expect(tree).not.toContain(unit.id);
      await http.get(`/api/v1/departments/${unit.id}`).set(EMPLOYEE).expect(404);
      expect((await units()).map((d) => d.id)).toContain(unit.id); // HR vẫn thấy để kích hoạt lại
      expect((await http.get('/api/v1/departments').set(EMPLOYEE)).body.map((d: any) => d.id)).not.toContain(unit.id);
      const inactive = await detail(unit.id);
      expect(inactive).toMatchObject({ status: 'INACTIVE', headEmployeeId: null });
      await http.patch(`/api/v1/departments/${unit.id}`).set(HR).send({ name: 'Sửa khi đã ngừng' }).expect(400);
      await http.patch(`/api/v1/departments/${unit.id}`).set(HR).send({ status: 'ACTIVE' }).expect(200);
      await http.patch(`/api/v1/departments/${unit.id}`).set(HR).send({ status: 'INACTIVE' }).expect(200);
    });

    it('chức danh: HR tạo, ngừng dùng; CEO là chức danh hệ thống (AC-2.6.1, AC-2.6.2, AC-2.6.3)', async () => {
      const list = (await http.get('/api/v1/positions').set(EMPLOYEE).expect(200)).body;
      const ceo = list.find((p: any) => p.code === 'CEO');
      expect(ceo).toMatchObject({ system: true, active: true, holderCount: 1 });
      const dto = { code: `P${Math.floor(Math.random() * 1e6)}`, title: 'Chức danh test', level: 2 };
      await http.post('/api/v1/positions').set(ADMIN).send(dto).expect(403);
      await http.post('/api/v1/positions').set(HR).send({ ...dto, level: 11 }).expect(400);
      const created = (await http.post('/api/v1/positions').set(HR).send(dto).expect(201)).body;
      await http.post('/api/v1/positions').set(HR).send(dto).expect(409);
      await http.patch(`/api/v1/positions/${created.id}`).set(HR).send({ active: false }).expect(200);
      const active = (await http.get('/api/v1/positions?active=true').set(HR)).body.map((p: any) => p.id);
      expect(active).not.toContain(created.id);
      const dept = await unitOf('LEG');
      await http
        .post('/api/v1/employees')
        .set(HR)
        .send({ employeeCode: 'E99777', fullName: 'Chức Danh Cũ', workEmail: 'old-title@hr.local', departmentId: dept.id, positionId: created.id, managerId: dept.headEmployeeId, hireDate: '2026-11-01' })
        .expect(400);
      // CEO: chỉ đổi được tên.
      await http.patch(`/api/v1/positions/${ceo.id}`).set(HR).send({ level: 9 }).expect(400);
      await http.patch(`/api/v1/positions/${ceo.id}`).set(HR).send({ active: false }).expect(400);
      await http.patch(`/api/v1/positions/${ceo.id}`).set(HR).send({ title: 'Tổng Giám đốc điều hành' }).expect(200);
      await http.patch(`/api/v1/positions/${ceo.id}`).set(HR).send({ title: ceo.title }).expect(200);
    });

    it('nghỉ việc gỡ vai trò trưởng, phó trong cùng giao dịch, có audit (AC-2.9.8)', async () => {
      const leg = await unitOf('LEG');
      const pos = (await http.get('/api/v1/positions?active=true').set(HR)).body.find((p: any) => p.code === 'DHEAD');
      const n = Math.floor(Math.random() * 9000) + 1000;
      const created = (
        await http
          .post('/api/v1/employees')
          .set(HR)
          .send({ employeeCode: `E8${n}`, fullName: 'Phó Sắp Nghỉ', workEmail: `deputy-${n}@hr.local`, departmentId: leg.id, positionId: pos.id, managerId: leg.headEmployeeId, hireDate: '2026-11-01' })
          .expect(201)
      ).body;
      const unit = (
        await http
          .post('/api/v1/departments')
          .set(HR)
          .send({ code: code(), name: 'Nhóm có trưởng sắp nghỉ', office: 'Hà Nội', unitType: 'TEAM', parentId: leg.id, headEmployeeId: created.id })
          .expect(201)
      ).body;
      const before = (await detail(leg.id)).deputies.map((x: any) => x.id);
      await http.patch(`/api/v1/departments/${leg.id}`).set(HR).send({ deputyEmployeeIds: [...before, created.id] }).expect(200);
      const profile = (await http.get(`/api/v1/employees/${created.id}`).set(HR)).body;
      await http.patch(`/api/v1/employees/${created.id}`).set(HR).send({ status: 'TERMINATED', version: profile.version }).expect(200);
      expect((await detail(leg.id)).deputies.map((x: any) => x.id)).not.toContain(created.id);
      expect((await detail(unit.id)).head).toBeNull();
      const logs = (await http.get(`/api/v1/audit-logs?entity=department&entityId=${unit.id}`).set(HR)).body.items;
      expect(logs.some((l: any) => l.changedFields?.reason === 'EMPLOYEE_TERMINATED')).toBe(true);
    });
  });

  describe('UC2 điều chuyển và quá trình công tác (FR-2.7, FR-2.8; UC1 AC-1.7.3)', () => {
    let today: string;
    let plus: (n: number) => string;
    let leg: any;
    let mkt: any;
    let staffPos: any;
    let seq = 0;
    const base = Math.floor(Math.random() * 9000);
    const mk = async (name: string, departmentId: string, managerId: string) => {
      const n = String((base + ++seq) % 10000).padStart(4, '0');
      return (
        await http
          .post('/api/v1/employees')
          .set(HR)
          .send({ employeeCode: `E7${n}`, fullName: name, workEmail: `tr-${n}-${Date.now() % 1000}@hr.local`, departmentId, positionId: staffPos.id, managerId, hireDate: '2026-10-01' })
          .expect(201)
      ).body;
    };
    const body = (e: any, change: object) => ({ effectiveDate: today, departmentId: e.departmentId, positionId: e.positionId, managerId: e.managerId, reason: 'TRANSFER', ...change });
    const post = (id: string, b: object) => http.post(`/api/v1/employees/${id}/transfers`).set(HR).send(b);
    const job = async (day: string) => {
      const { TransferService } = await import('../src/modules/employee/transfer.service');
      return app.get(TransferService).applyDue(day);
    };

    beforeAll(async () => {
      const { vnToday, addDays } = await import('../src/modules/employee/transfer-rules');
      today = vnToday();
      plus = (n) => addDays(today, n);
      const units = (await http.get('/api/v1/departments').set(HR)).body;
      leg = units.find((d: any) => d.code === 'LEG');
      mkt = units.find((d: any) => d.code === 'MKT');
      staffPos = (await http.get('/api/v1/positions?active=true').set(HR)).body.find((p: any) => p.code === 'STAFF');
    });

    it('tạo nhân viên có dòng "Tuyển mới"; sửa phòng ban qua PATCH bị chặn (AC-2.8.3, AC-2.7.7)', async () => {
      const a = await mk('Tuyển Mới Thử', leg.id, leg.headEmployeeId);
      const c = (await http.get(`/api/v1/employees/${a.id}/profile/career-history`).set(HR).expect(200)).body;
      expect(c.periods[0]).toMatchObject({ from: '2026-10-01', to: null, reason: 'Tuyển mới', department: leg.name, source: 'AUTO' });
      const res = await http.patch(`/api/v1/employees/${a.id}`).set(HR).send({ departmentId: mkt.id, version: a.version }).expect(400);
      expect(res.body.fields).toHaveProperty('departmentId');
      await http.post(`/api/v1/employees/${a.id}/transfers`).set(MANAGER).send(body(a, { departmentId: mkt.id })).expect(403);
    });

    it('hiệu lực hôm nay đổi ngay; quá 30 ngày hoặc trước ngày vào làm thì 400 (AC-2.7.1, AC-2.7.4)', async () => {
      const a = await mk('Điều Chuyển Ngay', leg.id, leg.headEmployeeId);
      await post(a.id, body(a, { departmentId: mkt.id, effectiveDate: plus(-31) })).expect(400);
      await post(a.id, body(a, { departmentId: mkt.id, effectiveDate: '2026-09-01' })).expect(400);
      const t = (await post(a.id, body(a, { departmentId: mkt.id, managerId: mkt.headEmployeeId })).expect(201)).body;
      expect(t).toMatchObject({ status: 'ACTIVE', departmentName: mkt.name });
      expect((await http.get(`/api/v1/employees/${a.id}`).set(HR)).body).toMatchObject({ departmentId: mkt.id, managerId: mkt.headEmployeeId });
      const c = (await http.get(`/api/v1/employees/${a.id}/profile/career-history`).set(HR)).body.periods;
      expect(c[0]).toMatchObject({ from: today, to: null, reason: 'Điều chuyển', department: mkt.name });
      expect(c[1]).toMatchObject({ reason: 'Tuyển mới', to: plus(-1) });
      const logs = (await http.get(`/api/v1/audit-logs?entity=employee&entityId=${a.id}`).set(HR)).body.items;
      expect(logs.some((l: any) => l.action === 'TRANSFER')).toBe(true);
    });

    it('hiệu lực tương lai: "Sắp hiệu lực", hủy được, một người chỉ một điều chuyển chờ; job áp dụng khi tới ngày (AC-2.7.2)', async () => {
      const a = await mk('Chuyển Sau', leg.id, leg.headEmployeeId);
      const t = (await post(a.id, body(a, { departmentId: mkt.id, managerId: mkt.headEmployeeId, effectiveDate: plus(10) })).expect(201)).body;
      expect(t.status).toBe('SCHEDULED');
      expect((await http.get(`/api/v1/employees/${a.id}`).set(HR)).body.departmentId).toBe(leg.id);
      const c = (await http.get(`/api/v1/employees/${a.id}/profile/career-history`).set(HR)).body.periods;
      expect(c[0]).toMatchObject({ upcoming: true, from: plus(10) });
      await post(a.id, body(a, { departmentId: mkt.id, effectiveDate: plus(12) })).expect(409);
      await http.delete(`/api/v1/employees/${a.id}/transfers/${t.id}`).set(HR).expect(204);
      await http.delete(`/api/v1/employees/${a.id}/transfers/${t.id}`).set(HR).expect(409);

      const t2 = (await post(a.id, body(a, { departmentId: mkt.id, managerId: mkt.headEmployeeId, effectiveDate: plus(5) })).expect(201)).body;
      expect((await job(plus(4))).applied).toBe(0);
      const r = await job(plus(5));
      expect(r.applied).toBeGreaterThanOrEqual(1);
      expect((await http.get(`/api/v1/employees/${a.id}`).set(HR)).body.departmentId).toBe(mkt.id);
      const list = (await http.get(`/api/v1/employees/${a.id}/transfers`).set(HR).expect(200)).body;
      expect(list.find((x: any) => x.id === t2.id).status).toBe('ACTIVE');
      expect(list.find((x: any) => x.id === t.id).status).toBe('CANCELLED');
    });

    it('job kiểm lại quy tắc: đơn vị đích đã ngừng hoạt động thì FAILED (AC-2.7.8)', async () => {
      const team = (
        await http.post('/api/v1/departments').set(HR).send({ code: `T-${Math.floor(Math.random() * 1e6)}`, name: 'Nhóm sắp đóng', office: 'Hà Nội', unitType: 'TEAM', parentId: leg.id }).expect(201)
      ).body;
      const a = await mk('Chuyển Lỗi', leg.id, leg.headEmployeeId);
      const t = (await post(a.id, body(a, { departmentId: team.id, effectiveDate: plus(3) })).expect(201)).body;
      await http.patch(`/api/v1/departments/${team.id}`).set(HR).send({ status: 'INACTIVE' }).expect(200);
      expect((await job(plus(3))).failed).toBeGreaterThanOrEqual(1);
      const list = (await http.get(`/api/v1/employees/${a.id}/transfers`).set(HR)).body;
      expect(list.find((x: any) => x.id === t.id)).toMatchObject({ status: 'FAILED' });
      expect(list.find((x: any) => x.id === t.id).failureReason).toMatch(/ngừng hoạt động/);
      expect((await http.get(`/api/v1/employees/${a.id}`).set(HR)).body.departmentId).toBe(leg.id);
    });

    it('cấp dưới: phải chọn cho từng người; đổi quản lý cùng ngày hiệu lực (AC-2.7.6); trưởng đơn vị cũ phải chọn người thay (AC-2.7.5)', async () => {
      const a = await mk('Quản Lý Đi', leg.id, leg.headEmployeeId);
      const b = await mk('Cấp Dưới Ở Lại', leg.id, a.id);
      const team = (
        await http
          .post('/api/v1/departments')
          .set(HR)
          .send({ code: `T-${Math.floor(Math.random() * 1e6)}`, name: 'Nhóm của A', office: 'Hà Nội', unitType: 'TEAM', parentId: leg.id, headEmployeeId: a.id })
          .expect(201)
      ).body;
      const base = body(a, { departmentId: mkt.id, managerId: mkt.headEmployeeId });
      const r1 = await post(a.id, base).expect(400);
      expect(r1.body.fields).toHaveProperty('reports');
      expect(r1.body.fields).toHaveProperty('newHeads');
      const ok = { ...base, reports: [{ employeeId: b.id, managerId: leg.headEmployeeId }], newHeads: [{ departmentId: team.id, employeeId: null }] };
      const t = (await post(a.id, ok).expect(201)).body;
      expect(t.reports).toEqual([expect.objectContaining({ employeeId: b.id, managerId: leg.headEmployeeId, status: 'ACTIVE' })]);
      expect((await http.get(`/api/v1/employees/${b.id}`).set(HR)).body.managerId).toBe(leg.headEmployeeId);
      expect((await http.get(`/api/v1/departments/${team.id}`).set(HR)).body.headEmployeeId).toBeNull();
      const c = (await http.get(`/api/v1/employees/${b.id}/profile/career-history`).set(HR)).body.periods;
      expect(c[0]).toMatchObject({ reason: 'Đổi quản lý', from: today });
    });

    it('nghỉ việc: là quản lý mới trong điều chuyển chờ thì 400; hộp xác nhận nêu trước; hủy điều chuyển chờ của người nghỉ (UC1 AC-1.7.3)', async () => {
      const c = await mk('Quản Lý Tương Lai', leg.id, leg.headEmployeeId);
      const d = await mk('Người Được Chuyển', leg.id, leg.headEmployeeId);
      const t = (await post(d.id, body(d, { managerId: c.id, reason: 'MANAGER_CHANGE', effectiveDate: plus(7) })).expect(201)).body;
      const impact = (await http.get(`/api/v1/employees/${c.id}/termination-impact`).set(HR).expect(200)).body;
      expect(impact).toMatchObject({ activeReports: 0, scheduledTransfers: 0 });
      expect(impact.pendingAsNewManager).toEqual([expect.objectContaining({ transferId: t.id, employeeName: d.fullName })]);
      await http.get(`/api/v1/employees/${c.id}/termination-impact`).set(MANAGER).expect(403);
      const cv = (await http.get(`/api/v1/employees/${c.id}`).set(HR)).body.version;
      const res = await http.patch(`/api/v1/employees/${c.id}`).set(HR).send({ status: 'TERMINATED', version: cv }).expect(400);
      expect(res.body.message).toMatch(/điều chuyển chưa hiệu lực/);
      // D nghỉ việc: điều chuyển chờ của D bị hủy.
      const dv = (await http.get(`/api/v1/employees/${d.id}`).set(HR)).body.version;
      expect((await http.get(`/api/v1/employees/${d.id}/termination-impact`).set(HR)).body.scheduledTransfers).toBe(1);
      await http.patch(`/api/v1/employees/${d.id}`).set(HR).send({ status: 'TERMINATED', version: dv }).expect(200);
      const list = (await http.get(`/api/v1/employees/${d.id}/transfers`).set(HR)).body;
      expect(list.find((x: any) => x.id === t.id).status).toBe('CANCELLED');
      await http.patch(`/api/v1/employees/${c.id}`).set(HR).send({ status: 'TERMINATED', version: cv }).expect(200);
    });

    it('ngày hiệu lực xa nhất là cùng ngày năm sau: đúng mốc được, sau mốc 400 (E18)', async () => {
      const { transferHorizon, addDays } = await import('../src/modules/employee/transfer-rules');
      const edge = transferHorizon(today);
      const a = await mk('Chuyển Xa Mốc', leg.id, leg.headEmployeeId);
      const res = await post(a.id, body(a, { departmentId: mkt.id, managerId: mkt.headEmployeeId, effectiveDate: addDays(edge, 1) })).expect(400);
      expect(res.body.fields).toHaveProperty('effectiveDate');
      const t = (await post(a.id, body(a, { departmentId: mkt.id, managerId: mkt.headEmployeeId, effectiveDate: edge })).expect(201)).body;
      expect(t).toMatchObject({ status: 'SCHEDULED', effectiveDate: edge });
    });

    it('gán trưởng cho người sắp điều chuyển sang nhánh khác: 409 (E22)', async () => {
      const a = await mk('Sắp Sang Marketing', leg.id, leg.headEmployeeId);
      const t = (await post(a.id, body(a, { departmentId: mkt.id, managerId: mkt.headEmployeeId, effectiveDate: plus(5) })).expect(201)).body;
      const res = await http.patch(`/api/v1/departments/${leg.id}`).set(HR).send({ headEmployeeId: a.id }).expect(409);
      expect(res.body.message).toMatch(/sắp điều chuyển/);
      expect((await http.get(`/api/v1/departments/${leg.id}`).set(HR)).body.head.id).toBe(leg.headEmployeeId);
      // Hủy điều chuyển thì gán được; trả lại trưởng cũ.
      await http.delete(`/api/v1/employees/${a.id}/transfers/${t.id}`).set(HR).expect((r) => expect(r.status).toBeLessThan(300));
      try {
        await http.patch(`/api/v1/departments/${leg.id}`).set(HR).send({ headEmployeeId: a.id }).expect(200);
      } finally {
        await http.patch(`/api/v1/departments/${leg.id}`).set(HR).send({ headEmployeeId: leg.headEmployeeId }).expect(200);
      }
    });

    it('nghỉ việc hủy yêu cầu sửa hồ sơ đang chờ, lý do TERMINATED; HR duyệt yêu cầu cũ 409 (UC1 E29)', async () => {
      const a = await mk('Nghỉ Còn Yêu Cầu', leg.id, leg.headEmployeeId);
      const req = (
        await http
          .post(`/api/v1/employees/${a.id}/change-requests`)
          .set(as(a.workEmail))
          .set('Idempotency-Key', `e29-${Date.now()}`)
          .send({ section: 'personal', action: 'UPDATE', proposed: { phone: '0912 777 888' } })
          .expect(202)
      ).body;
      const v = (await http.get(`/api/v1/employees/${a.id}`).set(HR)).body.version;
      await http.patch(`/api/v1/employees/${a.id}`).set(HR).send({ status: 'TERMINATED', version: v }).expect(200);
      await http.post(`/api/v1/change-requests/${req.id}/approve`).set(HR).expect(409);
      const { DataSource } = await import('typeorm');
      const ds = app.get(DataSource);
      const [row] = await ds.query(`SELECT status, cancel_reason FROM employee.profile_change_request WHERE id = $1`, [req.id]);
      expect(row).toEqual({ status: 'CANCELLED', cancel_reason: 'TERMINATED' });
      const logs = (await http.get(`/api/v1/audit-logs?entity=employee&entityId=${a.id}&action=PROFILE_CHANGE_CANCEL`).set(HR)).body.items;
      expect(logs[0]).toMatchObject({ actorId: null, changedFields: { requestId: req.id, reason: 'TERMINATED' } });
    });
  });

  describe('UC3, UC4 nghỉ phép', () => {
    let ds: import('typeorm').DataSource;
    let holidays: Set<string>;
    let today: string;
    const key = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const plus = (d: string, n: number) => {
      const t = new Date(`${d}T00:00:00Z`);
      t.setUTCDate(t.getUTCDate() + n);
      return t.toISOString().slice(0, 10);
    };
    const isWork = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()) && !holidays.has(d);
    /** Ngày làm việc thứ k sau hôm nay (k > 0) hoặc trước hôm nay (k < 0). */
    const wd = (k: number) => {
      let d = today;
      for (let i = 0; i < Math.abs(k); ) {
        d = plus(d, Math.sign(k));
        if (isWork(d)) i++;
      }
      return d;
    };
    const balance = async (code = 'ANNUAL', year?: number) =>
      (await http.get(`/api/v1/leave-balances/me${year ? `?year=${year}` : ''}`).set(EMPLOYEE)).body.find((b: any) => b.leaveType === code);
    /** Số dư phép năm của năm chứa ngày `d`. */
    const bal = (d: string) => balance('ANNUAL', Number(d.slice(0, 4)));
    const create = (body: object, who = EMPLOYEE, k = key()) => http.post('/api/v1/leave-requests').set(who).set('Idempotency-Key', k).send(body);
    const annual = (startDate: string, endDate = startDate, extra: object = {}) => create({ leaveType: 'ANNUAL', startDate, endDate, ...extra });
    const post = (id: string, path: string, who: Record<string, string>, body: object) => http.post(`/api/v1/leave-requests/${id}/${path}`).set(who).send(body);
    const get = async (id: string, who = HR) => (await http.get(`/api/v1/leave-requests/${id}`).set(who).expect(200)).body;
    /** Dọn đơn đang giữ chỗ: đơn chờ thì quản lý từ chối, đơn đã duyệt thì đề nghị hủy rồi HR xác nhận. */
    const release = async (id: string) => {
      const r = await get(id);
      if (r.status === 'SUBMITTED') await post(id, 'reject', MANAGER, { version: r.version, comment: 'Dọn test' }).expect(200);
      if (r.status === 'PENDING_HR') await post(id, 'hr-reject', HR, { version: r.version, comment: 'Dọn test' }).expect(200);
    };
    const clean = async () => {
      await ds.query(`DELETE FROM leave.leave_request_history WHERE request_id IN (SELECT id FROM leave.leave_request WHERE employee_id = $1)`, [employeeId]);
      await ds.query(`DELETE FROM leave.outbox WHERE aggregate_id IN (SELECT id FROM leave.leave_request WHERE employee_id = $1)`, [employeeId]);
      await ds.query('DELETE FROM leave.leave_request WHERE employee_id = $1', [employeeId]);
      await ds.query('UPDATE leave.leave_balance SET used = 0, pending = 0, carried_in = 0 WHERE employee_id = $1', [employeeId]);
      await ds.query(`DELETE FROM leave.leave_balance WHERE employee_id = $1 AND year > $2`, [employeeId, Number(today.slice(0, 4))]);
    };

    beforeAll(async () => {
      const { DataSource } = await import('typeorm');
      const { vnToday } = await import('../src/modules/employee/transfer-rules');
      ds = app.get(DataSource);
      today = vnToday();
      const y = Number(today.slice(0, 4));
      const rows = await ds.query(`SELECT to_char(holiday_date, 'YYYY-MM-DD') AS d FROM leave.holiday WHERE extract(year FROM holiday_date) BETWEEN $1 AND $2`, [y - 1, y + 1]);
      holidays = new Set(rows.map((r: any) => r.d));
      await clean();
    });

    afterAll(clean);

    it('số việc chờ cho chuông, trang chủ và tab trang Việc cần duyệt khớp danh sách (AC-0.2.2, AC-0.6.1)', async () => {
      const counts = async (who: Record<string, string>) => (await http.get('/api/v1/me/todo-counts').set(who).expect(200)).body;
      const total = async (path: string, who: Record<string, string>) => (await http.get(path).set(who).expect(200)).body.total;

      // Nhân viên thường không có tab nào; quản lý chỉ có tab "Đơn nghỉ" (AC-0.6.1).
      expect(await counts(EMPLOYEE)).toMatchObject({ leave: null, leaveComplete: null, profile: null });
      const m0 = await counts(MANAGER);
      expect(m0).toMatchObject({ leaveComplete: null, profile: null });
      expect(m0.leave).toBe(await total('/api/v1/leave-requests/pending-approval?size=100', MANAGER));

      // Đơn mới của cấp dưới làm số của quản lý tăng 1; chuông cộng cùng số (AC-0.2.2).
      const created = (await annual(wd(5))).body;
      const m1 = await counts(MANAGER);
      expect(m1.leave).toBe(m0.leave + 1);
      expect(m1.total).toBe(m0.total + 1);

      // HR: số mỗi tab bằng tổng của danh sách tab đó.
      const hr = await counts(HR);
      expect(hr.leaveComplete).toBe(await total('/api/v1/leave-requests?status=APPROVED&size=1', HR));
      expect(hr.profile).toBe(await total('/api/v1/change-requests?status=PENDING&size=1', HR));
      expect(hr.total).toBe(hr.leave + hr.leaveComplete + hr.profile + hr.myRejectedChanges);

      await release(created.id);
      expect((await counts(MANAGER)).leave).toBe(m0.leave);
    });

    it('tạo → quản lý duyệt → HR hoàn tất sau ngày kết thúc; số dư, lịch sử, audit, outbox đúng (AC-3.2.1, AC-4.2.x, AC-4.5.1)', async () => {
      const before = await balance();
      const k = key();
      const body = { leaveType: 'ANNUAL', startDate: wd(-3), endDate: wd(-2), reason: 'Việc gia đình' };
      const created = await create(body, EMPLOYEE, k).expect(201);
      expect(created.body).toMatchObject({ status: 'SUBMITTED', days: 2, approverId: null, requiresHrApproval: false });
      expect(created.body.allocations).toEqual([{ year: Number(body.startDate.slice(0, 4)), days: 2 }]);
      expect((await balance()).pending).toBe(before.pending + 2);

      // Idempotency-Key: gửi lại cùng nội dung trả đơn cũ; khác nội dung thì 409 (AC-3.5.x).
      expect((await create(body, EMPLOYEE, k).expect(201)).body.id).toBe(created.body.id);
      await create({ ...body, endDate: wd(-1) }, EMPLOYEE, k).expect(409);

      const id = created.body.id;
      const v = created.body.version;
      await post(id, 'approve', EMPLOYEE, { version: v }).expect(403);
      await post(id, 'approve', HR, { version: v }).expect(403);
      await post(id, 'approve', MANAGER, { version: v + 5 }).expect(409);
      const queue = await http.get('/api/v1/leave-requests/pending-approval').set(MANAGER).expect(200);
      expect(queue.body.items.find((r: any) => r.id === id)).toMatchObject({ kind: 'DECISION', viaDelegation: false });

      const approved = (await post(id, 'approve', MANAGER, { version: v }).expect(200)).body;
      expect(approved).toMatchObject({ status: 'APPROVED', approverId: managerId });
      // BR-11: duyệt lặp không đổi gì; quyết định ngược lại bị chặn; nhân viên không tự hủy đơn đã duyệt (AC-3.6.2).
      expect((await post(id, 'approve', MANAGER, { version: v }).expect(200)).body.version).toBe(approved.version);
      await post(id, 'reject', MANAGER, { version: approved.version, comment: 'x' }).expect(409);
      await post(id, 'cancel', EMPLOYEE, { version: approved.version }).expect(409);

      expect((await http.get('/api/v1/leave-requests').set(HR).expect(200)).body.items.map((r: any) => r.id)).toContain(id);
      expect((await get(id)).canComplete).toBe(true);
      const done = (await post(id, 'complete', HR, { version: approved.version }).expect(200)).body;
      expect(done.status).toBe('COMPLETED');
      expect(done.history.map((h: any) => h.action)).toEqual(['SUBMIT', 'APPROVE', 'COMPLETE']);
      const after = await balance();
      expect(after.pending).toBe(before.pending);
      expect(after.used).toBe(before.used + 2);

      const logs = await http.get(`/api/v1/audit-logs?entity=leave_request&entityId=${id}`).set(HR).expect(200);
      expect(logs.body.items.map((l: any) => l.action).sort()).toEqual(['LEAVE_APPROVE', 'LEAVE_COMPLETE', 'LEAVE_SUBMIT']);
      // BR-15: payload outbox chỉ có id để định tuyến, không loại phép, ngày, lý do.
      const events = await ds.query('SELECT event_type, payload FROM leave.outbox WHERE aggregate_id = $1 ORDER BY id', [id]);
      expect(events.map((e: any) => e.event_type)).toEqual(['LeaveRequested', 'LeaveApproved', 'LeaveCompleted']);
      expect(Object.keys(events[0].payload).sort()).toEqual(['employeeId', 'hrInvolved', 'occurredAt', 'onBehalf', 'requestId']);
    });

    it('từ chối bắt buộc lý do, trả số ngày (AC-4.2.2, BR-09); lý do không vào audit (BR-14)', async () => {
      const before = await bal(wd(30));
      const r = (await annual(wd(30)).expect(201)).body;
      await post(r.id, 'reject', MANAGER, { version: r.version }).expect(400);
      const rejected = (await post(r.id, 'reject', MANAGER, { version: r.version, comment: 'Trùng lịch dự án' }).expect(200)).body;
      expect(rejected.history[1]).toMatchObject({ action: 'REJECT', toStatus: 'REJECTED', comment: 'Trùng lịch dự án' });
      expect(await bal(wd(30))).toMatchObject({ pending: before.pending, used: before.used });
      const logs = (await http.get(`/api/v1/audit-logs?entity=leave_request&entityId=${r.id}`).set(HR)).body.items;
      expect(JSON.stringify(logs)).not.toContain('Trùng lịch dự án');
    });

    it('trùng lịch, nửa ngày, tự hủy trước ngày bắt đầu (BR-02, BR-04, BR-07)', async () => {
      const d = wd(31);
      const before = await bal(d);
      const am = (await annual(d, d, { halfDay: 'AM' }).expect(201)).body;
      expect(am.days).toBe(0.5);
      const pm = (await annual(d, d, { halfDay: 'PM' }).expect(201)).body;
      await annual(wd(30), d).expect(409);
      expect((await bal(d)).pending).toBe(before.pending + 1);
      await post(am.id, 'cancel', MANAGER, { version: am.version }).expect(403);
      for (const r of [am, pm]) expect((await post(r.id, 'cancel', EMPLOYEE, { version: r.version }).expect(200)).body.status).toBe('CANCELLED');
      expect((await bal(d)).pending).toBe(before.pending);
    });

    it('từ ngày bắt đầu không tự hủy được (AC-3.6.5); hoàn tất trước khi qua ngày kết thúc → 409 (AC-4.5.3)', async () => {
      const past = (await annual(wd(-6)).expect(201)).body;
      await post(past.id, 'cancel', EMPLOYEE, { version: past.version }).expect(409);
      await release(past.id);
      const future = (await annual(wd(32)).expect(201)).body;
      const ok = (await post(future.id, 'approve', MANAGER, { version: future.version }).expect(200)).body;
      await post(future.id, 'complete', HR, { version: ok.version }).expect(409);
      for (const who of [EMPLOYEE, MANAGER, ADMIN]) await post(future.id, 'complete', who, { version: ok.version }).expect(403);
      await post(future.id, 'cancel-request', EMPLOYEE, { version: ok.version, reason: 'Dọn test' }).expect(200);
      await post(future.id, 'cancel-request/approve', HR, { version: ok.version + 1 }).expect(200);
    });

    it('ngày lễ không trừ phép: 29/4–4/5/2026 tính 2 ngày; chỉ ngày nghỉ bù hoặc cuối tuần → 400 (BR-03)', async () => {
      const r = (await annual('2026-04-29', '2026-05-04').expect(201)).body;
      expect(r.days).toBe(2);
      await release(r.id);
      await annual('2026-04-27').expect(400);
      await annual('2026-11-14', '2026-11-15').expect(400);
    });

    it('không đủ số dư, dữ liệu sai, thiếu Idempotency-Key → 400; người ngoài không xem được đơn (AC-4.7.2)', async () => {
      await annual(wd(33), wd(60)).expect(400);
      await annual(wd(33), wd(32)).expect(400);
      await annual(wd(33), wd(34), { halfDay: 'AM' }).expect(400);
      await create({ leaveType: 'KHONG_CO', startDate: wd(33), endDate: wd(33) }).expect(400);
      await http.post('/api/v1/leave-requests').set(EMPLOYEE).send({ leaveType: 'ANNUAL', startDate: wd(33), endDate: wd(33) }).expect(400);
      const r = (await annual(wd(33)).expect(201)).body;
      await http.get(`/api/v1/leave-requests/${r.id}`).set(ADMIN).expect(403);
      await http.get(`/api/v1/leave-requests/${r.id}`).set(MANAGER).expect(200);
      await post(r.id, 'cancel', EMPLOYEE, { version: r.version }).expect(200);
    });

    it('hết ngày phép: báo hết số ngày nghỉ kể cả khi trùng đơn đang chờ; còn ngày thì vẫn báo trùng lịch (AC-3.2.2, AC-3.3.1)', async () => {
      const day = wd(33);
      const year = Number(day.slice(0, 4));
      const r = (await annual(day).expect(201)).body;
      const b = await bal(day);
      // Còn ngày phép: trùng lịch vẫn là 409 và không giữ chỗ thêm.
      expect((await annual(day).expect(409)).body.message).toContain('Trùng lịch với đơn');
      expect(await bal(day)).toEqual(b);

      const setUsed = (used: number) =>
        ds.query(
          `UPDATE leave.leave_balance SET used = $3 WHERE employee_id = $1 AND year = $2
              AND leave_type_id = (SELECT id FROM leave.leave_type WHERE code = 'ANNUAL')`,
          [employeeId, year, used],
        );
      try {
        await setUsed(b.used + b.available);
        for (const d of [day, wd(34)]) {
          if (Number(d.slice(0, 4)) !== year) continue;
          const { message } = (await annual(d).expect(400)).body;
          expect(message).toContain('Đã hết số ngày nghỉ');
          expect(message).toContain(`năm ${year}: cần 1 ngày, còn 0 ngày`);
        }
      } finally {
        await setUsed(b.used);
      }
      await post(r.id, 'cancel', EMPLOYEE, { version: r.version }).expect(200);
    });

    it('đề nghị hủy đơn đã duyệt: gửi, bác có lý do, gửi lại, xác nhận (AC-3.6.6, AC-3.6.7, AC-4.5.4, AC-4.5.5)', async () => {
      const before = await bal(wd(34));
      const r = (await annual(wd(34)).expect(201)).body;
      let cur = (await post(r.id, 'approve', MANAGER, { version: r.version }).expect(200)).body;
      expect((await get(r.id, EMPLOYEE)).canRequestCancel).toBe(true);
      await post(r.id, 'cancel-request', MANAGER, { version: cur.version, reason: 'x' }).expect(403);
      cur = (await post(r.id, 'cancel-request', EMPLOYEE, { version: cur.version, reason: 'Đổi kế hoạch' }).expect(200)).body;
      expect(cur).toMatchObject({ status: 'APPROVED', cancelRequest: expect.any(Object) });
      await post(r.id, 'cancel-request', EMPLOYEE, { version: cur.version, reason: 'Lần hai' }).expect(409);
      const queue = (await http.get('/api/v1/leave-requests/pending-approval').set(MANAGER)).body.items;
      expect(queue.find((x: any) => x.id === r.id)).toMatchObject({ kind: 'CANCEL_REQUEST' });
      // HR cũng thấy trong danh sách việc của mình (review #120).
      const hrQueue = (await http.get('/api/v1/leave-requests/pending-hr').set(HR)).body.items;
      expect(hrQueue.find((x: any) => x.id === r.id)).toMatchObject({ kind: 'CANCEL_REQUEST' });

      await post(r.id, 'cancel-request/reject', MANAGER, { version: cur.version }).expect(400);
      cur = (await post(r.id, 'cancel-request/reject', MANAGER, { version: cur.version, comment: 'Dự án cần' }).expect(200)).body;
      expect(cur).toMatchObject({ status: 'APPROVED', cancelRequest: null });
      cur = (await post(r.id, 'cancel-request', EMPLOYEE, { version: cur.version, reason: 'Xin lại' }).expect(200)).body;
      cur = (await post(r.id, 'cancel-request/approve', MANAGER, { version: cur.version }).expect(200)).body;
      expect(cur.status).toBe('CANCELLED');
      expect(cur.history.map((h: any) => h.action)).toEqual(['SUBMIT', 'APPROVE', 'CANCEL_REQUEST', 'CANCEL_REQUEST_REJECT', 'CANCEL_REQUEST', 'CANCEL_APPROVE']);
      expect(await bal(wd(34))).toMatchObject({ pending: before.pending, used: before.used });
      const logs = JSON.stringify((await http.get(`/api/v1/audit-logs?entity=leave_request&entityId=${r.id}`).set(HR)).body.items);
      expect(logs).toContain('LEAVE_CANCEL_APPROVED');
      expect(logs).not.toMatch(/Đổi kế hoạch|Dự án cần/);
    });

    it('nghỉ không lương trên 3 ngày qua HR duyệt thêm; 2 ngày thì duyệt ngay (AC-4.8.1 → AC-4.8.4)', async () => {
      const long = (await create({ leaveType: 'UNPAID', startDate: wd(40), endDate: wd(44) }).expect(201)).body;
      expect(long).toMatchObject({ days: 5, requiresHrApproval: true });
      let cur = (await post(long.id, 'approve', MANAGER, { version: long.version }).expect(200)).body;
      expect(cur.status).toBe('PENDING_HR');
      expect((await http.get('/api/v1/leave-requests/pending-hr').set(HR).expect(200)).body.items.map((x: any) => x.id)).toContain(long.id);
      await http.get('/api/v1/leave-requests/pending-hr').set(MANAGER).expect(403);
      await post(long.id, 'hr-approve', MANAGER, { version: cur.version }).expect(403);
      await post(long.id, 'complete', HR, { version: cur.version }).expect(409);
      await post(long.id, 'hr-reject', HR, { version: cur.version }).expect(400);
      cur = (await post(long.id, 'hr-approve', HR, { version: cur.version }).expect(200)).body;
      expect(cur.status).toBe('APPROVED');
      // Đơn đã qua HR: quản lý không xác nhận đề nghị hủy, HR thì được (AC-4.5.6).
      cur = (await post(long.id, 'cancel-request', EMPLOYEE, { version: cur.version, reason: 'Không cần nữa' }).expect(200)).body;
      await post(long.id, 'cancel-request/approve', MANAGER, { version: cur.version }).expect(403);
      expect((await post(long.id, 'cancel-request/approve', HR, { version: cur.version }).expect(200)).body.status).toBe('CANCELLED');

      const short = (await create({ leaveType: 'UNPAID', startDate: wd(46), endDate: wd(47) }).expect(201)).body;
      expect((await post(short.id, 'approve', MANAGER, { version: short.version }).expect(200)).body.status).toBe('APPROVED');
      const s2 = await get(short.id);
      await post(short.id, 'cancel-request', EMPLOYEE, { version: s2.version, reason: 'Dọn' }).expect(200);
      await post(short.id, 'cancel-request/approve', MANAGER, { version: s2.version + 1 }).expect(200);
    });

    it('nghỉ theo sự kiện: cần ngày sự kiện, hạn mức cộng dồn mỗi sự kiện, không trừ phép năm (AC-3.1.4, AC-3.2.6)', async () => {
      const start = wd(50);
      const before = await bal(start);
      await create({ leaveType: 'MARRIAGE', startDate: start, endDate: start }).expect(400);
      await create({ leaveType: 'ANNUAL', startDate: start, endDate: start, eventDate: start }).expect(400);
      await create({ leaveType: 'MARRIAGE', startDate: start, endDate: wd(53), eventDate: start }).expect(400);
      const r = (await create({ leaveType: 'MARRIAGE', startDate: start, endDate: wd(52), eventDate: start }).expect(201)).body;
      expect(r).toMatchObject({ days: 3, eventDate: start, allocations: [] });
      // Đã dùng đủ 3 ngày của sự kiện: đơn thêm cùng eventDate bị từ chối, không giữ chỗ phép năm.
      await create({ leaveType: 'MARRIAGE', startDate: wd(55), endDate: wd(55), eventDate: start }).expect(400);
      expect(await bal(start)).toMatchObject({ pending: before.pending });
      await post(r.id, 'cancel', EMPLOYEE, { version: r.version }).expect(200);
      // Hạn mức cộng dồn theo sự kiện: 1 ngày + 1 ngày hợp lệ, thêm 2 ngày vượt (còn 1), thêm 1 ngày vẫn hợp lệ.
      const a = (await create({ leaveType: 'MARRIAGE', startDate: wd(55), endDate: wd(55), eventDate: start }).expect(201)).body;
      const b = (await create({ leaveType: 'MARRIAGE', startDate: wd(58), endDate: wd(58), eventDate: start }).expect(201)).body;
      const over = await create({ leaveType: 'MARRIAGE', startDate: wd(60), endDate: wd(61), eventDate: start }).expect(400);
      expect(JSON.stringify(over.body)).toContain('còn 1 ngày');
      const c = (await create({ leaveType: 'MARRIAGE', startDate: wd(60), endDate: wd(60), eventDate: start }).expect(201)).body;
      for (const x of [a, b, c]) await post(x.id, 'cancel', EMPLOYEE, { version: x.version }).expect(200);
    });

    it('đơn qua hai năm: một đơn, giữ chỗ từng năm; chuyển phép sang năm sau (AC-3.2.4, AC-3.1.8)', async () => {
      const y = Number(today.slice(0, 4)) + (today >= `${today.slice(0, 4)}-12-20` ? 1 : 0);
      const cur = await balance('ANNUAL', y);
      const next0 = await balance('ANNUAL', y + 1);
      // Phần chuyển sang năm sau = được hưởng năm nay − phần năm nay đã dùng, giữ (không tính phần chuyển từ năm trước).
      const carry = (b: any) => Math.max(0, b.entitled - Math.max(0, b.used + b.pending - b.carriedIn));
      expect(next0.carriedIn).toBeCloseTo(carry(cur), 2);
      const r = (await annual(`${y}-12-29`, `${y + 1}-01-05`).expect(201)).body;
      expect(r.allocations.map((a: any) => a.year)).toEqual([y, y + 1]);
      const curAfter = await balance('ANNUAL', y);
      const next1 = await balance('ANNUAL', y + 1);
      expect(curAfter.pending).toBe(cur.pending + r.allocations[0].days);
      expect(next1.pending).toBe(next0.pending + r.allocations[1].days);
      expect(next1.carriedIn).toBeCloseTo(carry(curAfter), 2);
      await post(r.id, 'cancel', EMPLOYEE, { version: r.version }).expect(200);
      expect((await balance('ANNUAL', y + 1)).carriedIn).toBeCloseTo(next0.carriedIn, 2);
    });

    it('HR chỉnh hạn mức; quản lý xem số dư cấp dưới không thấy mức nền (AC-3.8.x)', async () => {
      const mine = (await http.get(`/api/v1/leave-balances?employeeId=${employeeId}`).set(MANAGER).expect(200)).body;
      expect(mine[0]).not.toHaveProperty('baseDays');
      await http.get(`/api/v1/leave-balances?employeeId=${strangerId}`).set(MANAGER).expect(403);
      const hrView = (await http.get(`/api/v1/leave-balances?employeeId=${employeeId}`).set(HR).expect(200)).body;
      const ann = hrView.find((b: any) => b.leaveType === 'ANNUAL');
      const sick = hrView.find((b: any) => b.leaveType === 'SICK');
      const y = ann.year;
      const put = (code: string, body: object, who = HR) => http.put(`/api/v1/leave-balances/${employeeId}/${code}/${y}`).set(who).send(body);
      await put('ANNUAL', { version: ann.version, entitled: 20, note: 'x' }).expect(400);
      await put('ANNUAL', { version: ann.version, baseDays: 13, note: 'x' }).expect(400);
      await put('ANNUAL', { version: ann.version, baseDays: 14, note: 'x' }, MANAGER).expect(403);
      const a14 = (await put('ANNUAL', { version: ann.version, baseDays: 14, note: 'Nghề nặng nhọc' }).expect(200)).body;
      expect(a14).toMatchObject({ baseDays: 14, version: ann.version + 1 });
      expect(a14.entitled).toBeGreaterThan(ann.entitled);
      await put('ANNUAL', { version: a14.version, baseDays: 12, note: 'Trả lại' }).expect(200);
      const s40 = (await put('SICK', { version: sick.version, entitled: 40, note: 'Hồ sơ BHXH 16 năm' }).expect(200)).body;
      expect(s40).toMatchObject({ entitled: 40, source: 'MANUAL' });
      await put('SICK', { version: s40.version, entitled: 30, note: 'Trả lại' }).expect(200);
      const logs = JSON.stringify((await http.get(`/api/v1/audit-logs?entity=leave_balance&entityId=${employeeId}`).set(HR)).body.items);
      expect(logs).toContain('LEAVE_BALANCE_ADJUST');
      expect(logs).not.toContain('Nghề nặng nhọc');
    });

    it('lý do nghỉ ốm: quản lý không thấy, HR thấy và có audit (AC-4.7.3, AC-4.7.4)', async () => {
      const r = (await create({ leaveType: 'SICK', startDate: wd(36), endDate: wd(36), reason: 'Khám chuyên khoa' }).expect(201)).body;
      expect(r.reason).toBe('Khám chuyên khoa');
      expect(await get(r.id, MANAGER)).toMatchObject({ reason: null, reasonHidden: true });
      expect((await http.get('/api/v1/leave-requests/pending-approval').set(MANAGER)).body.items.find((x: any) => x.id === r.id).reason).toBeNull();
      expect((await get(r.id, HR)).reason).toBe('Khám chuyên khoa');
      // HR thao tác trên đơn (xác nhận hủy) không ghi thêm dòng "đã đọc lý do"; chỉ lần mở chi tiết ở trên (review #120).
      const ok = (await post(r.id, 'approve', MANAGER, { version: r.version }).expect(200)).body;
      await post(r.id, 'cancel-request', EMPLOYEE, { version: ok.version, reason: 'Khỏi rồi' }).expect(200);
      await post(r.id, 'cancel-request/approve', HR, { version: ok.version + 1 }).expect(200);
      const logs = (await http.get(`/api/v1/audit-logs?entity=leave_request&entityId=${r.id}`).set(HR)).body.items;
      expect(logs.filter((l: any) => l.action === 'VIEW_LEAVE_REASON')).toHaveLength(1);
      expect(JSON.stringify(logs)).not.toContain('Khám chuyên khoa');
    });

    it('tạo đơn hộ: quản lý trực tiếp, HR được; quản lý khác 403 (AC-3.7.x)', async () => {
      const byMgr = (await create({ leaveType: 'ANNUAL', startDate: wd(37), endDate: wd(37), employeeId }, MANAGER).expect(201)).body;
      expect(byMgr).toMatchObject({ employeeId, createdBy: managerId });
      const [evt] = await ds.query(`SELECT payload FROM leave.outbox WHERE aggregate_id = $1`, [byMgr.id]);
      expect(evt.payload.onBehalf).toBe(true);
      await create({ leaveType: 'ANNUAL', startDate: wd(38), endDate: wd(38), employeeId: strangerId }, MANAGER).expect(403);
      const byHr = (await create({ leaveType: 'ANNUAL', startDate: wd(38), endDate: wd(38), employeeId }, HR).expect(201)).body;
      expect((await get(byHr.id, EMPLOYEE)).history[0]).toMatchObject({ action: 'SUBMIT' });
      for (const r of [byMgr, byHr]) await post(r.id, 'cancel', EMPLOYEE, { version: r.version }).expect(200);
    });

    it('ngày bắt đầu trước ngày vào làm hoặc sau 31/12 năm sau: 400 (E16)', async () => {
      const { vnToday, addDays } = await import('../src/modules/employee/transfer-rules');
      const [{ hire_date }] = await ds.query(`SELECT to_char(hire_date, 'YYYY-MM-DD') AS hire_date FROM employee.employee WHERE id = $1`, [employeeId]);
      const before = addDays(hire_date, -1);
      expect((await annual(before).expect(400)).body.fields).toHaveProperty('startDate');
      const edge = `${Number(vnToday().slice(0, 4)) + 1}-12-31`;
      expect((await annual(addDays(edge, 1)).expect(400)).body.fields).toHaveProperty('startDate');
      // Đúng mốc không bị chặn bởi E16 (có thể vẫn lỗi vì lý do khác như cuối tuần, số dư năm sau).
      const res = await annual(edge);
      expect(res.body.fields?.startDate).toBeUndefined();
      if (res.status === 201) await post(res.body.id, 'cancel', EMPLOYEE, { version: res.body.version }).expect(200);
    });

    it('người duyệt thay: thấy và duyệt trong thời hạn; hết phân công thì 403 (AC-4.3.x)', async () => {
      const [other] = await ds.query(
        `SELECT e.id, e.work_email FROM employee.employee e
          WHERE e.status = 'ACTIVE' AND e.id <> $1 AND EXISTS (SELECT 1 FROM employee.employee c WHERE c.manager_id = e.id AND c.status <> 'TERMINATED')
            AND e.manager_id IS NOT NULL LIMIT 1`,
        [managerId],
      );
      const DELEGATE = as(other.work_email);
      const d = (await http.post('/api/v1/leave-delegations').set(HR).send({ managerId, delegateId: other.id, startDate: today, endDate: wd(5) }).expect(201)).body;
      try {
        await http.post('/api/v1/leave-delegations').set(MANAGER).send({ managerId, delegateId: other.id, startDate: today, endDate: wd(5) }).expect(403);
        await http.post('/api/v1/leave-delegations').set(HR).send({ managerId, delegateId: other.id, startDate: wd(2), endDate: wd(8) }).expect(409);
        const r = (await annual(wd(39)).expect(201)).body;
        const queue = (await http.get('/api/v1/leave-requests/pending-approval').set(DELEGATE).expect(200)).body.items;
        expect(queue.find((x: any) => x.id === r.id)).toMatchObject({ viaDelegation: true });
        const ok = (await post(r.id, 'approve', DELEGATE, { version: r.version }).expect(200)).body;
        expect(ok.history[1]).toMatchObject({ action: 'APPROVE', actorId: other.id });
        await http.post(`/api/v1/leave-delegations/${d.id}/end`).set(HR).expect(200);
        const r2 = (await annual(wd(41)).expect(201)).body;
        await post(r2.id, 'approve', DELEGATE, { version: r2.version }).expect(403);
        await post(r2.id, 'cancel', EMPLOYEE, { version: r2.version }).expect(200);
        await post(r.id, 'cancel-request', EMPLOYEE, { version: ok.version, reason: 'Dọn' }).expect(200);
        await post(r.id, 'cancel-request/approve', HR, { version: ok.version + 1 }).expect(200);
      } finally {
        await ds.query('DELETE FROM leave.approval_delegation WHERE id = $1', [d.id]);
      }
    });

    it('HR sửa lịch lễ: báo số đơn bị ảnh hưởng, tính lại từng đơn (AC-4.9.x)', async () => {
      const d = wd(42);
      const r = (await annual(wd(42), wd(43)).expect(201)).body;
      await http.post('/api/v1/leave-holidays').set(MANAGER).send({ date: d, name: 'Nghỉ bù thử', kind: 'COMPENSATORY' }).expect(403);
      try {
        const added = (await http.post('/api/v1/leave-holidays').set(HR).send({ date: d, name: 'Nghỉ bù thử', kind: 'COMPENSATORY' }).expect(201)).body;
        expect(added.affectedRequests).toBeGreaterThanOrEqual(1);
        expect((await get(r.id)).days).toBe(2);
        const affected = (await http.get(`/api/v1/leave-requests/affected-by-holidays?year=${d.slice(0, 4)}`).set(HR).expect(200)).body;
        expect(affected.find((x: any) => x.id === r.id)).toMatchObject({ storedDays: 2, recalculatedDays: 1 });
        await http.post(`/api/v1/leave-requests/${r.id}/recalculate`).set(HR).send({ version: r.version }).expect(400);
        const re = (await http.post(`/api/v1/leave-requests/${r.id}/recalculate`).set(HR).send({ version: r.version, reason: 'Lịch nghỉ bù mới' }).expect(200)).body;
        expect(re).toMatchObject({ days: 1, status: 'SUBMITTED' });
        expect(re.history.at(-1)).toMatchObject({ action: 'RECALCULATE' });
      } finally {
        await http.delete(`/api/v1/leave-holidays/${d}`).set(HR);
      }
      await post(r.id, 'cancel', EMPLOYEE, { version: (await get(r.id)).version }).expect(200);
    });

    it('nhắc đơn chờ quá một ngày làm việc, một lần mỗi giai đoạn (AC-4.6.6)', async () => {
      const { LeaveJobsService } = await import('../src/modules/leave/leave-jobs.service');
      const jobs = app.get(LeaveJobsService);
      const r = (await annual(wd(45)).expect(201)).body;
      await ds.query(`UPDATE leave.leave_request SET stage_entered_at = now() - interval '10 days' WHERE id = $1`, [r.id]);
      expect((await http.get('/api/v1/leave-requests/pending-approval').set(MANAGER)).body.items.find((x: any) => x.id === r.id).overdue).toBe(true);
      await jobs.sendReminders();
      await jobs.sendReminders();
      const reminders = await ds.query(`SELECT payload FROM leave.outbox WHERE aggregate_id = $1 AND event_type = 'LeaveReminder'`, [r.id]);
      expect(reminders).toHaveLength(1);
      expect(reminders[0].payload.stage).toBe('SUBMITTED');
      await post(r.id, 'cancel', EMPLOYEE, { version: r.version }).expect(200);
    });

    it('nghỉ việc: hộp xác nhận nêu số đơn; job hủy đơn chờ, đơn tương lai, giữ đơn đã qua (AC-3.1.7)', async () => {
      const positions = (await http.get('/api/v1/positions').set(HR)).body;
      const me = (await http.get(`/api/v1/employees/${employeeId}`).set(HR)).body;
      const email = `leaver-leave-${Date.now() % 100000}@hr.local`;
      const created = (
        await http.post('/api/v1/employees').set(HR).send({
          employeeCode: `E8${String(Date.now()).slice(-4)}`,
          fullName: 'Người Nghỉ Có Đơn',
          workEmail: email,
          departmentId: me.departmentId,
          positionId: positions.find((p: any) => p.code !== 'CEO').id,
          managerId,
          hireDate: '2020-01-01',
        }).expect(201)
      ).body;
      const LEAVER = as(email);
      try {
        const mk = (s: string, e = s) => http.post('/api/v1/leave-requests').set(LEAVER).set('Idempotency-Key', key()).send({ leaveType: 'ANNUAL', startDate: s, endDate: e }).expect(201);
        const pending = (await mk(wd(20))).body;
        const future = (await mk(wd(22))).body;
        await post(future.id, 'approve', MANAGER, { version: future.version }).expect(200);
        const pastApproved = (await mk(wd(-4))).body;
        await post(pastApproved.id, 'approve', MANAGER, { version: pastApproved.version }).expect(200);
        const impact = (await http.get(`/api/v1/employees/${created.id}/termination-impact`).set(HR).expect(200)).body;
        expect(impact.leave).toEqual({ pending: 1, approvedFuture: 1 });

        const version = await versionOf(created.id);
        await http.patch(`/api/v1/employees/${created.id}`).set(HR).send({ status: 'TERMINATED', version }).expect(200);
        const { LeaveJobsService } = await import('../src/modules/leave/leave-jobs.service');
        expect(await app.get(LeaveJobsService).cancelForTerminated()).toBeGreaterThanOrEqual(2);
        for (const id of [pending.id, future.id]) {
          const v = await get(id);
          expect(v.status).toBe('CANCELLED');
          expect(v.history.at(-1)).toMatchObject({ action: 'SYSTEM_CANCEL', actorId: null });
        }
        expect((await get(pastApproved.id)).status).toBe('APPROVED');
        const [b] = await ds.query(
          `SELECT pending FROM leave.leave_balance WHERE employee_id = $1 AND year = $2 AND leave_type_id = (SELECT id FROM leave.leave_type WHERE code = 'ANNUAL')`,
          [created.id, Number(wd(-4).slice(0, 4))],
        );
        expect(Number(b.pending)).toBe(1);
      } finally {
        await ds.query(`DELETE FROM leave.leave_request_history WHERE request_id IN (SELECT id FROM leave.leave_request WHERE employee_id = $1)`, [created.id]);
        await ds.query(`DELETE FROM leave.outbox WHERE aggregate_id IN (SELECT id FROM leave.leave_request WHERE employee_id = $1)`, [created.id]);
        await ds.query('DELETE FROM leave.leave_request WHERE employee_id = $1', [created.id]);
        await ds.query('DELETE FROM leave.leave_balance WHERE employee_id = $1', [created.id]);
        await ds.query('DELETE FROM iam.user_account WHERE employee_id = $1', [created.id]);
        await ds.query('DELETE FROM employee.employment_assignment WHERE employee_id = $1', [created.id]);
        await ds.query('DELETE FROM employee.employee WHERE id = $1', [created.id]);
      }
    });

    it('seed phép năm khớp công thức BR-01: job tính lại không đổi số (review #120)', async () => {
      const { LeaveJobsService } = await import('../src/modules/leave/leave-jobs.service');
      const y = Number(today.slice(0, 4));
      const read = async () =>
        Number((await ds.query(
          `SELECT entitled FROM leave.leave_balance WHERE employee_id = $1 AND year = $2 AND leave_type_id = (SELECT id FROM leave.leave_type WHERE code = 'ANNUAL')`,
          [strangerId, y],
        ))[0].entitled);
      const before = await read();
      expect(await app.get(LeaveJobsService).dailyBalances(new Date(), [strangerId])).toBe(1);
      expect(await read()).toBe(before);
    });

    it('tài khoản chưa gắn hồ sơ → 403 (AC-3.2.5)', async () => {
      const NOBODY = as(`nobody-${Date.now() % 100000}@example.com`);
      await http.get('/api/v1/leave-balances/me').set(NOBODY).expect(403);
      await http.post('/api/v1/leave-requests').set(NOBODY).set('Idempotency-Key', key()).send({ leaveType: 'ANNUAL', startDate: wd(5), endDate: wd(5) }).expect(403);
      await ds.query(`DELETE FROM iam.user_account WHERE email LIKE 'nobody-%@example.com'`);
    });

    it('danh sách ngày lễ có loại', async () => {
      const res = await http.get('/api/v1/leave-holidays?year=2026').set(EMPLOYEE).expect(200);
      expect(res.body.find((h: any) => h.date === '2026-04-27')).toMatchObject({ kind: 'COMPENSATORY' });
    });
  });

  describe('UC7 tra cứu audit (FR-7.3; AC-7.1.4, AC-7.3.3, AC-7.3.5 → AC-7.3.8)', () => {
    const logs = (q: string, who = HR) => http.get(`/api/v1/audit-logs?${q}`).set(who);

    it('from=to=ngày: lấy đủ ngày theo giờ Việt Nam, kể cả 0–7 giờ sáng (AC-7.3.5)', async () => {
      const { DataSource } = await import('typeorm');
      const ds = app.get(DataSource);
      const id = `uc7-${Date.now()}`;
      for (const at of ['2026-10-31T23:59:00+07:00', '2026-11-01T01:00:00+07:00', '2026-11-01T23:59:00+07:00', '2026-11-02T00:00:00+07:00']) {
        await ds.query(`INSERT INTO audit.audit_log (actor_id, action, entity_type, entity_id, at) VALUES (NULL, 'HOLIDAY_CREATE', 'holiday', $1, $2)`, [id, at]);
      }
      const body = (await logs(`entity=holiday&entityId=${id}&from=2026-11-01&to=2026-11-01`).expect(200)).body;
      expect(body.total).toBe(2);
      expect(body.items.map((a: any) => new Date(a.at).toISOString())).toEqual(['2026-11-01T16:59:00.000Z', '2026-10-31T18:00:00.000Z']);
      expect(body.items[0].actorName).toBeNull();
    });

    it('sai tham số: 400 (AC-7.3.3)', async () => {
      for (const q of ['from=01/11/2026', 'to=2026-02-30', 'actor=abc', 'size=101', 'entity=employe', 'action=ABC', 'from=2026-11-02&to=2026-11-01']) {
        await logs(q).expect(400);
      }
    });

    it('chỉ lọc thời gian: tối đa 366 ngày tính cả hai đầu; có người hoặc mã đối tượng thì không giới hạn (E5, E6)', async () => {
      await logs('from=2025-01-01&to=2026-01-01&size=1').expect(200); // 366 ngày
      const res = await logs('from=2025-01-01&to=2026-01-02&size=1').expect(400);
      expect(res.body.fields).toHaveProperty('to');
      await logs(`from=2025-01-01&to=2026-06-30&size=1&actor=${employeeId}`).expect(200);
      await logs(`from=2025-01-01&to=2026-06-30&size=1&entity=employee&entityId=${employeeId}`).expect(200);
      await logs('from=2026-11-02&to=2026-11-01').expect(400); // E5
    });

    it('phân trang sâu: page × size tối đa 10.000 (E7)', async () => {
      await logs('page=100&size=100').expect(200);
      const res = await logs('page=101&size=100').expect(400);
      expect(res.body.fields).toHaveProperty('page');
    });

    it('lọc theo hành động, nhiều giá trị; có tên người thực hiện (AC-7.3.8)', async () => {
      await http.get(`/api/v1/employees/${employeeId}?include=sensitive`).set(HR).expect(200);
      const body = (await logs('action=VIEW_SENSITIVE&action=ROLE_GRANT&size=50').expect(200)).body;
      expect(body.items.length).toBeGreaterThan(0);
      expect(body.items.every((a: any) => ['VIEW_SENSITIVE', 'ROLE_GRANT'].includes(a.action))).toBe(true);
      const comma = (await logs('action=VIEW_SENSITIVE,ROLE_GRANT&size=1').expect(200)).body;
      expect(comma.total).toBe(body.total);
      const byHr = body.items.find((a: any) => a.action === 'VIEW_SENSITIVE' && a.actorId);
      expect(typeof byHr.actorName).toBe('string');
    });

    it('ADMIN không thấy audit đơn nghỉ, số dư phép; HR thấy (AC-7.3.7, D1)', async () => {
      const hr = (await logs('entity=leave_request&size=1').expect(200)).body;
      expect(hr.total).toBeGreaterThan(0);
      expect((await logs('entity=leave_request', ADMIN).expect(200)).body.total).toBe(0);
      expect((await logs('entity=leave_balance', ADMIN).expect(200)).body.total).toBe(0);
      const all = (await logs('size=100', ADMIN).expect(200)).body;
      expect(all.items.some((a: any) => ['leave_request', 'leave_balance'].includes(a.entityType))).toBe(false);
    });

    it('traceId, IP của request có trong audit của module không truyền meta (AC-7.1.4)', async () => {
      const hq = (await http.get('/api/v1/departments').set(HR)).body.find((d: any) => d.code === 'HQ');
      const traceId = `uc7-trace-${Date.now()}`;
      const dept = (
        await http
          .post('/api/v1/departments')
          .set(HR)
          .set('X-Trace-Id', traceId)
          .send({ code: `T7-${Date.now() % 100000}`, name: 'Phòng audit', office: 'Hà Nội', unitType: 'DEPARTMENT', parentId: hq.id })
          .expect(201)
      ).body;
      const items = (await logs(`entity=department&entityId=${dept.id}`).expect(200)).body.items;
      expect(items[0]).toMatchObject({ action: 'CREATE', traceId });
      expect(items[0].ip).toBeTruthy();
    });

    it('employeeCode chỉ ghi tên, không ghi giá trị (AC-7.1.3)', async () => {
      const positions = (await http.get('/api/v1/positions').set(HR)).body;
      const me = (await http.get(`/api/v1/employees/${employeeId}`).set(HR)).body;
      const code = `E7${String(Date.now()).slice(-4)}`;
      const created = (
        await http.post('/api/v1/employees').set(HR).send({
          employeeCode: code,
          fullName: 'Audit Mã NV',
          workEmail: `audit-code-${Date.now() % 100000}@hr.local`,
          departmentId: me.departmentId,
          positionId: positions.find((p: any) => p.code !== 'CEO').id,
          managerId,
          hireDate: '2026-11-01',
        }).expect(201)
      ).body;
      const items = (await logs(`entity=employee&entityId=${created.id}&action=CREATE`).expect(200)).body.items;
      expect(items[0].changedFields.employeeCode).toBe('***');
      expect(JSON.stringify(items[0])).not.toContain(code);
    });
  });

  it('audit_log là append-only ở mức database', async () => {
    const { DataSource } = await import('typeorm');
    const ds = app.get(DataSource);
    await expect(ds.query('DELETE FROM audit.audit_log')).rejects.toThrow(/append-only/);
    // E10: TRUNCATE cũng bị chặn (trigger theo câu lệnh). Chạy trong giao dịch để chắc chắn không mất dữ liệu nếu lỗi.
    const qr = ds.createQueryRunner();
    await qr.startTransaction();
    try {
      await expect(qr.query('TRUNCATE audit.audit_log')).rejects.toThrow(/append-only/);
    } finally {
      await qr.rollbackTransaction();
      await qr.release();
    }
  });
  describe('UC6 trợ lý chính sách: API BFF hỏi đáp (AC-6.3.4, 6.3.6, 6.3.7) và cấu hình (FR-6.4)', () => {
    const calls: any[] = [];
    let server: import('http').Server;
    const ANSWER = { answer: 'Nghỉ 3 ngày [1].', citations: [{ n: 1, documentId: 'd', versionNo: 1, title: 'T', section: 'S', citedText: 'x' }], fallback: false, masked: false };
    const PROVIDERS = [{ id: 'deepseek', name: 'DeepSeek', dataRegion: 'Trung Quốc' }];
    /** Cấu hình giả của assistant service (luật thật kiểm ở services/assistant config-store.int.spec.ts). */
    let stored: any = null;
    const fakeConfig = (method: string, url: string, body: any): [number, unknown] => {
      if (method === 'GET') return [200, { config: stored, providers: PROVIDERS }];
      if (method === 'PUT') {
        if ((stored?.version ?? 0) !== body.version) return [409, { code: 'CONFLICT', message: 'Cấu hình vừa được người khác sửa, tải lại trang' }];
        if (!body.apiKey && stored?.provider !== body.provider) return [400, { code: 'BAD_REQUEST', message: 'Đổi nhà cung cấp phải nhập API key mới', fields: { apiKey: 'Nhập API key của nhà cung cấp này' } }];
        const before = stored;
        stored = { provider: body.provider, model: body.model, apiKeyLast4: body.apiKey ? body.apiKey.slice(-4) : stored.apiKeyLast4, enabled: body.enabled, version: (stored?.version ?? 0) + 1, updatedBy: body.updatedBy, updatedAt: new Date().toISOString() };
        return [200, { before, after: stored }];
      }
      if (url === '/internal/config/models') {
        if (body.apiKey === 'sk-wrong-key-000') return [400, { code: 'BAD_REQUEST', message: 'Khóa không hợp lệ', fields: { apiKey: 'Khóa không hợp lệ' } }];
        return [200, { models: [{ id: 'deepseek-chat', name: 'deepseek-chat' }] }];
      }
      return [200, { ok: false, latencyMs: 12, error: { kind: 'auth', message: 'Khóa không hợp lệ hoặc không có quyền' } }];
    };

    beforeAll(async () => {
      const { createServer } = await import('http');
      server = createServer((req, res) => {
        let raw = '';
        req.on('data', (c) => (raw += c));
        req.on('end', () => {
          const body = raw ? JSON.parse(raw) : undefined;
          calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
          const [status, out] = req.url!.startsWith('/internal/config') ? fakeConfig(req.method!, req.url!, body) : [200, ANSWER];
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(out));
        });
      });
      await new Promise<void>((ok) => server.listen(FAKE_ASSISTANT_PORT, '127.0.0.1', () => ok()));
    });
    afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

    it('gửi phạm vi hiện tại của người hỏi (đơn vị và đơn vị cha, vai trò) kèm token nội bộ', async () => {
      calls.length = 0;
      const res = await http.post('/api/v1/assistant/questions').set(EMPLOYEE).send({ question: '  Nghỉ cưới được mấy ngày? ' }).expect(200);
      expect(res.body).toMatchObject({ answer: 'Nghỉ 3 ngày [1].', fallback: false, masked: false });
      expect(calls[0].auth).toBe('Bearer e2e-internal-token-0001');
      expect(calls[0].body.question).toBe('Nghỉ cưới được mấy ngày?');
      const me = (await http.get(`/api/v1/employees/${employeeId}`).set(HR)).body;
      expect(calls[0].body.scope.unitIds).toContain(me.departmentId);
      expect(calls[0].body.scope.roles).toContain('EMPLOYEE');
    });

    it('câu hỏi rỗng hoặc quá 500 ký tự: 400 kèm fields.question (E2)', async () => {
      const empty = await http.post('/api/v1/assistant/questions').set(EMPLOYEE).send({ question: '   ' }).expect(400);
      expect(empty.body.fields).toHaveProperty('question');
      await http.post('/api/v1/assistant/questions').set(EMPLOYEE).send({ question: 'x'.repeat(501) }).expect(400);
    });

    it('chưa đăng nhập: 401', async () => {
      await http.post('/api/v1/assistant/questions').send({ question: 'q' }).expect(401);
    });

    it('quá 10 câu/phút: 429 kèm Retry-After (E3)', async () => {
      await app.get((await import('typeorm')).DataSource).query(`DELETE FROM iam.rate_limit_counter WHERE key LIKE '%:assistant:%'`);
      let last;
      for (let i = 0; i < 11; i++) last = await http.post('/api/v1/assistant/questions').set(MANAGER).send({ question: `câu ${i}` });
      expect(last!.status).toBe(429);
      expect(last!.headers['retry-after']).toBeDefined();
    });

    it('cấu hình trợ lý: chỉ ADMIN, HR và nhân viên bị 403 (AC-6.4.6, E6)', async () => {
      await http.get('/api/v1/admin/assistant-config').set(HR).expect(403);
      await http.put('/api/v1/admin/assistant-config').set(EMPLOYEE).send({ provider: 'deepseek', model: 'm', enabled: true, version: 0 }).expect(403);
      await http.post('/api/v1/admin/assistant-config/test').set(HR).send({ provider: 'deepseek', model: 'm' }).expect(403);
      const res = await http.get('/api/v1/admin/assistant-config').set(ADMIN).expect(200);
      expect(res.body).toMatchObject({ provider: null, version: 0, enabled: false, providers: PROVIDERS });
    });

    it('lưu cấu hình: khóa chuyển cho assistant service, không trả lại, audit không chứa khóa (AC-6.4.3, 6.4.4)', async () => {
      const KEY = 'sk-e2e-secret-key-9876';
      calls.length = 0;
      const res = await http.put('/api/v1/admin/assistant-config').set(ADMIN).send({ provider: 'deepseek', model: 'deepseek-chat', apiKey: KEY, enabled: true, version: 0 }).expect(200);
      expect(res.body).toMatchObject({ provider: 'deepseek', model: 'deepseek-chat', apiKeyLast4: '9876', enabled: true, version: 1 });
      expect(res.body.updatedByName).toEqual(expect.any(String));
      expect(JSON.stringify(res.body)).not.toContain(KEY);
      const put = calls.find((c) => c.method === 'PUT');
      expect(put.auth).toBe('Bearer e2e-internal-token-0001');
      expect(put.body).toMatchObject({ apiKey: KEY, version: 0 });

      const audit = await app.get((await import('typeorm')).DataSource).query(
        `SELECT action, changed_fields FROM audit.audit_log WHERE entity_type = 'assistant_config' ORDER BY at DESC, id DESC LIMIT 1`,
      );
      expect(audit[0].action).toBe('ASSISTANT_CONFIG_UPDATE');
      expect(audit[0].changed_fields).toMatchObject({ provider: { from: null, to: 'deepseek' }, model: { to: 'deepseek-chat' }, apiKeyLast4: '9876', keyChanged: true });
      expect(JSON.stringify(audit[0].changed_fields)).not.toContain(KEY);
    });

    it('version cũ 409 (E7); đổi nhà cung cấp không nhập khóa 400 fields.apiKey (A6); ô khóa trống nghĩa là giữ khóa', async () => {
      await http.put('/api/v1/admin/assistant-config').set(ADMIN).send({ provider: 'deepseek', model: 'deepseek-chat', enabled: true, version: 0 }).expect(409);
      const a6 = await http.put('/api/v1/admin/assistant-config').set(ADMIN).send({ provider: 'google', model: 'gemini', apiKey: '', enabled: true, version: 1 }).expect(400);
      expect(a6.body.fields).toHaveProperty('apiKey');
      const keep = await http.put('/api/v1/admin/assistant-config').set(ADMIN).send({ provider: 'deepseek', model: 'deepseek-reasoner', apiKey: '  ', enabled: false, version: 1 }).expect(200);
      expect(keep.body).toMatchObject({ model: 'deepseek-reasoner', apiKeyLast4: '9876', enabled: false, version: 2 });
    });

    it('tải danh sách model: khóa sai 400 fields.apiKey (E8); kiểm tra kết nối lỗi vẫn 200 và có audit (AC-6.4.1, 6.4.2)', async () => {
      const ok = await http.post('/api/v1/admin/assistant-config/models').set(ADMIN).send({ provider: 'deepseek', apiKey: 'sk-good-key-000' }).expect(200);
      expect(ok.body.models).toEqual([{ id: 'deepseek-chat', name: 'deepseek-chat' }]);
      const bad = await http.post('/api/v1/admin/assistant-config/models').set(ADMIN).send({ provider: 'deepseek', apiKey: 'sk-wrong-key-000' }).expect(400);
      expect(bad.body.fields.apiKey).toBe('Khóa không hợp lệ');

      const test = await http.post('/api/v1/admin/assistant-config/test').set(ADMIN).send({ provider: 'deepseek', model: 'deepseek-chat', apiKey: 'sk-test-key-4321' }).expect(200);
      expect(test.body).toMatchObject({ ok: false, error: { kind: 'auth' } });
      const audit = await app.get((await import('typeorm')).DataSource).query(
        `SELECT changed_fields FROM audit.audit_log WHERE action = 'ASSISTANT_CONFIG_TEST' ORDER BY at DESC, id DESC LIMIT 1`,
      );
      expect(audit[0].changed_fields).toMatchObject({ provider: 'deepseek', model: 'deepseek-chat', ok: false, error: 'auth', newKey: true });
      expect(JSON.stringify(audit[0].changed_fields)).not.toContain('sk-test-key-4321');
    });
  });
});
