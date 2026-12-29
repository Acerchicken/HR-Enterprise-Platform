/**
 * Dữ liệu mẫu: 25 phòng ban / 3 văn phòng, 9 chức danh, 2,000 nhân viên giả lập
 * (≈150 quản lý), trường nhạy cảm đã mã hóa, loại phép + số dư năm hiện tại,
 * và 4 tài khoản demo khớp với realm Keycloak (xem keycloak/realm-hr.json).
 *
 *   npm run seed            # bỏ qua nếu đã có dữ liệu
 *   npm run seed -- --reset # xóa dữ liệu cũ rồi tạo lại
 *
 * Dùng seed cố định nên mỗi lần chạy ra cùng một bộ dữ liệu → cả nhóm test giống nhau.
 */
import { fakerVI as faker } from '@faker-js/faker';
import { randomUUID } from 'crypto';
import { FieldCrypto } from '../common/field-crypto';
import { loadConfig } from '../config/config';
import { EntityManager } from 'typeorm';
import dataSource from './data-source';
import { seniority } from '../modules/employee/profile-computed';
import { annualEntitlement } from '../modules/leave/leave-rules';

export const TOTAL_EMPLOYEES = Number(process.env.SEED_EMPLOYEES ?? 2000);

export const DEMO_ACCOUNTS = {
  employee: 'employee@hr.local',
  manager: 'manager@hr.local',
  hr: 'hr@hr.local',
  admin: 'admin@hr.local',
} as const;

const OFFICES = ['Hà Nội', 'TP.HCM', 'Đà Nẵng'];

// [code, tên, văn phòng, mã đơn vị cha, loại đơn vị] (ADR-14: Công ty → Trung tâm → Phòng → Nhóm, số cấp linh hoạt)
type SeedUnitType = 'COMPANY' | 'CENTER' | 'DEPARTMENT' | 'TEAM';
const DEPARTMENTS: [string, string, string, string | null, SeedUnitType][] = [
  ['HQ', 'Công ty Cổ phần HRHelper Demo', 'Hà Nội', null, 'COMPANY'],
  ['ENG', 'Trung tâm Công nghệ', 'Hà Nội', 'HQ', 'CENTER'],
  ['ENG-PLT', 'Platform Engineering', 'Hà Nội', 'ENG', 'DEPARTMENT'],
  ['ENG-WEB', 'Web Engineering', 'Hà Nội', 'ENG', 'DEPARTMENT'],
  ['ENG-WEB-BE', 'Nhóm Backend', 'Hà Nội', 'ENG-WEB', 'TEAM'],
  ['ENG-WEB-FE', 'Nhóm Frontend', 'Hà Nội', 'ENG-WEB', 'TEAM'],
  ['ENG-WEB-QC', 'Nhóm Kiểm thử', 'Hà Nội', 'ENG-WEB', 'TEAM'],
  ['ENG-MOB', 'Mobile Engineering', 'TP.HCM', 'ENG', 'DEPARTMENT'],
  ['ENG-QA', 'Quality Assurance', 'Đà Nẵng', 'ENG', 'DEPARTMENT'],
  ['ENG-DATA', 'Data & AI', 'Hà Nội', 'ENG', 'DEPARTMENT'],
  ['IT', 'IT nội bộ', 'Hà Nội', 'ENG', 'DEPARTMENT'],
  ['HR', 'Trung tâm Nhân sự', 'Hà Nội', 'HQ', 'CENTER'],
  ['HR-REC', 'Tuyển dụng', 'TP.HCM', 'HR', 'DEPARTMENT'],
  ['HR-CB', 'C&B (Lương thưởng)', 'Hà Nội', 'HR', 'DEPARTMENT'],
  ['HR-LD', 'Đào tạo & Phát triển', 'Đà Nẵng', 'HR', 'DEPARTMENT'],
  ['FIN', 'Trung tâm Tài chính', 'Hà Nội', 'HQ', 'CENTER'],
  ['FIN-ACC', 'Kế toán', 'Hà Nội', 'FIN', 'DEPARTMENT'],
  ['FIN-PLAN', 'Kế hoạch tài chính', 'TP.HCM', 'FIN', 'DEPARTMENT'],
  ['SAL', 'Trung tâm Kinh doanh', 'TP.HCM', 'HQ', 'CENTER'],
  ['SAL-N', 'Kinh doanh miền Bắc', 'Hà Nội', 'SAL', 'DEPARTMENT'],
  ['SAL-S', 'Kinh doanh miền Nam', 'TP.HCM', 'SAL', 'DEPARTMENT'],
  ['SAL-C', 'Kinh doanh miền Trung', 'Đà Nẵng', 'SAL', 'DEPARTMENT'],
  ['MKT', 'Marketing', 'TP.HCM', 'HQ', 'DEPARTMENT'],
  ['CS', 'Trung tâm Chăm sóc khách hàng', 'Đà Nẵng', 'HQ', 'CENTER'],
  ['CS-HL', 'Hotline', 'Đà Nẵng', 'CS', 'DEPARTMENT'],
  ['OPS', 'Trung tâm Vận hành', 'TP.HCM', 'HQ', 'CENTER'],
  ['OPS-LOG', 'Hậu cần', 'TP.HCM', 'OPS', 'DEPARTMENT'],
  ['LEG', 'Pháp chế', 'Hà Nội', 'HQ', 'DEPARTMENT'],
];

