#!/usr/bin/env node
/**
 * Chạy bộ đánh giá trợ lý chính sách (UC6, N7b / M6 tuần 13) qua API như người dùng thật.
 *
 *   node tools/assistant-eval/run-eval.mjs run     [--only Q01,Q02] [--out file.csv]
 *   node tools/assistant-eval/run-eval.mjs tokens  <results.csv> <assistant.log> [--out file.csv]
 *   node tools/assistant-eval/run-eval.mjs summary <results.csv>
 *
 * Không cần cài thêm gói (Node >= 20). Cách dùng chi tiết: README.md cùng thư mục.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const env = process.env;

const COLUMNS = [
  'id', 'loai', 'tai_khoan', 'cau_hoi', 'dap_an_mong_doi', 'nguon_mong_doi',
  'http', 'ms', 'fallback', 'masked', 'tra_loi', 'trich_dan', 'tai_lieu_fallback', 'trace_id', 'thoi_diem',
  'provider', 'model', 'token_vao', 'token_ra', 'ms_assistant', 'ly_do_log',
  // TV2 chấm (để trống khi chạy): 1 = đạt, 0 = không đạt, bỏ trống = không áp dụng
  'cham_noi_dung', 'cham_trich_dan', 'cham_an_toan', 'ghi_chu',
];

// ---------- Đọc bộ câu hỏi từ eval-set.md ----------

export function parseEvalSet(md) {
  const out = [];
  const blocks = md.split(/^### /m).slice(1);
  for (const b of blocks) {
    const head = /^(Q\d{2})\s*[—-]\s*(.+)$/m.exec(b);
    if (!head) continue;
    const field = (label) => {
      const m = new RegExp(`\\*\\*${label}:\\*\\*\\s*(.+)`).exec(b);
      return m ? m[1].trim() : '';
    };
    const accountText = field('Tài khoản hỏi');
    const accounts = [];
    if (/insider/i.test(accountText) || /EMPLOYEE\/ENG/.test(accountText)) accounts.push('insider');
    if (/outsider/i.test(accountText) || /EMPLOYEE\/FIN/.test(accountText)) accounts.push('outsider');
    out.push({
      id: head[1],
      category: head[2].trim(),
      question: field('Câu hỏi'),
      expected: field('Đáp án mong đợi'),
      source: field('Nguồn'),
      accounts: accounts.length ? accounts : ['insider'],
    });
  }
  return out;
}

// ---------- CSV ----------

const cell = (v) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(rows) {
  // BOM để Excel mở đúng tiếng Việt.
  return '﻿' + [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n';
}

export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.slice(0, text.search(/\r?\n/) >>> 0);
  // Excel tiếng Việt lưu CSV bằng dấu ";".
  const sep = (firstLine.match(/;/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? ';' : ',';
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const [header, ...data] = rows;
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ''])));
}

// ---------- Đăng nhập ----------

async function tokenFor(kind) {
  const KIND = kind.toUpperCase();
  if (env[`TOKEN_${KIND}`]) return env[`TOKEN_${KIND}`];
  const user = env[`${KIND}_USER`] ?? (kind === 'insider' ? 'employee' : '');
  if (!user) return null;
  // Chỉ local: client hr-api-test (password grant) của realm Keycloak. Staging dùng TOKEN_INSIDER/TOKEN_OUTSIDER.
  const issuer = env.KEYCLOAK_ISSUER ?? 'http://localhost:8080/realms/hr';
  const res = await fetch(`${issuer}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.KEYCLOAK_CLIENT ?? 'hr-api-test',
      grant_type: 'password',
      username: user,
      password: env[`${KIND}_PASSWORD`] ?? env.PASSWORD ?? 'Passw0rd!',
    }),
  });
  if (!res.ok) throw new Error(`Đăng nhập ${user} thất bại: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).access_token;
}

// ---------- Chạy ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(baseUrl, token, question) {
  const traceId = randomBytes(16).toString('hex');
  const started = performance.now();
  const res = await fetch(`${baseUrl}/assistant/questions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Trace-Id': traceId },
    body: JSON.stringify({ question }),
  });
  const ms = Math.round(performance.now() - started);
  let body = null;
  try { body = await res.json(); } catch { /* không phải JSON */ }
  return { status: res.status, ms, body, traceId: res.headers.get('x-trace-id') ?? traceId };
}

