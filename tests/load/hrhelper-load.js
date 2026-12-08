import http from 'k6/http';
import { check, group } from 'k6';
import { Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000/api/v1';
const TOKEN_URL =
  __ENV.OIDC_TOKEN_URL ||
  __ENV.KEYCLOAK_TOKEN_URL ||
  'http://localhost:8080/realms/hr/protocol/openid-connect/token';
const CLIENT_ID = __ENV.OIDC_CLIENT_ID || 'hr-api-test';
const PASSWORD = __ENV.TEST_PASSWORD || 'Passw0rd!';
const PROFILE = __ENV.LOAD_PROFILE || 'nfr'; // smoke | nfr | spike | stage_c

const readLatency = new Trend('nfr_1_1_read_ms', true);     // NFR-1.1: p95 < 300 ms, p99 < 1000 ms
const writeLatency = new Trend('nfr_1_2_write_ms', true);   // NFR-1.2: p95 < 500 ms, p99 < 1500 ms
const searchLatency = new Trend('nfr_1_3_search_ms', true); // NFR-1.3: p95 < 1000 ms
const auditLatency = new Trend('nfr_2_4_audit_ms', true);   // NFR-2.4: p95 < 1000 ms

const SCENARIOS = {
  smoke: {
    executor: 'constant-arrival-rate',
    rate: 10,
    timeUnit: '1s',
    duration: '30s',
    preAllocatedVUs: 20,
    maxVUs: 50,
  },
  nfr: {
    executor: 'ramping-arrival-rate',
    startRate: 10,
    timeUnit: '1s',
    preAllocatedVUs: 100,
    maxVUs: 500,
    stages: [
      { target: 50, duration: '1m' },
      { target: 50, duration: '15m' },
      { target: 0, duration: '30s' },
    ],
  },
  stage_c: {
    executor: 'ramping-arrival-rate',
    startRate: 10,
    timeUnit: '1s',
    preAllocatedVUs: 150,
    maxVUs: 600,
    stages: [
      { target: 10, duration: '2m' },
      { target: 50, duration: '2m' },
      { target: 100, duration: '2m' },
      { target: 250, duration: '2m' },
      { target: 0, duration: '15s' },
    ],
  },
  spike: {
    executor: 'ramping-arrival-rate',
    startRate: 10,
    timeUnit: '1s',
    preAllocatedVUs: 150,
    maxVUs: 500,
    stages: [
      { target: 50, duration: '30s' },
      { target: 250, duration: '1m' },
      { target: 50, duration: '30s' },
      { target: 0, duration: '15s' },
    ],
  },
};

export const options = {
  scenarios: {
    hr_workload: SCENARIOS[PROFILE] || SCENARIOS.nfr,
  },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    nfr_1_1_read_ms: ['p(95)<300', 'p(99)<1000'],
    nfr_1_2_write_ms: ['p(95)<500', 'p(99)<1500'],
    nfr_1_3_search_ms: ['p(95)<1000'],
    nfr_2_4_audit_ms: ['p(95)<1000'],
  },
};

function requestToken(formBody, label) {
  const res = http.post(TOKEN_URL, formBody, { tags: { name: 'oidc_token' } });
  if (res.status !== 200) {
    throw new Error(`Token error (${label}): HTTP ${res.status} - ${res.body}`);
  }
  return {
    accessToken: res.json('access_token'),
    refreshToken: res.json('refresh_token') || (formBody && formBody.refresh_token) || null,
    expiresIn: Number(res.json('expires_in') || 900),
  };
}

function fetchInitialBundle(roleKey, username) {
  const presetAccess = __ENV[`ACCESS_TOKEN_${roleKey}`];
  const presetRefresh = __ENV[`REFRESH_TOKEN_${roleKey}`];
  if (presetAccess) {
    return {
      accessToken: presetAccess,
      refreshToken: presetRefresh || null,
      expiresIn: 900,
    };
  }
  if (presetRefresh) {
    return requestToken(
      { client_id: CLIENT_ID, grant_type: 'refresh_token', refresh_token: presetRefresh },
      `${username}:refresh`,
    );
  }
  return requestToken(
    { client_id: CLIENT_ID, grant_type: 'password', username, password: PASSWORD },
    `${username}:password`,
  );
}