// [code, title, level, lương cơ bản (triệu VND)]
const POSITIONS: [string, string, number, number][] = [
  ['CEO', 'Tổng Giám đốc', 10, 150],
  ['VP', 'Phó Tổng Giám đốc', 9, 110],
  ['DIR', 'Giám đốc trung tâm', 8, 80],
  ['DDIR', 'Phó Giám đốc trung tâm', 7, 65],
  ['DHEAD', 'Phó phòng', 6, 45],
  ['HEAD', 'Trưởng phòng', 7, 55],
  ['LEAD', 'Trưởng nhóm', 6, 40],
  ['SR', 'Chuyên viên cao cấp', 5, 30],
  ['STAFF', 'Chuyên viên', 4, 20],
  ['JR', 'Nhân viên', 3, 13],
  ['HRS', 'Chuyên viên nhân sự', 4, 18],
  ['INT', 'Thực tập sinh', 1, 5],
];

/** Danh mục loại phép (docs/business/leave-types-holidays.md; UC3 spec 13.3, UC4 13.3). */
const LEAVE_TYPES: {
  code: string;
  name: string;
  maxPerYear: number;
  kind: 'ACCRUED' | 'YEARLY' | 'PER_EVENT';
  perEvent?: number;
  months?: number;
  doc: boolean;
  hr: 'NEVER' | 'ALWAYS' | 'OVER_DAYS';
  hrMin?: number;
}[] = [
  { code: 'ANNUAL', name: 'Nghỉ phép năm', maxPerYear: 12, kind: 'ACCRUED', doc: false, hr: 'NEVER' },
  { code: 'SICK', name: 'Nghỉ ốm', maxPerYear: 30, kind: 'YEARLY', doc: true, hr: 'NEVER' },
  { code: 'UNPAID', name: 'Nghỉ không lương', maxPerYear: 30, kind: 'YEARLY', doc: false, hr: 'OVER_DAYS', hrMin: 3 },
  { code: 'MARRIAGE', name: 'Nghỉ cưới', maxPerYear: 0, kind: 'PER_EVENT', perEvent: 3, doc: true, hr: 'NEVER' },
  { code: 'CHILD_MARRIAGE', name: 'Con kết hôn', maxPerYear: 0, kind: 'PER_EVENT', perEvent: 1, doc: true, hr: 'NEVER' },
  { code: 'BEREAVEMENT', name: 'Nghỉ tang', maxPerYear: 0, kind: 'PER_EVENT', perEvent: 3, doc: true, hr: 'NEVER' },
  { code: 'PATERNITY', name: 'Nghỉ khi vợ sinh con', maxPerYear: 0, kind: 'PER_EVENT', perEvent: 14, doc: true, hr: 'NEVER' },
  { code: 'MATERNITY', name: 'Nghỉ thai sản', maxPerYear: 0, kind: 'PER_EVENT', months: 6, doc: true, hr: 'ALWAYS' },
];

const STREETS = ['Láng Hạ', 'Trần Duy Hưng', 'Nguyễn Trãi', 'Lê Lợi', 'Hai Bà Trưng', 'Nguyễn Huệ', 'Bạch Đằng', 'Phan Chu Trinh', 'Cầu Giấy', 'Điện Biên Phủ'];