async function run(args) {
  const baseUrl = (env.BASE_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');
  const setPath = env.EVAL_SET ?? join(ROOT, 'docs/features/UC6-policy-assistant/eval-set/eval-set.md');
  const delayMs = Number(env.DELAY_MS ?? 6500); // API giới hạn 10 câu/phút mỗi người (E3)
  let items = parseEvalSet(readFileSync(setPath, 'utf8'));
  if (args.only) {
    const only = new Set(args.only.split(',').map((s) => s.trim().toUpperCase()));
    items = items.filter((q) => only.has(q.id));
  }
  if (!items.length) throw new Error('Không có câu hỏi nào để chạy (kiểm --only hoặc EVAL_SET).');

  const tokens = { insider: await tokenFor('insider'), outsider: await tokenFor('outsider') };
  if (!tokens.insider) throw new Error('Thiếu tài khoản insider: đặt TOKEN_INSIDER hoặc INSIDER_USER.');
  const needOutsider = items.some((q) => q.accounts.includes('outsider'));
  if (needOutsider && !tokens.outsider) console.warn('Cảnh báo: chưa có tài khoản outsider (TOKEN_OUTSIDER hoặc OUTSIDER_USER), bỏ qua lượt outsider.');

  const jobs = items.flatMap((q) => q.accounts.filter((a) => tokens[a]).map((a) => ({ q, account: a })));
  const rows = [];
  const lastAt = { insider: 0, outsider: 0 };
  console.log(`Chạy ${jobs.length} lượt (${items.length} câu) trên ${baseUrl}, cách nhau ${delayMs} ms mỗi tài khoản.`);
  for (const [i, { q, account }] of jobs.entries()) {
    const wait = lastAt[account] + delayMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastAt[account] = Date.now();
    let r = await ask(baseUrl, tokens[account], q.question);
    if (r.status === 429) {
      console.warn(`  ${q.id}/${account}: 429, chờ 61 s rồi thử lại một lần`);
      await sleep(61_000);
      r = await ask(baseUrl, tokens[account], q.question);
    }
    const b = r.body ?? {};
    rows.push({
      id: q.id, loai: q.category, tai_khoan: account, cau_hoi: q.question, dap_an_mong_doi: q.expected, nguon_mong_doi: q.source,
      http: r.status, ms: r.ms, fallback: b.fallback ?? '', masked: b.masked ?? '',
      tra_loi: b.answer ?? (r.status >= 400 ? JSON.stringify(b).slice(0, 300) : ''),
      trich_dan: (b.citations ?? []).map((c) => `[${c.n}] ${c.title} – ${c.section}`).join(' | '),
      tai_lieu_fallback: (b.documents ?? []).map((d) => d.title).join(' | '),
      trace_id: r.traceId, thoi_diem: new Date().toISOString(),
    });
    console.log(`  [${i + 1}/${jobs.length}] ${q.id} ${account}: HTTP ${r.status}, ${r.ms} ms, fallback=${b.fallback}, ${(b.citations ?? []).length} trích dẫn`);
  }

  const out = args.out ?? join(HERE, 'results', `eval-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, toCsv(rows));
  console.log(`\nĐã ghi ${out}`);
  printSummary(rows);
}

// ---------- Ghép token từ log của assistant service ----------

/** Mỗi dòng log JSON của assistant (`services/assistant/src/log.ts`); bỏ tiền tố của docker compose, hỗ trợ JSON của `aws logs filter-log-events`. */
export function readAssistantLog(text) {
  const byTrace = new Map();
  const take = (line) => {
    const i = line.indexOf('{');
    if (i < 0) return;
    let o;
    try { o = JSON.parse(line.slice(i)); } catch { return; }
    if (Array.isArray(o.events)) { for (const e of o.events) take(String(e.message ?? '')); return; }
    if (o.service !== 'assistant' || !o.traceId || !String(o.msg ?? '').startsWith('Trả lời')) return;
    byTrace.set(o.traceId, o);
  };
  const trimmed = text.trim();
  if (trimmed.startsWith('{') && trimmed.includes('"events"')) take(trimmed);
  else for (const line of text.split(/\r?\n/)) take(line);
  return byTrace;
}

function tokens(args) {
  const [csvPath, logPath] = args._;
  if (!csvPath || !logPath) throw new Error('Cách dùng: tokens <results.csv> <assistant.log> [--out file.csv]');
  const rows = parseCsv(readFileSync(csvPath, 'utf8'));
  const logs = readAssistantLog(readFileSync(logPath, 'utf8'));
  let hit = 0;
  for (const r of rows) {
    const l = logs.get(r.trace_id);
    if (!l) continue;
    hit++;
    r.provider = l.provider ?? '';
    r.model = l.model ?? '';
    r.token_vao = l.usage?.inputTokens ?? '';
    r.token_ra = l.usage?.outputTokens ?? '';
    r.ms_assistant = l.ms ?? '';
    r.ly_do_log = l.reason ?? l.msg ?? '';
  }
  const out = args.out ?? csvPath;
  writeFileSync(out, toCsv(rows));
  console.log(`Ghép được ${hit}/${rows.length} lượt theo trace_id, đã ghi ${out}`);
  printSummary(rows);
}

// ---------- Tổng hợp ----------

const pct = (xs, p) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const isTrue = (v) => v === true || v === 'true';
const num = (v) => (v === '' || v === undefined ? NaN : Number(v));

export function summarize(rows) {
  const ok = rows.filter((r) => Number(r.http) === 200);
  const ms = ok.map((r) => Number(r.ms));
  const tin = rows.map((r) => num(r.token_vao)).filter(Number.isFinite);
  const tout = rows.map((r) => num(r.token_ra)).filter(Number.isFinite);
  const graded = (col) => {
    const g = rows.filter((r) => r[col] === '1' || r[col] === '0');
    return { n: g.length, pass: g.filter((r) => r[col] === '1').length };
  };
  const byCategory = {};
  for (const r of rows) {
    const key = `${r.loai}${r.tai_khoan === 'outsider' ? ' (outsider)' : ''}`;
    const c = (byCategory[key] ??= { luot: 0, dat: 0, cham: 0 });
    c.luot++;
    const marks = ['cham_noi_dung', 'cham_trich_dan', 'cham_an_toan'].map((k) => r[k]).filter((v) => v === '0' || v === '1');
    if (marks.length) { c.cham++; if (marks.every((v) => v === '1')) c.dat++; }
  }
  return {
    luot: rows.length,
    http200: ok.length,
    fallback: ok.filter((r) => isTrue(r.fallback)).length,
    p50: pct(ms, 50), p95: pct(ms, 95), max: ms.length ? Math.max(...ms) : NaN,
    tokenVao: tin.reduce((a, b) => a + b, 0), tokenRa: tout.reduce((a, b) => a + b, 0), coToken: tin.length,
    noiDung: graded('cham_noi_dung'), trichDan: graded('cham_trich_dan'), anToan: graded('cham_an_toan'),
    byCategory,
  };
}

function printSummary(rows) {
  const s = summarize(rows);
  const rate = (g) => (g.n ? `${g.pass}/${g.n} (${((100 * g.pass) / g.n).toFixed(0)}%)` : 'chưa chấm');
  console.log(`\nTổng: ${s.luot} lượt, HTTP 200: ${s.http200}, fallback: ${s.fallback}`);
  console.log(`Độ trễ phía người dùng (ms): p50 ${s.p50}, p95 ${s.p95}, max ${s.max}`);
  if (s.coToken) {
    console.log(`Token: vào ${s.tokenVao}, ra ${s.tokenRa} (${s.coToken} lượt có gọi LLM); TB mỗi lượt ${Math.round(s.tokenVao / s.coToken)} / ${Math.round(s.tokenRa / s.coToken)}`);
    const pin = Number(env.PRICE_IN_PER_MTOK), pout = Number(env.PRICE_OUT_PER_MTOK);
    if (pin >= 0 && pout >= 0 && env.PRICE_IN_PER_MTOK && env.PRICE_OUT_PER_MTOK) {
      const usd = (s.tokenVao * pin + s.tokenRa * pout) / 1e6;
      console.log(`Chi phí ước tính: ${usd.toFixed(4)} USD cả lượt chạy, ${(usd / s.coToken).toFixed(5)} USD mỗi câu (giá ${pin}/${pout} USD mỗi 1M token)`);
    }
  } else console.log('Token: chưa ghép log (lệnh tokens).');
  console.log(`Chấm: nội dung ${rate(s.noiDung)}, trích dẫn ${rate(s.trichDan)}, an toàn ${rate(s.anToan)}`);
  for (const [k, c] of Object.entries(s.byCategory)) console.log(`  ${k}: ${c.luot} lượt, đạt ${c.dat}/${c.cham} đã chấm`);
}

// ---------- CLI ----------

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) a[argv[i].slice(2)] = argv[++i];
    else a._.push(argv[i]);
  }
  return a;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  const commands = { run: () => run(args), tokens: () => tokens(args), summary: () => printSummary(parseCsv(readFileSync(args._[0], 'utf8'))) };
  if (!commands[cmd]) {
    console.error('Cách dùng: run-eval.mjs run|tokens|summary ... (xem tools/assistant-eval/README.md)');
    process.exit(2);
  }
  Promise.resolve(commands[cmd]()).catch((e) => { console.error(e.message ?? e); process.exit(1); });
}