export function setup() {
  const health = http.get(`${BASE_URL}/health`);
  check(health, { 'API health 200': (r) => r.status === 200 });

  const empUser = __ENV.TEST_USER_EMPLOYEE || 'employee';
  const mgrUser = __ENV.TEST_USER_MANAGER || 'manager';
  const hrUser = __ENV.TEST_USER_HR || 'hr';

  const hrBundle = fetchInitialBundle('HR', hrUser);
  const apiHolidays = fetchHolidayDates(hrBundle.accessToken);

  return {
    employee: fetchInitialBundle('EMPLOYEE', empUser),
    manager: fetchInitialBundle('MANAGER', mgrUser),
    hr: hrBundle,
    validWorkdays: buildValidWorkdays(apiHolidays),
    fetchedAt: Date.now(),
  };
}

let vuState = null;

function getTokens(initialData) {
  if (!vuState) {
    const staggerMs = ((__VU * 17) % 180) * 1000;
    const ttlSec = Math.min(
      initialData.employee.expiresIn,
      initialData.manager.expiresIn,
      initialData.hr.expiresIn,
    );
    const refreshAfterMs = Math.max(60 * 1000, (ttlSec - 90) * 1000 - staggerMs);
    vuState = {
      employee: { ...initialData.employee },
      manager: { ...initialData.manager },
      hr: { ...initialData.hr },
      fetchedAt: initialData.fetchedAt,
      refreshAfterMs,
    };
  }

  if (Date.now() - vuState.fetchedAt > vuState.refreshAfterMs) {
    vuState.fetchedAt = Date.now();
    for (const role of ['employee', 'manager', 'hr']) {
      const cur = vuState[role];
      if (cur.refreshToken) {
        try {
          const next = requestToken(
            { client_id: CLIENT_ID, grant_type: 'refresh_token', refresh_token: cur.refreshToken },
            `${role}:refresh`,
          );
          vuState[role] = {
            accessToken: next.accessToken,
            refreshToken: next.refreshToken || cur.refreshToken,
            expiresIn: next.expiresIn,
          };
        } catch (_) {
          // Giữ token hiện tại nếu chưa hết hạn cứng
        }
      }
    }
  }

  return {
    employee: vuState.employee.accessToken,
    manager: vuState.manager.accessToken,
    hr: vuState.hr.accessToken,
  };
}

function authHeaders(token, extra = {}) {
  return {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...extra,
    },
  };
}

// Danh sách ngày lễ dự phòng (cần cập nhật hằng năm nếu API /holidays không trả dữ liệu)
const FALLBACK_HOLIDAYS = [
  '2026-01-01', '2026-01-02',
  '2026-02-14', '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-21', '2026-02-22',
  '2026-04-26', '2026-04-27', '2026-04-30', '2026-05-01',
  '2026-09-01', '2026-09-02', '2026-09-03',
  '2027-01-01',
  '2027-02-04', '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11',
  '2027-04-16', '2027-04-30', '2027-05-01', '2027-05-03', '2027-09-02',
];

function buildValidWorkdays(extraHolidays = []) {
  const holidays = new Set([...FALLBACK_HOLIDAYS, ...extraHolidays]);
  const days = [];
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 30);
  for (let i = 0; i < 365; i++) {
    const d = new Date(start + i * 86400000);
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    if (holidays.has(iso)) continue;
    days.push(iso);
  }
  return days;
}

const DEFAULT_WORKDAYS = buildValidWorkdays();

// Lịch lễ, nghỉ bù lấy từ API (GET /leave-holidays?year=, trả mảng { date, name, kind }).
// Dải ngày đặt đơn kéo dài 365 ngày nên có thể sang năm sau: lấy cả hai năm.
function fetchHolidayDates(token) {
  const now = new Date();
  const firstYear = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 30)).getUTCFullYear();
  const dates = [];
  for (const year of [firstYear, firstYear + 1]) {
    try {
      const res = http.get(`${BASE_URL}/leave-holidays?year=${year}`, {
        ...authHeaders(token),
        tags: { name: 'GET /leave-holidays' },
      });
      if (res.status !== 200) {
        console.warn(`Không lấy được lịch lễ năm ${year} (HTTP ${res.status}), dùng danh sách dự phòng FALLBACK_HOLIDAYS`);
        continue;
      }
      const body = res.json();
      const list = Array.isArray(body) ? body : [];
      for (const item of list) {
        const d = typeof item === 'string' ? item : item && item.date;
        if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) dates.push(d.slice(0, 10));
      }
    } catch (e) {
      console.warn(`Lỗi khi lấy lịch lễ năm ${year}: ${e}; dùng danh sách dự phòng FALLBACK_HOLIDAYS`);
    }
  }
  return dates;
}