interface SeedEmployee {
  id: string;
  employee_code: string;
  full_name: string;
  work_email: string;
  phone: string;
  date_of_birth: string;
  address: string;
  department_id: string;
  position_id: string;
  manager_id: string | null;
  hire_date: string;
  status: string;
}

function slug(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z]+/g, '.')
    .replace(/^\.|\.$/g, '');
}

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Cộng tháng rồi lùi một ngày: ngày cuối của hợp đồng dài `months` tháng tính từ `start`. */
function lastDay(start: string, months: number): string {
  const d = new Date(`${start}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(d.getUTCDate() === day ? d.getUTCDate() - 1 : 0);
  return isoDate(d);
}
const nextDay = (d: string) => isoDate(new Date(Date.parse(d) + 86_400_000));

/**
 * Hợp đồng mẫu (UC1 spec 8.3.1), suy từ ngày vào làm: thử việc 2 tháng (thực tập: tập nghề 3 tháng) → xác định thời hạn 12 tháng →
 * 36 tháng → không xác định thời hạn. Không dùng faker để dữ liệu seed khác không đổi.
 */
function sampleContracts(e: { code: string; hireDate: string; intern: boolean; jobTitle: string; workplace: string }, today: string) {
  const steps: { type: string; prefix: string; months: number | null }[] = [
    e.intern ? { type: 'APPRENTICE', prefix: 'HĐTN', months: 3 } : { type: 'PROBATION', prefix: 'HĐTV', months: 2 },
    { type: 'FIXED_TERM', prefix: 'HĐLĐ1', months: 12 },
    { type: 'FIXED_TERM', prefix: 'HĐLĐ2', months: 36 },
    { type: 'INDEFINITE', prefix: 'HĐLĐ3', months: null },
  ];
  const out: Record<string, unknown>[] = [];
  let start = e.hireDate;
  for (const s of steps) {
    if (start > today) break;
    const endDate = s.months === null ? null : lastDay(start, s.months);
    out.push({
      type: s.type, number: `${s.prefix}-${e.code}/${start.slice(0, 4)}`, signedDate: start, startDate: start, endDate,
      jobTitle: e.jobTitle, workplace: e.workplace, workingTime: 'FULL_TIME',
    });
    if (!endDate) break;
    start = nextDay(endDate);
  }
  return out;
}

/** Thêm hợp đồng mẫu cho nhân viên seed (mã tới E02000, email @hr.local) đang làm việc mà chưa có hợp đồng nào. Trả số người được thêm. */
async function seedContracts(m: EntityManager): Promise<number> {
  const rows: { id: string; code: string; hire: string; pos: string; title: string; office: string | null }[] = await m.query(
    `SELECT e.id, e.employee_code AS code, to_char(e.hire_date, 'YYYY-MM-DD') AS hire, p.code AS pos, p.title, d.office
       FROM employee.employee e JOIN org.position p ON p.id = e.position_id JOIN org.department d ON d.id = e.department_id
      WHERE e.status <> 'TERMINATED' AND e.work_email LIKE '%@hr.local' AND e.employee_code <= $1
        AND NOT EXISTS (SELECT 1 FROM employee.profile_item i WHERE i.employee_id = e.id AND i.section = 'contracts')`,
    [`E${String(TOTAL_EMPLOYEES).padStart(5, '0')}`],
  );
  const today = isoDate(new Date());
  const items = rows.flatMap((e) =>
    sampleContracts({ code: e.code, hireDate: e.hire, intern: e.pos === 'INT', jobTitle: e.title, workplace: e.office ?? 'Hà Nội' }, today).map((c) => ({ id: e.id, c })),
  );
  for (let i = 0; i < items.length; i += 1000) {
    const b = items.slice(i, i + 1000);
    await m.query(
      `INSERT INTO employee.profile_item (employee_id, section, data) SELECT id, 'contracts', data FROM unnest($1::uuid[], $2::jsonb[]) AS t(id, data)`,
      [b.map((x) => x.id), b.map((x) => JSON.stringify(x.c))],
    );
  }
  return rows.length;
}

async function main() {
  const reset = process.argv.includes('--reset');
  faker.seed(2026);
  const cfg = loadConfig(process.env, { needsAuth: false }); // seed không xác thực token, chạy được bằng task của worker
  const crypto = new FieldCrypto(cfg.fieldEncryptionKey);
  await dataSource.initialize();

  const [{ count }] = await dataSource.query('SELECT count(*)::int AS count FROM employee.employee');
  // Database đã seed trước khi có hợp đồng mẫu: chỉ thêm hợp đồng, không đụng dữ liệu khác.
  if (count > 0 && process.argv.includes('--contracts')) {
    const n = await dataSource.transaction((m) => seedContracts(m));
    console.log(`Đã thêm hợp đồng mẫu cho ${n} nhân viên chưa có hợp đồng.`);
    await dataSource.destroy();
    return;
  }
  if (count > 0 && !reset) {
    console.log(`Đã có ${count} nhân viên, bỏ qua. Dùng "npm run seed -- --reset" để tạo lại.`);
    await dataSource.destroy();
    return;
  }

  await dataSource.transaction(async (m) => {
    if (reset) {
      // audit_log là append-only: trigger chặn DELETE và TRUNCATE (UC7 E10). Chỉ ở dev, chủ bảng tắt tạm trigger TRUNCATE
      // trong giao dịch này để làm lại dữ liệu mẫu; không chạy --reset trên staging.
      await m.query(`ALTER TABLE audit.audit_log DISABLE TRIGGER trg_audit_no_truncate`);
      await m.query(`TRUNCATE audit.audit_log, leave.leave_request_history, leave.leave_request_allocation, leave.approval_delegation, leave.leave_request, leave.leave_balance,
        leave.leave_type, iam.role_assignment, iam.user_account, employee.employee_sensitive, employee.employee,
        org.position, org.department RESTART IDENTITY CASCADE`);
      await m.query(`ALTER TABLE audit.audit_log ENABLE TRIGGER trg_audit_no_truncate`);
    }

    // ---- Phòng ban & chức danh ----
    const deptId = new Map<string, string>();
    for (const [code] of DEPARTMENTS) deptId.set(code, randomUUID());
    await m.query(
      `INSERT INTO org.department (id, code, name, office, parent_id, unit_type)
       SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::uuid[], $6::text[])`,
      [
        DEPARTMENTS.map(([c]) => deptId.get(c)),
        DEPARTMENTS.map(([c]) => c),
        DEPARTMENTS.map(([, n]) => n),
        DEPARTMENTS.map(([, , o]) => o),
        DEPARTMENTS.map(([, , , p]) => (p ? deptId.get(p) : null)),
        DEPARTMENTS.map(([, , , , t]) => t),
      ],
    );
    const posId = new Map<string, string>();
    for (const [code] of POSITIONS) posId.set(code, randomUUID());
    await m.query(
      `INSERT INTO org.position (id, code, title, level, is_system)
       SELECT *, code = 'CEO' FROM unnest($1::uuid[], $2::text[], $3::text[], $4::int[]) AS p(id, code, title, level)`,
      [POSITIONS.map(([c]) => posId.get(c)), POSITIONS.map(([c]) => c), POSITIONS.map(([, t]) => t), POSITIONS.map(([, , l]) => l)],
    );
    const baseSalary = new Map(POSITIONS.map(([c, , , s]) => [c, s]));

    // ---- Nhân viên: CEO → giám đốc khối / trưởng phòng → trưởng nhóm → nhân viên ----
    const employees: SeedEmployee[] = [];
    const positionOf = new Map<string, string>();
    const usedEmails = new Set<string>();
    const make = (dept: string, pos: string, managerId: string | null, email?: string, name?: string): SeedEmployee => {
      const n = employees.length + 1;
      const fullName = name ?? `${faker.person.lastName()} ${faker.person.firstName()}`;
      let workEmail = email ?? `${slug(fullName)}@hr.local`;
      if (usedEmails.has(workEmail)) workEmail = workEmail.replace('@', `${n}@`);
      usedEmails.add(workEmail);
      const phone = `09${faker.string.numeric(8)}`; // gọi faker theo đúng thứ tự cũ để dữ liệu seed ít thay đổi
      // Ngày vào làm sau ngày sinh ít nhất 18 năm (L-02, biên bản kiểm thử tuần 8).
      const dob = faker.date.birthdate({ min: 22, max: 58, mode: 'age' });
      const adult = new Date(dob);
      adult.setFullYear(adult.getFullYear() + 18);
      const hireFrom = adult > new Date('2015-01-01') ? adult : new Date('2015-01-01');
      const e: SeedEmployee = {
        id: randomUUID(),
        employee_code: `E${String(n).padStart(5, '0')}`,
        full_name: fullName,
        work_email: workEmail,
        phone,
        date_of_birth: isoDate(dob),
        address: `${faker.number.int({ min: 1, max: 300 })} ${faker.helpers.arrayElement(STREETS)}, ${DEPARTMENTS.find(([c]) => c === dept)![2]}`,
        department_id: deptId.get(dept)!,
        position_id: posId.get(pos)!,
        manager_id: managerId,
        hire_date: isoDate(faker.date.between({ from: hireFrom, to: '2026-09-30' })),
        status: faker.helpers.weightedArrayElement([
          { weight: 96, value: 'ACTIVE' },
          { weight: 3, value: 'ON_LEAVE' },
          { weight: 1, value: 'TERMINATED' },
        ]),
      };
      if (managerId === null || pos === 'HEAD' || pos === 'DIR' || pos === 'LEAD') e.status = 'ACTIVE';
      employees.push(e);
      positionOf.set(e.id, pos);
      return e;
    };

    // Trưởng theo loại đơn vị: Giám đốc trung tâm, Trưởng phòng, Trưởng nhóm (ADR-14).
    const HEAD_POSITION: Record<SeedUnitType, string> = { COMPANY: 'CEO', CENTER: 'DIR', DEPARTMENT: 'HEAD', TEAM: 'LEAD' };
    const ceo = make('HQ', 'CEO', null);
    const headOf = new Map<string, SeedEmployee>([['HQ', ceo]]);
    for (const [code, , , parent, type] of DEPARTMENTS) {
      if (!parent) continue;
      headOf.set(code, make(code, HEAD_POSITION[type], headOf.get(parent)!.id));
    }

    // Phó đơn vị (FR-2.9): 2 Phó Tổng Giám đốc, Phó Giám đốc ở các Trung tâm lớn, Phó phòng ở vài Phòng. Phó báo cáo trưởng đơn vị.
    const DEPUTIES: [string, string][] = [
      ['HQ', 'VP'], ['HQ', 'VP'], ['ENG', 'DDIR'], ['SAL', 'DDIR'], ['ENG-WEB', 'DHEAD'], ['SAL-N', 'DHEAD'], ['MKT', 'DHEAD'],
    ];
    const deputyRows = DEPUTIES.map(([code, pos]) => ({ code, e: make(code, pos, headOf.get(code)!.id) }));
    for (const d of deputyRows) d.e.status = 'ACTIVE';

    // Tài khoản demo đặt ở vị trí cố định để dễ thử phân quyền.
    const demoManager = make('ENG-WEB', 'LEAD', headOf.get('ENG-WEB')!.id, DEMO_ACCOUNTS.manager, 'Nguyễn Văn Quản');
    make('ENG-WEB', 'STAFF', demoManager.id, DEMO_ACCOUNTS.employee, 'Trần Thị Nhân');
    const demoHr = make('HR-CB', 'HRS', headOf.get('HR-CB')!.id, DEMO_ACCOUNTS.hr, 'Lê Thu Hằng');
    const demoAdmin = make('IT', 'SR', headOf.get('IT')!.id, DEMO_ACCOUNTS.admin, 'Phạm Minh Quân');

    // Trưởng nhóm: 8 mỗi phòng lá (trung tâm HR chỉ 1, vì HR chỉ ~15 người); trưởng của đơn vị Nhóm cũng nhận nhân viên.
    // Cùng các giám đốc, trưởng phòng → ≈150 quản lý như bảng Users & stakeholders tuần 5.
    const leafDepts = DEPARTMENTS.filter(([c, , , , t]) => t === 'DEPARTMENT' && !DEPARTMENTS.some(([, , , p]) => p === c)).map(([c]) => c);
    const leads: { weight: number; value: SeedEmployee }[] = [{ weight: 1, value: demoManager }];
    for (const [code, , , , type] of DEPARTMENTS) if (type === 'TEAM') leads.push({ weight: 2, value: headOf.get(code)! });
    for (const dept of leafDepts) {
      const isHr = dept.startsWith('HR');
      const count = isHr ? 1 : dept === 'ENG-WEB' ? 7 : 8;
      for (let i = 0; i < count; i++) {
        leads.push({ weight: isHr ? 0.25 : 1, value: make(dept, 'LEAD', headOf.get(dept)!.id) });
      }
    }

    // Nhân viên còn lại chia cho các trưởng nhóm (khối HR nhận ít hơn).
    const deptCode = new Map([...deptId].map(([c, id]) => [id, c]));
    while (employees.length < TOTAL_EMPLOYEES) {
      const lead = faker.helpers.weightedArrayElement(leads);
      const code = deptCode.get(lead.department_id)!;
      const pos = code.startsWith('HR')
        ? 'HRS'
        : faker.helpers.weightedArrayElement([
            { weight: 20, value: 'SR' },
            { weight: 45, value: 'STAFF' },
            { weight: 28, value: 'JR' },
            { weight: 7, value: 'INT' },
          ]);
      make(code, pos, lead.id);
    }

    // Trưởng phòng gắn với phòng ban (head_employee_id).
    for (const [code, head] of headOf) {
      await m.query('UPDATE org.department SET head_employee_id = $1 WHERE id = $2', [head.id, deptId.get(code)]);
    }
    for (const d of deputyRows) {
      await m.query('INSERT INTO org.department_deputy (department_id, employee_id) VALUES ($1, $2)', [deptId.get(d.code), d.e.id]);
    }

    // Insert theo thứ tự (quản lý trước nhân viên) vì manager_id có FK tự tham chiếu.
    const cols = Object.keys(employees[0]) as (keyof SeedEmployee)[];
    for (let i = 0; i < employees.length; i += 500) {
      const batch = employees.slice(i, i + 500);
      await m.query(
        `INSERT INTO employee.employee (${cols.join(', ')})
         SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::date[], $7::text[],
                              $8::uuid[], $9::uuid[], $10::uuid[], $11::date[], $12::text[])`,
        cols.map((c) => batch.map((e) => e[c])),
      );
    }
    // Quá trình công tác (UC2 FR-2.8): một dòng "Tuyển mới" cho mỗi người (người đã nghỉ: đã đóng).
    await m.query(`INSERT INTO employee.employment_assignment
        (employee_id, department_id, position_id, manager_id, effective_from, effective_to, reason, status, applied_at)
      SELECT id, department_id, position_id, manager_id, hire_date,
             CASE WHEN status = 'TERMINATED' THEN GREATEST(hire_date, current_date - 30) END,
             'HIRE', CASE WHEN status = 'TERMINATED' THEN 'CLOSED' ELSE 'ACTIVE' END, now()
        FROM employee.employee`);

    // ---- Trường nhạy cảm (mã hóa) ----
    const sens = employees.map((e) => {
      const base = baseSalary.get(positionOf.get(e.id)!)!;
      const salary = Math.round(base * faker.number.float({ min: 0.9, max: 1.4 }) * 100) * 10_000;
      return [
        e.id,
        crypto.encrypt(faker.string.numeric(12)),
        crypto.encrypt(faker.finance.accountNumber(12)),
        crypto.encrypt(String(salary)),
      ];
    });
    for (let i = 0; i < sens.length; i += 500) {
      const b = sens.slice(i, i + 500);
      await m.query(
        `INSERT INTO employee.employee_sensitive (employee_id, national_id_enc, bank_account_enc, salary_enc)
         SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[])`,
        [0, 1, 2, 3].map((k) => b.map((r) => r[k])),
      );
    }

    // ---- Hợp đồng (mục "Diện đối tượng") ----
    await seedContracts(m);

    // ---- Loại phép & số dư năm hiện tại ----
    const typeId = new Map<string, string>();
    for (const t of LEAVE_TYPES) {
      const [row] = await m.query(
        `INSERT INTO leave.leave_type (code, name, max_days_per_year, quota_kind, max_days_per_event, max_months_per_event,
           requires_event_date, requires_document, hr_approval, hr_approval_min_days)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         -- Migration LeaveRules đã tạo sẵn các loại phép mới trên database trống: cập nhật thay vì lỗi trùng mã.
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, max_days_per_year = EXCLUDED.max_days_per_year,
           quota_kind = EXCLUDED.quota_kind, max_days_per_event = EXCLUDED.max_days_per_event,
           max_months_per_event = EXCLUDED.max_months_per_event, requires_event_date = EXCLUDED.requires_event_date,
           requires_document = EXCLUDED.requires_document, hr_approval = EXCLUDED.hr_approval,
           hr_approval_min_days = EXCLUDED.hr_approval_min_days
         RETURNING id`,
        [t.code, t.name, t.maxPerYear, t.kind, t.perEvent ?? null, t.months ?? null, t.kind === 'PER_EVENT', t.doc, t.hr, t.hrMin ?? null],
      );
      typeId.set(t.code, row.id);
    }
    const year = new Date().getFullYear();
    const active = employees.filter((e) => e.status !== 'TERMINATED');
    // Phép năm theo cùng công thức với API (BR-01, UC3 13.2): tỉ lệ tháng làm việc, tháng lẻ, thâm niên tính ở 31/12.
    const holidays = new Set<string>(
      (await m.query(`SELECT to_char(holiday_date, 'YYYY-MM-DD') AS d FROM leave.holiday WHERE extract(year FROM holiday_date) = $1`, [year])).map(
        (h: { d: string }) => h.d,
      ),
    );
    const annual = active.map((e) =>
      annualEntitlement({
        year,
        hireDate: e.hire_date,
        terminationDate: null,
        baseDays: null,
        seniorityBonus: seniority(e.hire_date, `${year}-12-31`).annualLeaveBonus,
        holidays,
        unpaidDays: new Map(),
      }),
    );
    await m.query(
      `INSERT INTO leave.leave_balance (employee_id, leave_type_id, year, entitled, used)
       SELECT unnest($1::uuid[]), $2::uuid, $3::int, unnest($4::numeric[]), unnest($5::numeric[])`,
      [active.map((e) => e.id), typeId.get('ANNUAL'), year, annual, annual.map((a) => faker.number.int({ min: 0, max: Math.floor(Math.min(8, a)) }))],
    );
    await m.query(
      `INSERT INTO leave.leave_balance (employee_id, leave_type_id, year, entitled, used, source)
       SELECT unnest($1::uuid[]), $2::uuid, $3::int, 30, 0, 'DEFAULT'`,
      [active.map((e) => e.id), typeId.get('SICK'), year],
    );

    // ---- Tài khoản demo có role đặc biệt (HR, ADMIN). EMPLOYEE/MANAGER tự suy ra khi đăng nhập. ----
    for (const [email, empId, role] of [
      [DEMO_ACCOUNTS.hr, demoHr.id, 'HR'],
      [DEMO_ACCOUNTS.admin, demoAdmin.id, 'ADMIN'],
    ] as const) {
      const [acc] = await m.query('INSERT INTO iam.user_account (email, employee_id) VALUES ($1, $2) RETURNING id', [email, empId]);
      await m.query('INSERT INTO iam.role_assignment (user_id, role) VALUES ($1, $2)', [acc.id, role]);
    }
    // Các nhân viên thuộc khối HR khác cũng có role HR.
    const hrDeptIds = DEPARTMENTS.filter(([c]) => c.startsWith('HR')).map(([c]) => deptId.get(c));
    const hrStaff = employees.filter((e) => hrDeptIds.includes(e.department_id) && e.id !== demoHr.id);
    for (const e of hrStaff) {
      const [acc] = await m.query('INSERT INTO iam.user_account (email, employee_id) VALUES ($1, $2) RETURNING id', [e.work_email, e.id]);
      await m.query("INSERT INTO iam.role_assignment (user_id, role) VALUES ($1, 'HR')", [acc.id]);
    }

    const managers = new Set(employees.map((e) => e.manager_id).filter(Boolean)).size;
    console.log(
      `Seed xong: ${DEPARTMENTS.length} đơn vị, ${POSITIONS.length} chức danh, ${employees.length} nhân viên ` +
        `(${managers} quản lý, ${hrStaff.length + 1} HR), ${OFFICES.length} văn phòng.`,
    );
  });
  await dataSource.destroy();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
