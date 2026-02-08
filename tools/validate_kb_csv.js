#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const readline = require('readline');

function parseCSV(text) {
  const [headerLine, ...lines] = text.split(/\r?\n/).filter(Boolean);
  const headers = headerLine.split(',').map(s => s.trim());
  return lines.map(line => {
    const cols = line.split(',');
    const row = {};
    headers.forEach((h, i) => row[h] = (cols[i] || '').trim());
    return row;
  });
}

function validate(rows) {
  const errors = [];
  const dedup = new Set();
  const out = [];
  for (const r of rows) {
    const key = `${r.address}|${r.dong}|${r.ho}|${r.asof_date}`;
    const rowErrors = [];
    if (!r.address) rowErrors.push('address missing');
    if (!r.dong) rowErrors.push('dong missing');
    if (!r.ho) rowErrors.push('ho missing');
    if (!r.exclusive_area_m2 || isNaN(+r.exclusive_area_m2)) rowErrors.push('exclusive_area_m2 invalid');
    if (!r.kb_price || isNaN(+r.kb_price)) rowErrors.push('kb_price invalid');
    if (!r.asof_date || !/^\d{4}-\d{2}-\d{2}$/.test(r.asof_date)) rowErrors.push('asof_date invalid');
    if (dedup.has(key)) rowErrors.push('duplicate address+dong+ho+date');
    dedup.add(key);
    if (rowErrors.length) {
      errors.push({ key, rowErrors });
    } else {
      out.push({
        address: r.address,
        dong: r.dong,
        ho: r.ho,
        exclusive_area_m2: +r.exclusive_area_m2,
        kb_price: +r.kb_price,
        asof_date: r.asof_date
      });
    }
  }
  return { valid: errors.length === 0, errors, rows: out };
}

(function main(){
  const input = process.argv[2] || path.resolve(__dirname, '..', 'templates', 'kb_price_template.csv');
  const text = fs.readFileSync(input, 'utf8');
  const rows = parseCSV(text);
  const res = validate(rows);
  if (res.valid) {
    console.log(`[OK] ${rows.length} rows valid`);
  } else {
    console.log(`[FAIL] errors: ${res.errors.length}`);
    res.errors.slice(0, 20).forEach(e => console.log(` - ${e.key}: ${e.rowErrors.join('; ')}`));
    process.exit(1);
  }
})();
