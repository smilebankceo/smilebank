#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

function runCheck() {
  const checker = path.join(__dirname, 'check_cases.js');
  const { spawnSync } = require('child_process');
  const res = spawnSync(process.execPath, [checker], { encoding: 'utf8' });
  return { code: res.status || 0, stdout: res.stdout }; // treat 0 as all pass
}

function parse(stdout) {
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  const rows = [];
  let pass = 0, fail = 0;
  for (const line of lines) {
    const m = line.match(/^\[(PASS|FAIL)\]\s+(.*)$/);
    if (m) {
      const status = m[1];
      const id = m[2];
      rows.push({ id, status, details: [] });
      if (status === 'PASS') pass++; else fail++;
    } else if (line.startsWith('  - ')) {
      if (rows.length > 0) rows[rows.length - 1].details.push(line.slice(4));
    }
  }
  return { rows, pass, fail };
}

function html({ rows, pass, fail }) {
  const total = pass + fail;
  const rate = total ? Math.round((pass / total) * 100) : 100;
  const rowHtml = rows.map(r => `
    <tr class="${r.status}">
      <td>${r.id}</td>
      <td>${r.status}</td>
      <td>${r.details.map(d => `<div>${d}</div>`).join('')}</td>
    </tr>`).join('\n');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8"/>
<title>Test Report</title>
<style>
body{font-family:system-ui,Segoe UI,Arial;margin:24px;background:#0b0b0c;color:#e8e8ea}
table{width:100%;border-collapse:collapse;margin-top:16px}
th,td{border:1px solid #333;padding:8px 10px}
th{background:#141416}
tr.PASS td{background:#0f2415;color:#90ee90}
tr.FAIL td{background:#241414;color:#ff9b9b}
.badge{display:inline-block;padding:4px 8px;border-radius:6px;background:#141416;margin-right:8px}
.header{display:flex;gap:12px;align-items:center}
</style>
</head>
<body>
  <div class="header">
    <h1>테스트 리포트</h1>
    <span class="badge">총 ${total}건</span>
    <span class="badge">통과 ${pass}건</span>
    <span class="badge">실패 ${fail}건</span>
    <span class="badge">성공률 ${rate}%</span>
  </div>
  <table>
    <thead><tr><th>케이스 ID</th><th>상태</th><th>세부</th></tr></thead>
    <tbody>
      ${rowHtml}
    </tbody>
  </table>
</body>
</html>`;
}

(function main(){
  const { stdout } = runCheck();
  const parsed = parse(stdout);
  const outDir = path.resolve(__dirname, '..', 'reports');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'test_report.html');
  fs.writeFileSync(outPath, html(parsed), 'utf8');
  console.log('Report generated:', outPath);
})();
