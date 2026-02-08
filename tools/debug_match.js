const fs = require('fs');
const path = require('path');

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return [];
  const headers = lines[0].split(',').map(s => s.trim());
  return lines.slice(1).map(line => {
    const cols = line.split(',');
    const row = {};
    headers.forEach((h, i) => row[h] = (cols[i] || '').trim());
    return row;
  });
}

function loadKBCSV(p) {
  const raw = fs.readFileSync(p, 'utf8');
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return [];
  let [h1, h2, ...rest] = lines;
  const h1Trim = h1.trim();
  const h2Trim = (h2 || '').trim();
  const brokenHeader = /"구 평형\s*$/.test(h1Trim) && /(주택형\*0\.3025).*kb_price/.test(h2Trim);
  if (brokenHeader) {
    const merged = h1Trim.replace(/,\s*"구 평형\s*$/, '') + ',구 평형(주택형*0.3025), kb_price_1F, kb_price, kb_price_side';
    return parseCSV([merged, ...rest].join('\n'));
  }
  return parseCSV(raw);
}

function main() {
  const kbPath = path.join(__dirname, '..', 'upload', 'data', 'kb', 'KB_20220527.csv');
  const unitPath = path.join(__dirname, '..', 'upload', 'data', 'units', 'seoul', 'gangnamgu', 'gaepodong', 'UNIT_RAEMIANBEULRESEUTIJI.csv');
  const kb = loadKBCSV(kbPath).filter(r => (r.apt_name || '').trim() === '래미안블레스티지');
  const units = parseCSV(fs.readFileSync(unitPath, 'utf8')).filter(r => (r.apartment_name || '').trim() === '래미안블레스티지');
  const kbAreas = kb.map(r => parseFloat(r.exclusive_area_m2)).filter(Number.isFinite);
  const unitAreas = units.map(r => parseFloat(r.bldg_exclusive_area_m2)).filter(Number.isFinite);
  const set = new Set(kbAreas.map(x => x.toFixed(2)));
  const overlaps = unitAreas.filter(a => set.has(a.toFixed(2)));
  console.log(JSON.stringify({ kbRows: kb.length, unitRows: units.length, kbAreas: kbAreas.slice(0, 10), unitAreas: unitAreas.slice(0, 10), overlapExactCount: overlaps.length }, null, 2));
}

main();


