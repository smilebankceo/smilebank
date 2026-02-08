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
  for (const r of rows){ lines.push(headers.map(h => (r[h]??'').toString()).join(',')); }
  return lines.join('\n');
}
function normApt(s){ return (s||'').replace(/아파트/gi,'').replace(/apt/gi,'').replace(/\s+/g,'').replace(/[()]/g,'').trim(); }

function readLatestKB(kbDir){
  const files = fs.readdirSync(kbDir).filter(f=>/^KB_\d{8}\.csv$/.test(f)).sort();
  if (!files.length) throw new Error('KB csv not found');
  const file = files[files.length-1];
  const full = path.join(kbDir, file);
  const raw = fs.readFileSync(full,'utf8');
  return { file, full, raw };
}

function buildZipIndexFromUnits(unitsRoot){
  const aptAreaToZip = new Map(); // key: normApt|areaFixed -> zip
  const aptToZipFreq = new Map(); // key: normApt -> Map(zip->count)
  function visit(dir){
    const items = fs.readdirSync(dir);
    for (const it of items){
      const full = path.join(dir, it);
      const st = fs.statSync(full);
      if (st.isDirectory()) { visit(full); continue; }
      if (!/\.csv$/i.test(it)) continue;
      const txt = fs.readFileSync(full,'utf8');
      const { headers, rows } = parseCsv(txt);
      if (!headers.includes('apartment_name') || !headers.includes('exclusive_area_m2')) continue;
      const zipCol = headers.includes('우편번호') ? '우편번호' : (headers.includes('zip')?'zip': headers.includes('postcode')?'postcode': headers.includes('post_code')?'post_code': '');
      for (const r of rows){
        const apt = (r.apartment_name||'').trim(); if (!apt) continue;
        const area = Number(r.exclusive_area_m2); if (!Number.isFinite(area)) continue;
        const zip = zipCol ? (r[zipCol]||'').toString().trim() : '';
        const key = `${normApt(apt)}|${area.toFixed(2)}`;
        if (zip){ if (!aptAreaToZip.has(key)) aptAreaToZip.set(key, zip); }
        const an = normApt(apt);
        if (zip){
          if (!aptToZipFreq.has(an)) aptToZipFreq.set(an, new Map());
          const m = aptToZipFreq.get(an); m.set(zip, (m.get(zip)||0)+1);
        }
      }
    }
  }
  visit(unitsRoot);
  // derive most common zip per apt
  const aptToZip = new Map();
  for (const [an, freq] of aptToZipFreq.entries()){
    let bestZip=''; let bestCnt=0;
    for (const [z,c] of freq.entries()){ if (c>bestCnt){ bestCnt=c; bestZip=z; } }
    if (bestZip) aptToZip.set(an, bestZip);
  }
  return { aptAreaToZip, aptToZip };
}

function enrichKB(kbCsv, zipIndex){
  const { headers, rows } = parseCsv(kbCsv);
  const nameCol = headers.includes('apt_name') ? 'apt_name' : (headers.includes('apartment_name')?'apartment_name':'');
  const areaCol = 'exclusive_area_m2';
  let outHeaders = headers.slice();
  if (!outHeaders.includes('우편번호')) outHeaders.push('우편번호');
  for (const r of rows){
    const name = r[nameCol]||''; const area = Number(r[areaCol]);
    let zip = r['우편번호']||'';
    if (!zip){
      const key = `${normApt(name)}|${Number(area).toFixed(2)}`;
      zip = zipIndex.aptAreaToZip.get(key) || zipIndex.aptToZip.get(normApt(name)) || '';
    }
    r['우편번호'] = zip||'';
  }
  return toCsv(outHeaders, rows);
}

function main(){
  const kbDir = process.argv[2] || path.join(process.cwd(),'upload','data','kb');
  const unitsRoot = process.argv[3] || path.join(process.cwd(),'upload','data','units');
  const { full, file } = readLatestKB(kbDir);
  const kbRaw = fs.readFileSync(full,'utf8');
  const zipIndex = buildZipIndexFromUnits(unitsRoot);
  const enriched = enrichKB(kbRaw, zipIndex);
  fs.writeFileSync(full+'.backup', kbRaw, 'utf8');
  fs.writeFileSync(full, enriched, 'utf8');
  console.log('ENRICHED', file);
}

if (require.main === module){
  main();
}
