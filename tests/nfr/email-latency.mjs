// Đo NFR-1.4: thời gian từ lúc API trả kết quả (đơn đổi trạng thái) tới lúc email vào hộp thư Mailpit.
// Chạy với docker compose local: node tests/nfr/email-latency.mjs [số vòng, mặc định 20] [burst, mặc định 50]
// Pha 1 (tuần tự): mỗi vòng nhân viên tạo 1 đơn (email tới quản lý), quản lý duyệt (email tới nhân viên); đo từng email.
// Pha 2 (dồn dập, tùy chọn): tạo liền N đơn song song của cùng một nhân viên, đo thời điểm từng email tới so với lúc gửi request.
const API = process.env.BASE_URL || 'http://localhost:3000/api/v1';
const TOKEN_URL = process.env.TOKEN_URL || 'http://localhost:8080/realms/hr/protocol/openid-connect/token';
const MAILPIT = process.env.MAILPIT_URL || 'http://localhost:8025';
const ROUNDS = Number(process.argv[2] || 20);
const BURST = Number(process.argv[3] || 0); // 0 = bỏ pha dồn dập

async function token(username) {
  const body = new URLSearchParams({ client_id: 'hr-api-test', grant_type: 'password', username, password: 'Passw0rd!' });
  const r = await fetch(TOKEN_URL, { method: 'POST', body });
  if (!r.ok) throw new Error(`token ${username}: ${r.status}`);
  return (await r.json()).access_token;
}
const h = (t, extra = {}) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...extra });
async function mailCount() {
  const r = await fetch(`${MAILPIT}/api/v1/messages?limit=1`);
  return (await r.json()).total;
}
async function mails(limit) {
  const r = await fetch(`${MAILPIT}/api/v1/messages?limit=${limit}`);
  return (await r.json()).messages;
}
async function waitForCount(target, timeoutMs = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if ((await mailCount()) >= target) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}
const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
function workdays(n, offsetDays) {
  const out = [];
  const d = new Date(Date.UTC(2027, 5, 1) + offsetDays * 86400000);
  while (out.length < n) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
const run = Date.now();

const emp = await token('employee');
const mgr = await token('manager');
await fetch(`${MAILPIT}/api/v1/messages`, { method: 'DELETE' });

// Pha 1
const seq = [];
const days = workdays(ROUNDS + BURST, Number(process.env.DAY_OFFSET || 0));
for (let i = 0; i < ROUNDS; i++) {
  let before = await mailCount();
  const c = await fetch(`${API}/leave-requests`, {
    method: 'POST',
    headers: h(emp, { 'Idempotency-Key': `nfr14-${run}-${i}` }),
    body: JSON.stringify({ leaveType: 'UNPAID', startDate: days[i], endDate: days[i], reason: 'NFR-1.4 đo email' }),
  });
  const tCreate = Date.now();
  if (c.status !== 201) throw new Error(`create ${c.status} ${await c.text()}`);
  const created = await c.json();
  if (!(await waitForCount(before + 1))) throw new Error('không thấy email sau khi tạo đơn');
  seq.push({ step: 'LeaveRequested→quản lý', ms: Date.now() - tCreate });

  before = await mailCount();
  const a = await fetch(`${API}/leave-requests/${created.id}/approve`, {
    method: 'POST',
    headers: h(mgr),
    body: JSON.stringify({ version: created.version }),
  });
  const tApprove = Date.now();
  if (a.status !== 200) throw new Error(`approve ${a.status} ${await a.text()}`);
  if (!(await waitForCount(before + 1))) throw new Error('không thấy email sau khi duyệt');
  seq.push({ step: 'LeaveApproved→nhân viên', ms: Date.now() - tApprove });
}

// Pha 2
let burst = null;
if (BURST > 0) {
await fetch(`${MAILPIT}/api/v1/messages`, { method: 'DELETE' });
const tBurst = Date.now();
const res = await Promise.all(
  days.slice(ROUNDS, ROUNDS + BURST).map((day, i) =>
    fetch(`${API}/leave-requests`, {
      method: 'POST',
      headers: h(emp, { 'Idempotency-Key': `nfr14b-${run}-${i}` }),
      body: JSON.stringify({ leaveType: 'UNPAID', startDate: day, endDate: day, reason: 'NFR-1.4 burst' }),
    }).then((r) => r.status),
  ),
);
const ok = res.filter((s) => s === 201).length;
await waitForCount(ok, 180000);
const burstMs = (await mails(BURST * 2)).map((m) => new Date(m.Created).getTime() - tBurst);
burst = { sent: BURST, created201: ok, statuses: res, mails: burstMs.length, p50: pct(burstMs, 50), p95: pct(burstMs, 95), max: Math.max(...burstMs) };
}

const all = seq.map((x) => x.ms);
console.log(JSON.stringify({
  measuredAt: new Date().toISOString(),
  sequential: { n: all.length, p50: pct(all, 50), p95: pct(all, 95), max: Math.max(...all) },
  byStep: Object.fromEntries(['LeaveRequested→quản lý', 'LeaveApproved→nhân viên'].map((s) => {
    const v = seq.filter((x) => x.step === s).map((x) => x.ms);
    return [s, { n: v.length, p50: pct(v, 50), p95: pct(v, 95), max: Math.max(...v) }];
  })),
  burst,
}, null, 2));
