// Rút gọn báo cáo Lighthouse JSON thành các số cần cho NFR-1.5. Chạy: node tests/nfr/lighthouse-summary.cjs <file.json>
const r = require(require('path').resolve(process.argv[2]));
const a = r.audits;
const lcpEl = a['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node?.snippet;
console.log(JSON.stringify({
  url: r.finalDisplayedUrl, fetchTime: r.fetchTime, lighthouse: r.lighthouseVersion,
  formFactor: r.configSettings.formFactor, throttlingMethod: r.configSettings.throttlingMethod, throttling: r.configSettings.throttling,
  performanceScore: r.categories.performance.score,
  LCP_ms: Math.round(a['largest-contentful-paint'].numericValue), FCP_ms: Math.round(a['first-contentful-paint'].numericValue),
  TBT_ms: Math.round(a['total-blocking-time'].numericValue), CLS: a['cumulative-layout-shift'].numericValue,
  lcpElement: lcpEl,
}, null, 1));
