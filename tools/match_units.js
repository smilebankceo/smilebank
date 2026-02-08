#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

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

function loadCSV(p) {
  return parseCSV(fs.readFileSync(p, 'utf8'));
}

// KB CSV는 일부 버전에서 헤더가 2줄로 분리되어 들어오는 경우가 있어 보정한다.
function loadKBCSV(p) {
  const raw = fs.readFileSync(p, 'utf8');
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return [];
  let [h1, h2, ...rest] = lines;
  // 헤더 1행이 "구 평형 으로 끝나고, 2행에 (주택형*0.3025), kb_price_1F, kb_price, kb_price_side 가 이어질 때 병합
  const h1Trim = h1.trim();
  const h2Trim = (h2 || '').trim();
  const brokenHeader = /"구 평형\s*$/.test(h1Trim) && /(주택형\*0\.3025).*kb_price/.test(h2Trim);
  if (brokenHeader) {
    // " 제거 및 설명 괄호를 붙여 하나의 컬럼으로 합친다
    const merged = h1Trim.replace(/,\s*"구 평형\s*$/,'') + ',구 평형(주택형*0.3025), kb_price_1F, kb_price, kb_price_side';
    const fixed = [merged, ...rest].join('\n');
    return parseCSV(fixed);
  }
  // 일반 케이스는 기존 파서 사용
  return parseCSV(raw);
}
function findKBFiles() {
  const kbDir = path.join(__dirname, '..', 'upload', 'data', 'kb');
  if (!fs.existsSync(kbDir)) return [];
  return fs.readdirSync(kbDir)
    .filter(f => f.startsWith('KB_') && f.endsWith('.csv'))
    .map(f => {
      // KB_YYYYMMDD.csv 형식에서 8자리 날짜 그대로 사용 (매주 업로드)
      const match = f.match(/KB_(\d{8})\.csv/);
      const date = match ? match[1] : null;
      return { file: f, path: path.join(kbDir, f), month: date };
    })
    .filter(f => f.month);
}

function findUnitFiles() {
  const unitsDir = path.join(__dirname, '..', 'upload', 'data', 'units');
  if (!fs.existsSync(unitsDir)) return [];
  const files = [];
  function scanDir(dir, complexPath = []) {
    const items = fs.readdirSync(dir);
    for (const item of items) {
      const fullPath = path.join(dir, item);
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        scanDir(fullPath, [...complexPath, item]);
      } else if (item.startsWith('UNIT_') && item.endsWith('.csv')) {
        // UNIT_로 시작하고 .csv로 끝나는 모든 파일 수집 (월 추출 로직 제거)
        files.push({
          file: item,
          path: fullPath,
          month: null, // 월 정보 없음
          complex: complexPath.join('/'),
          complexName: complexPath[complexPath.length - 1]
        });
      }
    }
  }
  scanDir(unitsDir);
  return files;
}

function findBest(areaRows, unitRow, tol = 2.0) {
  function getUnitArea(row){
    return parseFloat(row.exclusive_area_m2 || row.bldg_exclusive_area_m2 || 'NaN');
  }
  function normCity(s){
    const v = (s||'').trim();
    if (!v) return v;
    return v.replace(/(특별시|광역시|특별자치시)$/,'시');
  }
  function normName(s){ return (s||'').replace(/\s+/g,'').trim(); }
  function eq(a,b){ a=(a||'').trim(); b=(b||'').trim(); return !!a && a===b; }

  const unitApt = (unitRow.apartment_name || '').trim();
  const unitAptNorm = normName(unitApt);
  const unitSi = normCity(unitRow.address_si);
  const unitGu = (unitRow.address_gu||'').trim();
  const unitDong = (unitRow.address_dong||'').trim();
  const target = getUnitArea(unitRow);

  // 1) apartment_name 우선 매칭
  let candidates = areaRows.filter(r => {
    const kbApt = (r.apt_name || r.apartment_name || '').trim();
    if (!kbApt || !unitApt) return false;
    const kbAptNorm = normName(kbApt);
    return unitAptNorm === kbAptNorm;
  });

  // 2) 보조: 행정구역 매칭(시/구/동 일치)
  if (candidates.length === 0) {
    candidates = areaRows.filter(r => {
      const kbSi = normCity(r.address_si_do);
      const kbGu = (r.address_si_gun_gu||'').trim();
      const kbDong = (r.address_dong||'').trim();
      return eq(unitSi,kbSi) && eq(unitGu,kbGu) && eq(unitDong,kbDong);
    });
  }

  if (candidates.length === 0) return { match: null, reason: 'ADDRESS_NOT_FOUND' };

  // 면적 정확 일치만 허용 (효율 및 데이터 정확도 기준)
  const exact = candidates.find(r => {
    const a = parseFloat(r.exclusive_area_m2);
    if (!Number.isFinite(a) || !Number.isFinite(target)) return false;
    // 소수점 표현 차이를 고려해 2자리까지 고정 비교
    return a.toFixed(2) === target.toFixed(2);
  }) || null;

  if (exact) return { match: exact, reason: 'MATCHED_EXACT', diff: 0 };
  return { match: null, reason: 'AREA_NOT_MATCHED' };
}