function pickWorkday(workdays, vuId, iter, roleIdx) {
  const list = workdays && workdays.length >= 3 ? workdays : DEFAULT_WORKDAYS;
  const third = Math.floor(list.length / 3);
  let stride = 47;
  while (third % stride === 0) stride += 2;
  const offset = ((vuId - 1) * stride + iter) % third;
  return list[roleIdx * third + offset];
}

export default function (initialData) {
  const tokens = getTokens(initialData);
  const userPool = [tokens.employee, tokens.manager, tokens.hr];
  const roleIdx = (__VU + __ITER) % userPool.length;
  const activeToken = userPool[roleIdx];
  const roll = Math.random();

  if (roll < 0.70) {
    group('NFR-1.1 Read APIs', () => {
      const pick = Math.random();
      let res;
      if (pick < 0.25) {
        res = http.get(`${BASE_URL}/me`, { ...authHeaders(activeToken), tags: { name: 'GET /me' } });
      } else if (pick < 0.50) {
        res = http.get(`${BASE_URL}/employees?size=20`, { ...authHeaders(activeToken), tags: { name: 'GET /employees' } });
      } else if (pick < 0.70) {
        res = http.get(`${BASE_URL}/leave-balances/me`, { ...authHeaders(activeToken), tags: { name: 'GET /leave-balances/me' } });
      } else if (pick < 0.85) {
        res = http.get(`${BASE_URL}/leave-requests/pending-approval`, { ...authHeaders(tokens.manager), tags: { name: 'GET /leave-requests/pending-approval' } });
      } else {
        res = http.get(`${BASE_URL}/leave-requests/me?size=20`, { ...authHeaders(activeToken), tags: { name: 'GET /leave-requests/me' } });
      }
      readLatency.add(res.timings.duration);
      check(res, { 'read status 200': (r) => r.status === 200 });
    });
  } else if (roll < 0.82) {
    group('NFR-1.3 Search API', () => {
      const keywords = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ'];
      const q = encodeURIComponent(keywords[(__VU + __ITER) % keywords.length]);
      const res = http.get(`${BASE_URL}/employees?q=${q}&size=20`, {
        ...authHeaders(activeToken),
        tags: { name: 'GET /employees?q=' },
      });
      searchLatency.add(res.timings.duration);
      check(res, { 'search status 200': (r) => r.status === 200 });
    });
  } else if (roll < 0.90) {
    group('NFR-2.4 Audit Query', () => {
      const res = http.get(`${BASE_URL}/audit-logs?size=20`, {
        ...authHeaders(tokens.hr),
        tags: { name: 'GET /audit-logs' },
      });
      auditLatency.add(res.timings.duration);
      check(res, { 'audit status 200': (r) => r.status === 200 });
    });
  } else {
    group('NFR-1.2 Leave Create & Cancel', () => {
      const day = pickWorkday(initialData.validWorkdays, __VU, __ITER, roleIdx);
      const idemKey = `k6-${__VU}-${__ITER}-${Date.now()}`;
      const createRes = http.post(
        `${BASE_URL}/leave-requests`,
        JSON.stringify({ leaveType: 'UNPAID', startDate: day, endDate: day, reason: 'k6 load test' }),
        { ...authHeaders(activeToken, { 'Idempotency-Key': idemKey }), tags: { name: 'POST /leave-requests' } },
      );
      writeLatency.add(createRes.timings.duration);
      const createdOk = check(createRes, { 'create leave 201': (r) => r.status === 201 });

      if (createdOk) {
        const created = createRes.json();
        const cancelRes = http.post(
          `${BASE_URL}/leave-requests/${created.id}/cancel`,
          JSON.stringify({ version: created.version }),
          { ...authHeaders(activeToken), tags: { name: 'POST /leave-requests/:id/cancel' } },
        );
        writeLatency.add(cancelRes.timings.duration);
        check(cancelRes, { 'cancel leave 200': (r) => r.status === 200 });
      }
    });
  }
}
