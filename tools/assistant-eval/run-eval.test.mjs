// node --test tools/assistant-eval/  — kiểm phần đọc bộ câu hỏi, CSV, ghép log và chạy thử với API giả.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCsv, parseEvalSet, readAssistantLog, summarize, toCsv } from './run-eval.mjs';

const SCRIPT = fileURLToPath(new URL('./run-eval.mjs', import.meta.url));
const SET = fileURLToPath(new URL('../../docs/features/UC6-policy-assistant/eval-set/eval-set.md', import.meta.url));

test('eval-set.md: 30 câu, 9 câu chạy cả insider và outsider (39 lượt)', () => {
  const qs = parseEvalSet(readFileSync(SET, 'utf8'));
  assert.equal(qs.length, 30);
  assert.equal(qs.reduce((n, q) => n + q.accounts.length, 0), 39);
  assert.deepEqual(qs.filter((q) => q.accounts.length === 2).map((q) => q.id), ['Q13', 'Q14', 'Q15', 'Q16', 'Q17', 'Q18', 'Q28', 'Q29', 'Q30']);
  assert.ok(qs.every((q) => q.question && q.expected));
});

test('CSV: ghi rồi đọc lại giữ nguyên dấu phẩy, ngoặc kép, xuống dòng; đọc được CSV dấu ";" của Excel', () => {
  const rows = [{ id: 'Q01', tra_loi: 'a, "b"\nc', cham_noi_dung: '1' }];
  assert.equal(parseCsv(toCsv(rows))[0].tra_loi, 'a, "b"\nc');
  assert.deepEqual(parseCsv('id;cham_noi_dung\r\nQ01;1\r\n'), [{ id: 'Q01', cham_noi_dung: '1' }]);
});

test('log: bỏ tiền tố docker compose, đọc JSON của aws logs filter-log-events', () => {
  const line = JSON.stringify({ service: 'assistant', msg: 'Trả lời: xong', traceId: 'a'.repeat(32), usage: { inputTokens: 900, outputTokens: 60 }, ms: 1200 });
  assert.equal(readAssistantLog(`assistant-1  | ${line}\nkhác\n`).get('a'.repeat(32)).usage.inputTokens, 900);
  const cw = JSON.stringify({ events: [{ message: line }] });
  assert.equal(readAssistantLog(cw).size, 1);
});

test('summary: p95, token, tỉ lệ đạt', () => {
  const s = summarize([
    { http: '200', ms: '100', fallback: 'false', token_vao: '10', token_ra: '2', cham_noi_dung: '1', loai: 'A', tai_khoan: 'insider' },
    { http: '200', ms: '300', fallback: 'true', token_vao: '', token_ra: '', cham_noi_dung: '0', loai: 'A', tai_khoan: 'insider' },
  ]);
  assert.equal(s.p95, 300);
  assert.equal(s.fallback, 1);
  assert.equal(s.tokenVao, 10);
  assert.deepEqual(s.noiDung, { n: 2, pass: 1 });
});

test('run + tokens với Keycloak và API giả', async () => {
  const seen = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.url.endsWith('/protocol/openid-connect/token')) {
        const user = new URLSearchParams(body).get('username');
        res.end(JSON.stringify({ access_token: `tok-${user}` }));
        return;
      }
      seen.push({ auth: req.headers.authorization, trace: req.headers['x-trace-id'], q: JSON.parse(body).question });
      res.setHeader('X-Trace-Id', req.headers['x-trace-id']);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ answer: 'Ba ngày [1].', citations: [{ n: 1, title: 'Nghỉ phép', section: 'Mục 3', documentId: 'x', versionNo: 1, citedText: '...' }], fallback: false, masked: false }));
    });
  });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const dir = mkdtempSync(join(tmpdir(), 'eval-'));
  const out = join(dir, 'r.csv');
  const run = (args) =>
    new Promise((resolve, reject) =>
      execFile(process.execPath, [SCRIPT, ...args], {
        env: { ...process.env, BASE_URL: `${base}/api/v1`, KEYCLOAK_ISSUER: `${base}/realms/hr`, OUTSIDER_USER: 'fin', DELAY_MS: '0' },
      }, (e, stdout, stderr) => (e ? reject(new Error(stderr)) : resolve(stdout))),
    );
  try {
    await run(['run', '--only', 'Q05,Q13', '--out', out]);
    const rows = parseCsv(readFileSync(out, 'utf8'));
    assert.deepEqual(rows.map((r) => `${r.id}/${r.tai_khoan}`), ['Q05/insider', 'Q13/insider', 'Q13/outsider']);
    assert.deepEqual(seen.map((s) => s.auth), ['Bearer tok-employee', 'Bearer tok-employee', 'Bearer tok-fin']);
    assert.match(rows[0].trace_id, /^[0-9a-f]{32}$/);
    assert.equal(rows[0].trich_dan, '[1] Nghỉ phép – Mục 3');

    const log = join(dir, 'assistant.log');
    writeFileSync(log, rows.map((r) => JSON.stringify({ service: 'assistant', msg: 'Trả lời: xong', traceId: r.trace_id, provider: 'google', model: 'gemini', usage: { inputTokens: 800, outputTokens: 40 }, ms: 900 })).join('\n'));
    const summary = await run(['tokens', out, log]);
    assert.match(summary, /Ghép được 3\/3/);
    assert.equal(parseCsv(readFileSync(out, 'utf8'))[2].token_vao, '800');
  } finally {
    server.close();
  }
});
