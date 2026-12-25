#!/usr/bin/env node
/**
 * Đo NFR-2.4 (M15 tuần 13): tra cứu audit qua API như người dùng thật, mỗi truy vấn N lần (mặc định 100), in p50, p95, max.
 * Chạy sau `scripts/seed-audit-volume.sql`. Không cần gói ngoài (Node >= 20).
 *
 *   DATABASE_URL=postgresql://hr:hr@localhost:5432/hr BASE_URL=http://localhost:3000/api/v1 \
 *   TOKEN_HR=<token HR> TOKEN_ADMIN=<token chỉ ADMIN> node backend/scripts/measure-audit-volume.mjs
 *
 * Local chạy API với AUTH_MODE=dev thì token là `dev:hr@hr.local`, `dev:admin@hr.local` (mặc định).
 * "Lần đầu" là lần gọi đầu tiên (cache của Postgres, hệ điều hành còn lạnh nếu vừa khởi động lại); p50, p95, max tính trên N lần
 * sau 3 lần khởi động. Đối tượng, người thực hiện, khoảng thời gian lấy ngẫu nhiên (có seed) từ chính dữ liệu audit, qua `psql`.
 */
import { execFileSync } from 'node:child_process';

const env = process.env;
const BASE = (env.BASE_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');
const DB = env.DATABASE_URL ?? 'postgresql://hr:hr@localhost:5432/hr';
const N = Number(env.N ?? 100);
const TOKEN_HR = env.TOKEN_HR ?? 'dev:hr@hr.local';
const TOKEN_ADMIN = env.TOKEN_ADMIN ?? 'dev:admin@hr.local';

const sql = (q) => execFileSync('psql', [DB, '-Atc', q], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);

// Lấy mẫu ngẫu nhiên lặp lại được.
let seed = 20261204;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (xs) => xs[Math.floor(rand() * xs.length)];

const employees = sql(`SELECT entity_id FROM audit.audit_log WHERE entity_type = 'employee' GROUP BY 1 ORDER BY 1`);
const leaves = sql(`SELECT entity_id FROM audit.audit_log TABLESAMPLE SYSTEM (1) WHERE entity_type = 'leave_request' GROUP BY 1 ORDER BY 1 LIMIT 5000`);
const hrActors = sql(`SELECT ua.employee_id FROM iam.user_account ua JOIN iam.role_assignment r ON r.user_id = ua.id WHERE r.role = 'HR' ORDER BY 1`);
const [minAt, maxAt] = sql(`SELECT extract(epoch FROM min(at))::bigint, extract(epoch FROM max(at))::bigint FROM audit.audit_log`)[0]
  .split('|')
  .map(Number);
const total = sql('SELECT count(*) FROM audit.audit_log')[0];

const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const window = (days) => {
  const start = minAt + Math.floor(rand() * (maxAt - minAt - days * 86400));
  return { from: day(start), to: day(start + (days - 1) * 86400) };
};

const CASES = [
  { name: 'Theo đối tượng: một nhân viên', token: TOKEN_HR, params: () => ({ entity: 'employee', entityId: pick(employees) }) },
  { name: 'Theo đối tượng: một đơn nghỉ', token: TOKEN_HR, params: () => ({ entity: 'leave_request', entityId: pick(leaves) }) },
  { name: 'Theo người thực hiện (HR)', token: TOKEN_HR, params: () => ({ actor: pick(hrActors) }) },
  { name: 'Người thực hiện + 1 tháng', token: TOKEN_HR, params: () => ({ actor: pick(hrActors), ...window(30) }) },
  { name: 'Khoảng thời gian 1 tháng (HR)', token: TOKEN_HR, params: () => window(30) },
  { name: 'Khoảng thời gian 1 năm (HR)', token: TOKEN_HR, params: () => window(366) },
  { name: 'Khoảng thời gian 1 năm (chỉ ADMIN, ẩn audit nghỉ phép)', token: TOKEN_ADMIN, params: () => window(366) },
  { name: '1 tháng + hành động LEAVE_APPROVE', token: TOKEN_HR, params: () => ({ ...window(30), action: 'LEAVE_APPROVE' }) },
];

const pct = (xs, p) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)];

console.log(`Audit: ${total} bản ghi, ${day(minAt)} → ${day(maxAt)}. API ${BASE}, mỗi truy vấn ${N} lần (sau 3 lần khởi động).\n`);
console.log('| Truy vấn | Lần đầu (ms) | p50 (ms) | p95 (ms) | max (ms) | total trung bình | Đạt (p95 < 1000 ms) |');
console.log('|---|---|---|---|---|---|---|');
for (const c of CASES) {
  const ms = [];
  let totals = 0;
  let first = 0;
  for (let i = 0; i < N + 3; i++) {
    const qs = new URLSearchParams({ ...c.params(), page: '1', size: '20' });
    const t0 = performance.now();
    const res = await fetch(`${BASE}/audit-logs?${qs}`, { headers: { Authorization: `Bearer ${c.token}` } });
    const body = await res.json();
    const t = performance.now() - t0;
    if (res.status !== 200) throw new Error(`${c.name}: HTTP ${res.status} ${JSON.stringify(body).slice(0, 200)}`);
    if (i === 0) first = t;
    if (i >= 3) { ms.push(t); totals += body.total; }
  }
  const p95 = pct(ms, 95);
  console.log(`| ${c.name} | ${first.toFixed(0)} | ${pct(ms, 50).toFixed(0)} | ${p95.toFixed(0)} | ${Math.max(...ms).toFixed(0)} | ${Math.round(totals / N)} | ${p95 < 1000 ? 'Đạt' : '**Không đạt**'} |`);
}