function matchKBWithUnits(kbFile, unitFiles) {
  console.log(`\n=== Processing ${kbFile.month} ===`);
  console.log(`KB: ${kbFile.file}`);
  
  const areaRows = loadKBCSV(kbFile.path);
  const results = [];
  
  for (const unitFile of unitFiles) {
    // UNIT 파일에 월 정보가 없으므로 모든 UNIT 파일과 매칭
    
    console.log(`Units: ${unitFile.complexName} (${unitFile.file})`);
    const unitRows = loadCSV(unitFile.path);
    
    const out = [];
    const queue = [];
    
    function buildAddresses(u) {
      const si = u.address_si || '';
      const gu = u.address_gu || '';
      const dongName = u.address_dong || '';
      const lotMain = (u.lot_main_no || '').toString().trim();
      const lotSub = (u.lot_sub_no || '').toString().trim();
      const road = u.road_name || '';
      const bldgMain = (u.building_main_no || '').toString().trim();
      const dongNum = (u.dong || '').toString().trim();
      const hoNum = (u.ho || '').toString().trim();
      const lotNo = lotSub && lotSub !== '0' ? `${lotMain}-${lotSub}` : lotMain;
      // Report 요구 사항
      // address: 시 + 구 (동 제외)
      // address_jibun: 동 + 지번 (예: 개포동 1280)
      const address = `${si} ${gu}`.trim();
      const addressJibun = `${dongName} ${lotNo}`.trim();
      const addressRoad = `${road} ${bldgMain}`.trim();
      return { address, addressJibun, addressRoad, dongNum, hoNum };
    }

    function selectKbPriceByHo(m, hoStr) {
      const ho = (hoStr || '').toString().trim();
      const isFirstFloor3Digits = /^1\d{2}$/.test(ho);
      if (isFirstFloor3Digits) return m.kb_price_1F || m.kb_price || '';
      return m.kb_price || m.kb_price_1F || '';
    }

    for (const u of unitRows) {
      const { match, reason, diff } = findBest(areaRows, u, 2.0);
      if (match && (reason === 'MATCHED_WITHIN_TOL' || reason === 'MATCHED_EXACT')) {
        const { address, addressJibun, addressRoad, dongNum, hoNum } = buildAddresses(u);
        const kbPrice = selectKbPriceByHo(match, hoNum);
        const asofDate = kbFile.month; // KB 파일명(YYYYMMDD)에서 온 기준일자
        out.push({
          complex: unitFile.complexName,
          apartment_name: u.apartment_name || '',
          address,
          address_jibun: addressJibun,
          address_road: addressRoad,
          dong: dongNum,
          ho: hoNum,
          exclusive_area_m2: u.exclusive_area_m2 || u.bldg_exclusive_area_m2 || '', // UNIT 전용면적 그대로
          kb_price: kbPrice,
          asof_date: asofDate,
          status: 'CONFIRMED',
          diff_m2: diff?.toFixed(2)
        });
      } else {
        const { address, addressJibun, addressRoad, dongNum, hoNum } = buildAddresses(u);
        const kbPrice = match ? selectKbPriceByHo(match, hoNum) : '';
        const asofDate = kbFile.month; // KB 파일명(YYYYMMDD)에서 온 기준일자
        queue.push({
          complex: unitFile.complexName,
          apartment_name: u.apartment_name || '',
          address,
          address_jibun: addressJibun,
          address_road: addressRoad,
          dong: dongNum,
          ho: hoNum,
          exclusive_area_m2: u.exclusive_area_m2 || u.bldg_exclusive_area_m2 || '', // UNIT 전용면적 그대로
          kb_price: kbPrice,
          asof_date: asofDate,
          reason,
          diff_m2: diff?.toFixed(2)
        });
      }
    }
    
    results.push({ complex: unitFile.complexName, matched: out, queued: queue });
    console.log(`  Matched: ${out.length}, Queued: ${queue.length}`);
  }
  
  return results;
}

function toCsv(rows) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  function quote(val){
    const s = (val ?? '').toString();
    const escaped = s.replace(/"/g, '""');
    return '"' + escaped + '"';
  }
  const lines = [headers.map(quote).join(',')];
  for (const r of rows) {
    lines.push(headers.map(h => quote(r[h])).join(','));
  }
  return lines.join('\n');
}

(function main(){
  const repo = path.resolve(__dirname, '..');
  const outDir = path.join(repo, 'reports');
  fs.mkdirSync(outDir, { recursive: true });
  
  const kbFiles = findKBFiles();
  const unitFiles = findUnitFiles();
  
  console.log(`Found ${kbFiles.length} KB files, ${unitFiles.length} unit files`);
  
  if (kbFiles.length === 0) {
    console.log('No KB files found in upload/data/kb/');
    return;
  }
  
  if (unitFiles.length === 0) {
    console.log('No unit files found in upload/data/units/');
    return;
  }
  
  const allMatched = [];
  const allQueued = [];
  
  for (const kbFile of kbFiles) {
    const results = matchKBWithUnits(kbFile, unitFiles);
    for (const result of results) {
      allMatched.push(...result.matched);
      allQueued.push(...result.queued);
    }
  }
  
  // ?�체 결과 ?�??
  const bom = '\uFEFF';
  fs.writeFileSync(path.join(outDir, 'unit_price_matched.csv'), bom + toCsv(allMatched), 'utf8');
  fs.writeFileSync(path.join(outDir, 'unit_price_queue.csv'), bom + toCsv(allQueued), 'utf8');
  
  console.log(`\n=== Summary ===`);
  console.log(`Total Matched: ${allMatched.length}`);
  console.log(`Total Queued: ${allQueued.length}`);
  console.log(`Results saved to reports/`);
})();

