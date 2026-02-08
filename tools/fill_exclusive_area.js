const fs = require('fs');
const path = require('path');

function parseCsv(text){
  const lines = text.split(/\r?\n/);
  if (!lines.length) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map(s=>s.trim());
  const rows = lines.slice(1).filter(Boolean).map(l=>{
    const cols = l.split(',');
    const o = {}; headers.forEach((h,i)=> o[h] = (cols[i]||'').trim());
    return o;
  });
  return { headers, rows };
}

function toCsv(headers, rows){
  const lines = [headers.join(',')];
  for (const r of rows){
    lines.push(headers.map(h => (r[h] ?? '').toString()).join(','));
  }
  return lines.join('\n');
}

function processFile(filePath, map){
  const raw = fs.readFileSync(filePath, 'utf8');
  const { headers, rows } = parseCsv(raw);
  const hasExclusive = headers.includes('exclusive_area_m2');
  const hasRegister = headers.includes('건축물대장');
  if (!hasExclusive || !hasRegister){
    return { changed: 0, skipped: true };
  }
  let changed = 0;
  for (const r of rows){
    const exclusive = (r['exclusive_area_m2']||'').trim();
    if (exclusive) continue;
    const reg = (r['건축물대장']||'').trim();
    if (map.has(reg)){
      r['exclusive_area_m2'] = map.get(reg);
      changed++;
    }
  }
  if (changed > 0){
    fs.writeFileSync(filePath + '.backup', raw, 'utf8');
    fs.writeFileSync(filePath, toCsv(headers, rows), 'utf8');
  }
  return { changed, skipped: false };
}

function main(){
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('Usage: node tools/fill_exclusive_area.js <csv_or_dir_path> [rules like "75.16=75.16;84.95=84.95"]');
    process.exit(1);
  }
  const mappingArg = process.argv[3] || '';
  // mapping format: "75.16=75.16;84.95=84.95"
  const map = new Map();
  for (const part of mappingArg.split(';')){
    if (!part) continue;
    const [k,v] = part.split('=').map(s=> (s||'').trim());
    if (k && v) map.set(k, v);
  }
  const stat = fs.statSync(inputPath);
  if (stat.isDirectory()){
    let total = 0, files = 0;
    const items = fs.readdirSync(inputPath);
    for (const it of items){
      if (!it.toLowerCase().endsWith('.csv')) continue;
      const full = path.join(inputPath, it);
      const res = processFile(full, map);
      if (!res.skipped){ total += res.changed; files++; }
    }
    console.log(`FILES=${files} CHANGED=${total}`);
  } else {
    const res = processFile(inputPath, map);
    console.log(`FILES=1 CHANGED=${res.changed}`);
  }
}

if (require.main === module){
  main();
}


