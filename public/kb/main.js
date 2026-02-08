const $ = (sel) => document.querySelector(sel);
function text(el, v){ if (el) el.textContent = v; }

// 상태
const state = {
  kbIndex: null, // Map name|area -> Array<{price, price1F, priceStd, zip, si, gu, dong, sale_area_raw?, sale_area_num?}>
  unitsIndexed: false,
  unitIndex: null,          // Map si|gu|dong|apt|dong|ho -> {area, zip, lot_no, road_name, building_main_no}
  unitIndexNorm: null,      // Map si|gu|dong|normalizeApt(apt)|dong|ho -> {area, zip, lot_no, road_name, building_main_no}
  unitAddrToApt: null,       // Map si|gu|dong|road_name|building_main_no -> Set(apartment_name)
  unitZipIndex: null,        // Map zip -> Set({area, apt, si, gu, dong, lot_no, road_name, building_main_no})
  unitRoadIndex: null,       // Map si|gu|dong|road_name|building_main_no -> Set({area, apt, zip, lot_no})
  unitLotIndex: null         // Map si|gu|dong|lot_no -> Set({area, apt, zip, road_name, building_main_no})
};

function resetAll(){
  // 입력 필드 초기화
  ['si','gu','dong','road','roadNo','aptName','bldgDong','ho','area'].forEach(id=>{ const el=$('#'+id); if(el) el.value=''; });
  // 출력 영역 초기화
  const kr = $('#kbResult'); if (kr){ kr.textContent=''; kr.className='muted'; }
}

function parseCSV(text){
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return { headers: [], rows: [] };
  
  // CSV 파싱 함수 (따옴표 내부 쉼표 처리)
  function parseCSVLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const nextChar = line[i + 1];
      
      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          // 이스케이프된 따옴표 ("")
          current += '"';
          i++; // 다음 따옴표 건너뛰기
        } else {
          // 따옴표 시작/끝
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        // 따옴표 밖의 쉼표는 필드 구분자
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    // 마지막 필드 추가
    result.push(current.trim());
    return result;
  }
  
  const headers = parseCSVLine(lines[0]);
  const rows = lines.slice(1).map(l=>{
    const cols = parseCSVLine(l);
    const o = {}; headers.forEach((h,i)=> o[h] = (cols[i]||'').trim());
    return o;
  });
  return { headers, rows };
}

function normalizeSiName(si){
  const s = (si||'').trim();
  if (s === '서울' || s === '서울시') return '서울특별시';
  return s;
}

function normalizeApt(s){
  return (s||'').replace(/아파트/gi,'').replace(/apt/gi,'').replace(/\s+/g,'').trim();
}

function buildKey(name, area){
  return `${normalizeApt(name)}|${Number(area).toFixed(2)}`;
}

function digits(x){ return (x||'').toString().replace(/[^0-9]/g,''); }
function sameNum(a,b){ return digits(a) === digits(b); }

function normalizeSaleAreaRaw(raw) {
  return (raw || '').toString().trim().replace(/\s+/g, '').toUpperCase();
}

function getSaleAreaInfo(raw) {
  const rawText = (raw || '').toString().trim();
  if (!rawText) return { raw: '', norm: '', num: NaN };
  const norm = normalizeSaleAreaRaw(rawText);
  const num = Number(rawText.replace(/[^0-9.]/g, ''));
  return { raw: rawText, norm, num: Number.isFinite(num) ? num : NaN };
}

function parseAreaInput(raw) {
  const text = (raw || '').toString().trim();
  if (!text) return { exclusiveArea: NaN, saleArea: { raw: '', norm: '', num: NaN } };
  const match = text.match(/^([0-9]+(?:\.[0-9]+)?)(?:\s*\(([^)]+)\))?/);
  const exclusive = match ? Number(match[1]) : Number(text.replace(/[^0-9.]/g, ''));
  const saleRaw = match && match[2] ? match[2].trim() : '';
  return { exclusiveArea: exclusive, saleArea: getSaleAreaInfo(saleRaw) };
}

function getSaleAreaDiff(rec, targetSaleArea) {
  if (!rec || !targetSaleArea) return null;
  if (!targetSaleArea.norm && !Number.isFinite(targetSaleArea.num)) return null;
  const recNorm = rec.sale_area_norm || '';
  const recNum = Number.isFinite(rec.sale_area_num) ? rec.sale_area_num : NaN;
  const targetHasLabel = /[A-Z]/.test(targetSaleArea.norm);
  if (targetSaleArea.norm && recNorm && targetSaleArea.norm === recNorm) return 0;
  if (Number.isFinite(targetSaleArea.num) && Number.isFinite(recNum)) {
    const baseDiff = Math.abs(recNum - targetSaleArea.num);
    if (targetHasLabel && recNorm && targetSaleArea.norm !== recNorm) return 1000 + baseDiff;
    return baseDiff;
  }
  if (targetHasLabel && recNorm && targetSaleArea.norm !== recNorm) return 1000;
  return null;
}

function compareCandidatesBySaleArea(a, b, targetSaleArea, is1F) {
  const diffA = getSaleAreaDiff(a.rec, targetSaleArea);
  const diffB = getSaleAreaDiff(b.rec, targetSaleArea);
  if (diffA !== null || diffB !== null) {
    if (diffA === null) return 1;
    if (diffB === null) return -1;
    if (diffA !== diffB) return diffA - diffB;
  }
  return getPriceValue(a.rec, is1F) - getPriceValue(b.rec, is1F);
}

function getKbRecs(entry) {
  if (!entry) return [];
  return Array.isArray(entry) ? entry : [entry];
}

function pickBestRecord(recs, targetSaleArea, is1F) {
  const list = (recs || []).map(rec => ({ rec, areaDiff: 0 }));
  if (!list.length) return null;
  list.sort((a, b) => compareCandidatesBySaleArea(a, b, targetSaleArea, is1F));
  return list[0].rec;
}

function findKeyByRecord(idx, rec) {
  for (const [k, v] of idx.entries()) {
    if (getKbRecs(v).includes(rec)) return k;
  }
  return '';
}

// 시세 가격 추출 함수 (낮은 가격 우선)
function getPriceValue(rec, is1F = false) {
  if (!rec) return Infinity;
  const cleanPrice = (v) => {
    if (!v) return Infinity;
    const s = String(v).trim();
    const cleaned = s.replace(/^["']+|["']+$/g, '').replace(/[^0-9.]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : Infinity;
  };
  const price1F = cleanPrice(rec.price1F || '');
  const priceStd = cleanPrice(rec.priceStd || '');
  const price = cleanPrice(rec.price || '');
  // 1층이면 1층 가격 우선, 아니면 표준 가격 우선
  if (is1F) {
    return Math.min(price1F !== Infinity ? price1F : Infinity, priceStd !== Infinity ? priceStd : Infinity, price !== Infinity ? price : Infinity);
  } else {
    return Math.min(priceStd !== Infinity ? priceStd : Infinity, price1F !== Infinity ? price1F : Infinity, price !== Infinity ? price : Infinity);
  }
}

function formatEokCheonFromManwon(v){
  // v: string or number in '만원' 단위
  // 예: 307500 > '30억 7천 5백', 200000 > '20억', 50000 > '5억', 114555 > '11억 4천 5백 5십 5'
  const n = Math.round(Number((v||'').toString().replace(/[^0-9.]/g,'')));
  if (!Number.isFinite(n) || n <= 0) return '';
  
  const eok = Math.floor(n / 10000);        // 1억 = 10000만원
  const rest = n % 10000;                  // 남은 만원 단위
  
  // 억 단위만 있는 경우
  if (rest === 0) {
    return `${eok}억`;
  }
  
  // 만원 단위가 있는 경우: 천만, 백만, 십만, 만 단위로 분해
  const cheon = Math.floor(rest / 1000);    // 천만원 (0~9)
  const baek = Math.floor((rest % 1000) / 100);  // 백만원 (0~9)
  const sip = Math.floor((rest % 100) / 10);      // 십만원 (0~9)
  const man = rest % 10;                         // 만원 (0~9)
  
  const parts = [];
  if (eok > 0) parts.push(`${eok}억`);
  if (cheon > 0) parts.push(`${cheon}천`);
  if (baek > 0) parts.push(`${baek}백`);
  if (sip > 0) parts.push(`${sip}십`);
  if (man > 0) parts.push(`${man}`);
  
  // 천/백/십/만 단위가 있으면 마지막에 '만원' 없이 반환
  return parts.join(' ');
}

async function loadUnits(){
  if (state.unitsIndexed) return;
  try{
    const resp = await fetch('/units/index.csv', { cache: 'no-store' });
    if (!resp.ok) { state.unitsIndexed = true; return; }
    const text = await resp.text();
    const { rows } = parseCSV(text);
    const idx = new Map();
    const idxNorm = new Map();
    const addrMap = new Map();
    // 추가 인덱스: 우편번호별, 도로명+건물번호별, 지번별
    const zipIndex = new Map(); // zip -> Set({area, apt, si, gu, dong, lot_no, road_name, building_main_no})
    const roadIndex = new Map(); // road_name|building_main_no -> Set({area, apt, si, gu, dong, zip})
    const lotIndex = new Map(); // si|gu|dong|lot_no -> Set({area, apt, zip, road_name, building_main_no})
    for (const r of rows){
      const si = normalizeSiName(r.address_si||'');
      const gu = (r.address_gu||'').trim();
      const dong = (r.address_dong||'').trim();
      const apt = (r.apartment_name||'').trim();
      const bldg = (r.dong||'').toString().trim();
      const ho = (r.ho||'').toString().trim();
      const area = Number(r.exclusive_area_m2);
      const supplyRaw =
        (r.supply_area_m2 || r.supply_area || r['공급면적'] || r['건축물대장'] || '').toString().trim();
      const supplyInfo = getSaleAreaInfo(supplyRaw);
      const road = (r.road_name||'').trim();
      const bno = (r.building_main_no||'').toString().trim();
      const bnoSub = (r.building_sub_no||'').toString().trim();
      const roadCode = (r.road_code||'').toString().trim();
      const zip = (r.zip || r['우편번호'] || r.postcode || r.post_code || '').toString().trim();
      const lotNo = (r.lot_no||'').toString().trim();
      
      if (apt && si && gu && dong && bldg && ho && Number.isFinite(area)){
        const k = [si,gu,dong,apt,bldg,ho].join('|');
        if (!idx.has(k)) idx.set(k, { area, zip, lot_no: lotNo, road_name: road, building_main_no: bno, building_sub_no: bnoSub, road_code: roadCode, supply_area_raw: supplyInfo.raw, supply_area_norm: supplyInfo.norm, supply_area_num: supplyInfo.num });
        const kN = [si,gu,dong,normalizeApt(apt),bldg,ho].join('|');
        if (!idxNorm.has(kN)) idxNorm.set(kN, { area, zip, lot_no: lotNo, road_name: road, building_main_no: bno, building_sub_no: bnoSub, road_code: roadCode, supply_area_raw: supplyInfo.raw, supply_area_norm: supplyInfo.norm, supply_area_num: supplyInfo.num });
      }
      if (si && gu && dong && road && bno){
        const k2 = [si,gu,dong,road,bno].join('|');
        if (!addrMap.has(k2)) addrMap.set(k2, new Set());
        if (apt) addrMap.get(k2).add(apt);
      }
      
      // 우편번호 인덱스
      if (zip && Number.isFinite(area)){
        if (!zipIndex.has(zip)) zipIndex.set(zip, new Set());
        zipIndex.get(zip).add({ area, apt, si, gu, dong, lot_no: lotNo, road_name: road, building_main_no: bno });
      }
      
      // 도로명+건물번호 인덱스
      if (road && bno && si && gu && dong && Number.isFinite(area)){
        const roadKey = [si,gu,dong,road,bno].join('|');
        if (!roadIndex.has(roadKey)) roadIndex.set(roadKey, new Set());
        roadIndex.get(roadKey).add({ area, apt, zip, lot_no: lotNo });
      }
      
      // 지번 인덱스
      if (lotNo && si && gu && dong && Number.isFinite(area)){
        const lotKey = [si,gu,dong,lotNo].join('|');
        if (!lotIndex.has(lotKey)) lotIndex.set(lotKey, new Set());
        lotIndex.get(lotKey).add({ area, apt, zip, road_name: road, building_main_no: bno });
      }
    }
    state.unitIndex = idx;
    state.unitIndexNorm = idxNorm;
    state.unitAddrToApt = addrMap;
    state.unitZipIndex = zipIndex;
    state.unitRoadIndex = roadIndex;
    state.unitLotIndex = lotIndex;
    state.unitsIndexed = true;
  }catch{
    state.unitsIndexed = true;
  }
}

async function loadKB(){
  if (state.kbIndex) return state.kbIndex;
  const resp = await fetch('/kb/latest.csv', { cache: 'no-store' });
  if (!resp.ok) throw new Error('KB 최신 CSV 불러오기 실패');
  const text = await resp.text();
  const { headers, rows } = parseCSV(text);
  const nameCol = headers.includes('apt_name') ? 'apt_name' : (headers.includes('apartment_name') ? 'apartment_name' : '');
  const areaCol = 'exclusive_area_m2';
  const saleAreaCandidates = [
    'sale_area_m2',
    'sale_area',
    'sale-area',
    'supply_area_m2',
    'supply_area',
    'supply-area',
    '공급면적',
    '건축물대장',
    '공급면적(㎡)',
    '공급면적m2'
  ];
  let saleAreaCol = saleAreaCandidates.find(c => headers.includes(c));
  if (!saleAreaCol) {
    saleAreaCol = headers.find(h => /sale[-_]?area|supply[-_]?area|공급면적|건축물대장/i.test(h)) || '';
  }
  
  // 지역 정보 컬럼 찾기
  const siCol = headers.find(h => h.includes('address_si') || h.includes('si_do')) || '';
  const guCol = headers.find(h => h.includes('address_gu') || h.includes('si_gun_gu')) || '';
  const dongCol = headers.find(h => h.includes('address_dong') || h.includes('dong')) || '';
  
  // 우편번호 컬럼 찾기 (헤더에서 직접 확인)
  let zipCol = null;
  // 1) 명확한 컬럼명으로 찾기
  for (const col of ['우편번호', 'zip', 'postcode', 'post_code', '우편', 'postal_code', 'postalcode']){
    if (headers.includes(col)){
      zipCol = col;
      break;
    }
  }
  // 2) 마지막 컬럼을 우편번호로 시도 (인코딩 문제 대비)
  if (!zipCol && headers.length > 0){
    const lastCol = headers[headers.length - 1];
    // 마지막 컬럼이 숫자 5자리 패턴을 포함하는지 확인
    if (rows.length > 0){
      const firstRow = rows[0];
      const lastColValue = (firstRow[lastCol] || '').toString().trim();
      if (/^\d{5}$/.test(lastColValue)){
        zipCol = lastCol;
      }
    }
  }
  
  const idx = new Map();
  for (const r of rows){
    const name = r[nameCol] || '';
    const area = parseFloat(r[areaCol]);
    if (!name || !Number.isFinite(area)) continue;
    const key = buildKey(name, area);
    
    // 우편번호 찾기
    let zip = '';
    if (zipCol){
      zip = (r[zipCol] || '').toString().trim();
    } else {
      // 폴백: 모든 컬럼에서 숫자 5자리 패턴 찾기
      for (const col of headers){
        const val = (r[col] || '').toString().trim();
        if (/^\d{5}$/.test(val)){
          zip = val;
          zipCol = col; // 다음 행부터 이 컬럼 사용
          break;
        }
      }
    }
    
    // 지역 정보 저장 (우편번호가 없을 때 사용)
    const si = siCol ? normalizeSiName((r[siCol] || '').toString().trim()) : '';
    const gu = guCol ? (r[guCol] || '').toString().trim() : '';
    const dong = dongCol ? (r[dongCol] || '').toString().trim() : '';
    
    // 시세 값 정제 (따옴표 제거 및 숫자만 추출)
    const cleanPrice = (v) => {
      if (!v) return '';
      const s = String(v).trim();
      // 따옴표 제거 ("307500" -> 307500)
      const cleaned = s.replace(/^["']+|["']+$/g, '').replace(/[^0-9.]/g, '');
      return cleaned || '';
    };
    
    const saleAreaInfo = getSaleAreaInfo(saleAreaCol ? r[saleAreaCol] : '');
    const rec = { 
      price: cleanPrice(r.kb_price || r.kb_price_1F || ''), 
      price1F: cleanPrice(r.kb_price_1F || ''), 
      priceStd: cleanPrice(r.kb_price || ''), 
      zip,
      si,
      gu,
      dong,
      sale_area_raw: saleAreaInfo.raw,
      sale_area_norm: saleAreaInfo.norm,
      sale_area_num: saleAreaInfo.num
    };
    if (!idx.has(key)) idx.set(key, [rec]);
    else idx.get(key).push(rec);
  }
  
  // 디버깅: 우편번호 로드 통계
  let zipCount = 0;
  for (const [k, v] of idx.entries()){
    for (const rec of getKbRecs(v)) {
      if (rec && rec.zip && rec.zip.trim()) zipCount++;
    }
  }
  console.log('KB 시세 로드 완료:', {
    total: idx.size,
    withZip: zipCount,
    zipCol: zipCol || '(자동 감지)',
    headers: headers
  });
  
  state.kbIndex = idx;
  return idx;
}

function openPostcode(){
  try {
    // 애니메이션 효과
    const card = $('#step-address');
    if (card) {
      card.style.transform = 'scale(0.98)';
      setTimeout(() => {
        card.style.transform = 'scale(1)';
        card.style.transition = 'transform 0.2s ease';
      }, 50);
    }
    
    resetAll();
    new daum.Postcode({
      oncomplete: function(data){
        $('#si').value = (data.sido||'').trim();
        $('#gu').value = (data.sigungu||'').trim();
        $('#dong').value = (data.bname||'').trim();
        $('#road').value = (data.roadname||'').trim();
        $('#roadNo').value = (data.roadAddress||'').split(' ').slice(-1)[0]||'';
        if (!$('#aptName').value){ $('#aptName').value = (data.buildingName||'').trim(); }
      }
    }).open();
  } catch (error) {
    console.error('주소 검색 오류:', error);
    alert(`주소 검색 오류: ${error.message || '알 수 없는 오류'}`);
  }
}

async function lookupArea(){
  try {
    // 로딩 애니메이션 시작
    const btn = $('#lookupArea');
    const originalText = btn?.textContent || '';
    if (btn) {
      btn.textContent = '조회 중...';
      btn.disabled = true;
      btn.classList.add('loading');
    }
    
    await loadUnits();
    const si = normalizeSiName($('#si').value);
    const gu = $('#gu').value.trim();
    const dong = $('#dong').value.trim();
    let apt = $('#aptName').value.trim();
    const bldg = $('#bldgDong').value.trim();
    const ho = $('#ho').value.trim();
    const road = $('#road').value.trim();
    const bno = ($('#roadNo').value||'').trim();

  const need = [];
  if (!si) need.push('시/도');
  if (!gu) need.push('구/군');
  if (!dong) need.push('동');
  if (!bldg) need.push('동(건물)');
  if (!ho) need.push('호수');
  if (need.length){ alert(need.join(', ') + ' 입력이 필요합니다'); return; }

  const { unitIndex, unitIndexNorm, unitAddrToApt } = state;
  // 1) 정확 매칭
  let k = [si,gu,dong,apt,bldg,ho].join('|');
  let rec = unitIndex?.get(k);
  // 2) 정규화 매칭
  if (!rec || !Number.isFinite(rec.area)){
    const kN = [si,gu,dong,normalizeApt(apt),bldg,ho].join('|');
    rec = unitIndexNorm?.get(kN);
  }
  // 3) 주소→아파트명 후보 보정 후 재시도
  if ((!rec || !Number.isFinite(rec.area)) && road && bno){
    const k2 = [si,gu,dong,road,bno].join('|');
    const cands = unitAddrToApt?.get(k2);
    if (cands && cands.size){
      const target = normalizeApt(apt);
      let picked = null;
      for (const name of cands){ if (normalizeApt(name) === target) { picked = name; break; } }
      if (!picked) picked = [...cands][0];
      if (picked){
        k = [si,gu,dong,picked,bldg,ho].join('|');
        rec = unitIndex?.get(k);
        if (!rec || !Number.isFinite(rec.area)){
          const kN2 = [si,gu,dong,normalizeApt(picked),bldg,ho].join('|');
          rec = unitIndexNorm?.get(kN2);
        }
        if (!apt) $('#aptName').value = picked;
      }
    }
  }
  // 4) 동/호 단일 후보
  if (!rec || !Number.isFinite(rec.area)){
    let only = null; let count = 0;
    for (const [kk, vv] of unitIndex||[]){
      const [si2,gu2,dong2,apt2,bldg2,ho2] = kk.split('|');
      if (si2===si && gu2===gu && dong2===dong && sameNum(bldg2,bldg) && sameNum(ho2,ho)){
        only = vv; count++;
        if (count>1) break;
      }
    }
    if (count===1) rec = only;
  }

    if (rec && Number.isFinite(rec.area)){
      $('#area').value = Number(rec.area).toFixed(2);
      // 추가 정보 저장 (fetchKB에서 사용)
      if (rec.zip) window.__unitZip = rec.zip;
      if (rec.lot_no) window.__unitLotNo = rec.lot_no;
      if (rec.road_name) window.__unitRoadName = rec.road_name;
      if (rec.building_main_no) window.__unitBuildingNo = rec.building_main_no;
      if (rec.supply_area_raw) window.__unitSupplyAreaRaw = rec.supply_area_raw;
      if (Number.isFinite(rec.supply_area_num)) window.__unitSupplyAreaNum = rec.supply_area_num;
    } else {
      console.warn('KB 미니앱: 전용면적 미매칭', { si, gu, dong, apt, bldg, ho, road, bno });
      alert('전용면적을 찾지 못했습니다. 아파트명/동/호, 도로명/번호를 확인해 주세요.');
    }
  } catch (error) {
    console.error('전용면적 조회 오류:', error);
    alert(`전용면적 조회 오류: ${error.message || '알 수 없는 오류'}`);
  } finally {
    // 로딩 애니메이션 종료
    const btn = $('#lookupArea');
    if (btn) {
      btn.textContent = '전용면적 조회';
      btn.disabled = false;
      btn.classList.remove('loading');
    }
  }
}

async function fetchKB(){
  try {
    // 로딩 애니메이션 시작
    const btn = $('#fetchKB');
    const originalText = btn?.textContent || '';
    if (btn) {
      btn.textContent = '조회 중...';
      btn.disabled = true;
      btn.classList.add('loading');
    }
    
    const apt = $('#aptName').value.trim();
    const ho = $('#ho').value.trim();
    const areaRaw = $('#area').value.trim();
    if (!apt || !areaRaw) {
      alert('아파트명/면적을 확인하세요');
      return; // finally는 실행됨
    }
    const areaInfo = parseAreaInput(areaRaw);
    const area = areaInfo.exclusiveArea;
    if (!Number.isFinite(area)) {
      alert('전용면적을 확인하세요');
      return;
    }
  
  // 단지 정보에서 우편번호 찾기 (없으면 자동 조회)
  let unitZip = (window.__unitZip||'').toString().trim();
  if (!unitZip){
    // 단지 정보에서 우편번호 찾기
    await loadUnits();
    const si = normalizeSiName($('#si').value);
    const gu = $('#gu').value.trim();
    const dong = $('#dong').value.trim();
    const bldg = $('#bldgDong').value.trim();
    const hoForLookup = $('#ho').value.trim();
    
    if (si && gu && dong && bldg && hoForLookup){
      const { unitIndex, unitIndexNorm } = state;
      // 1) 정확 매칭
      let k = [si,gu,dong,apt,bldg,hoForLookup].join('|');
      let rec = unitIndex?.get(k);
      // 2) 정규화 매칭
      if (!rec || !Number.isFinite(rec.area)){
        const kN = [si,gu,dong,normalizeApt(apt),bldg,hoForLookup].join('|');
        rec = unitIndexNorm?.get(kN);
      }
      if (rec && rec.zip) {
        unitZip = rec.zip;
        window.__unitZip = unitZip; // 저장
      }
      if (rec && rec.supply_area_raw) {
        window.__unitSupplyAreaRaw = rec.supply_area_raw;
        if (Number.isFinite(rec.supply_area_num)) window.__unitSupplyAreaNum = rec.supply_area_num;
      }
    }
  }
  
  const idx = await loadKB();
  
  // key 변수 미리 정의 (디버깅용)
  const key = buildKey(apt, area);
  
  // 단지 정보에서 지역 정보 가져오기
  const si = normalizeSiName($('#si').value);
  const gu = $('#gu').value.trim();
  const dong = $('#dong').value.trim();
  
  // UNIT 데이터에서 추가 정보 가져오기
  await loadUnits();
  const unitLotNo = (window.__unitLotNo||'').toString().trim();
  const unitRoadName = (window.__unitRoadName||'').toString().trim();
  const unitBuildingNo = (window.__unitBuildingNo||'').toString().trim();
  const unitSupplyAreaRaw = (window.__unitSupplyAreaRaw||'').toString().trim();
  let targetSaleArea = areaInfo.saleArea;
  if ((!targetSaleArea.norm && !Number.isFinite(targetSaleArea.num)) && unitSupplyAreaRaw) {
    targetSaleArea = getSaleAreaInfo(unitSupplyAreaRaw);
  }
  
  // 사용자 제안 우선순위로 매칭
  let rec = null;
  let matchMethod = '';
  
  // 1순위: 우편번호(post_code) + 면적
  if (unitZip){
    // 디버깅: KB 시세의 우편번호 샘플 확인
    const zipSamples = new Set();
    const zipSamplesWithDetails = []; // 상세 정보 포함
    for (const [k, v] of idx.entries()){
      for (const rec of getKbRecs(v)) {
        if (rec && rec.zip) {
          const zip = (rec.zip||'').toString().trim();
          if (zip) {
            zipSamples.add(zip);
            const [n, a] = k.split('|');
            zipSamplesWithDetails.push({
              zip: zip,
              zipLength: zip.length,
              zipType: typeof zip,
              apartment: n,
              area: a
            });
            if (zipSamples.size >= 10) break; // 최대 10개만
          }
        }
      }
      if (zipSamples.size >= 10) break;
    }
    console.log('🔍 KB 시세 우편번호 샘플 (간단):', Array.from(zipSamples));
    console.log('🔍 KB 시세 우편번호 샘플 (상세, 첫 10개):', zipSamplesWithDetails.slice(0, 10));
    console.log('🔍 찾는 우편번호:', unitZip, '(타입:', typeof unitZip, ', 길이:', unitZip.length, ')');
    
    // 우편번호 비교 테스트 - 다양한 형식으로 검색
    const testZips = ['06337', '6337', '06337 ', ' 06337', '06337\n'];
    const testMatches = [];
    for (const [k, v] of idx.entries()){
      for (const rec of getKbRecs(v)) {
        if (rec && rec.zip) {
          const zip = (rec.zip||'').toString().trim();
          if (testZips.includes(zip) || zip === '06337' || zip === '6337') {
            const [n, a] = k.split('|');
            testMatches.push({ 
              zip: zip, 
              zipLength: zip.length,
              apartment: n, 
              area: a,
              rawZip: JSON.stringify(rec.zip) // 원본 값 확인
            });
            if (testMatches.length >= 10) break;
          }
        }
      }
      if (testMatches.length >= 10) break;
    }
    console.log('🔍 우편번호 06337/6337 검색 테스트:', testMatches);
    
    // 모든 우편번호 중에서 06337과 유사한 것 찾기
    const similarZips = [];
    for (const zip of zipSamples) {
      if (zip.includes('06337') || zip.includes('6337') || zip.replace(/^0+/, '') === '6337') {
        similarZips.push(zip);
        if (similarZips.length >= 10) break;
      }
    }
    console.log('🔍 06337과 유사한 우편번호:', similarZips);
    
    // 실제 KB 시세에서 우편번호가 있는 레코드 확인
    let zipValueCount = 0;
    let emptyZipCount = 0;
    let zipValueSamples = [];
    for (const [k, v] of idx.entries()){
      for (const rec of getKbRecs(v)) {
        if (rec) {
          const zip = (rec.zip||'').toString().trim();
          if (zip) {
            zipValueCount++;
            if (zipValueSamples.length < 5) {
              zipValueSamples.push({ key: k, zip: zip, raw: JSON.stringify(rec.zip) });
            }
          } else {
            emptyZipCount++;
          }
        }
      }
    }
    console.log('🔍 KB 시세 우편번호 통계:', {
      총레코드: idx.size,
      우편번호있음: zipValueCount,
      우편번호없음: emptyZipCount,
      우편번호샘플: zipValueSamples
    });
    
    // 우편번호 + 동일 전용면적 (정확 매칭) - 아파트명 무시
    // 동일 면적에 여러 시세가 있으면 가장 낮은 가격 선택
    let best = null; 
    let minDiff = Infinity;
    let matchedKey = '';
    let zipMatchCount = 0; // 디버깅용
    const candidates = []; // 동일 면적 후보들
    
    for (const [k, v] of idx.entries()){
      for (const rec of getKbRecs(v)) {
        if (!rec) continue;
        const kbZip = (rec.zip||'').toString().trim();
        
        // 우편번호 비교
        if (kbZip === unitZip) {
          zipMatchCount++;
          
          const [n, a] = k.split('|');
          const kbArea = Number(a);
          const areaDiff = Math.abs(kbArea - area);
          
          // 정확히 동일한 면적
          if (areaDiff < 0.01){
            candidates.push({ key: k, rec, areaDiff: 0 });
          }
          
          // ±5㎡ 허용 범위 내에서 가장 가까운 면적
          if (areaDiff <= 5 && areaDiff < minDiff){
            minDiff = areaDiff;
          }
        }
      }
    }
    
    // 동일 면적 후보가 있으면 가장 낮은 가격 선택
    if (candidates.length > 0) {
      const is1F = /^1\d{2}$/.test(String(ho||''));
      candidates.sort((a, b) => compareCandidatesBySaleArea(a, b, targetSaleArea, is1F));
      best = candidates[0].rec;
      matchedKey = candidates[0].key;
      minDiff = 0;
    } else if (minDiff < Infinity) {
      // 정확 매칭은 없지만 ±5㎡ 범위 내 후보가 있는 경우
      const is1F = /^1\d{2}$/.test(String(ho||''));
      const nearCandidates = [];
      for (const [k, v] of idx.entries()) {
        for (const rec of getKbRecs(v)) {
          if (!rec) continue;
          const kbZip = (rec.zip||'').toString().trim();
          if (kbZip === unitZip) {
            const [n, a] = k.split('|');
            const kbArea = Number(a);
            const areaDiff = Math.abs(kbArea - area);
            if (areaDiff <= 5) {
              nearCandidates.push({ key: k, rec, areaDiff });
            }
          }
        }
      }
      if (nearCandidates.length > 0) {
        nearCandidates.sort((a, b) => {
          if (a.areaDiff !== b.areaDiff) return a.areaDiff - b.areaDiff; // 면적 차이 작은 것 우선
          return compareCandidatesBySaleArea(a, b, targetSaleArea, is1F);
        });
        best = nearCandidates[0].rec;
        matchedKey = nearCandidates[0].key;
        minDiff = nearCandidates[0].areaDiff;
      }
    }
    
    if (best) {
      rec = best;
      matchMethod = '우편번호 + 면적';
      // 매칭된 시세 정보 출력 (디버깅)
      const [matchedName, matchedArea] = matchedKey.split('|');
      console.log('✅ 우편번호 기반 매칭 성공:', {
        방법: matchMethod,
        우편번호: unitZip,
        찾는면적: area,
        매칭된아파트명: matchedName,
        매칭된면적: matchedArea,
        면적차이: minDiff.toFixed(2),
        시세: best.price || best.priceStd || best.price1F,
        시세상세: {
          priceStd: best.priceStd,
          price1F: best.price1F,
          price: best.price
        }
      });
    } else {
      // 우편번호가 있지만 매칭 실패
      console.warn('⚠️ 우편번호 기반 매칭 실패:', {
        우편번호: unitZip,
        찾는면적: area,
        우편번호일치레코드수: zipMatchCount,
        메시지: zipMatchCount === 0 ? 'KB 시세에 해당 우편번호가 없음' : `면적(${area}) 매칭 실패`
      });
      
      // 디버깅: 우편번호가 일치하는 레코드가 있는지 확인
      if (zipMatchCount === 0) {
        console.log('❌ 우편번호 일치하는 레코드가 없습니다. KB 시세 우편번호 샘플:', Array.from(zipSamples));
        console.log('ℹ️ 지역 정보 기반 매칭으로 폴백합니다.');
      } else {
        console.log(`⚠️ 우편번호는 일치하지만 면적(${area}) 매칭 실패. 일치하는 레코드 수: ${zipMatchCount}`);
        console.log('ℹ️ 지역 정보 기반 매칭으로 폴백합니다.');
      }
    }
  }
  
  // 2순위: 도로명 + 건물번호로 UNIT 필터링 후, 그 결과로 KB CSV 필터링
  // (KB CSV에는 도로명 정보가 없으므로, UNIT에서 같은 도로명+건물번호를 가진 아파트들의 우편번호/지역으로 KB CSV 필터링)
  if (!rec && unitRoadName && unitBuildingNo && si && gu && dong){
    console.log('🔍 도로명+건물번호 기반 매칭 시도:', { road: unitRoadName, building: unitBuildingNo, si, gu, dong });
    
    const { unitRoadIndex } = state;
    const roadKey = [si, gu, dong, unitRoadName, unitBuildingNo].join('|');
    const roadMatches = unitRoadIndex?.get(roadKey);
    
    if (roadMatches && roadMatches.size > 0) {
      // 같은 도로명+건물번호를 가진 UNIT들의 우편번호와 지역 정보 수집
      const candidateZips = new Set();
      const candidateAreas = new Set();
      for (const match of roadMatches) {
        if (match.zip) candidateZips.add(match.zip);
        if (Number.isFinite(match.area)) candidateAreas.add(match.area);
      }
      
      console.log('🔍 도로명+건물번호 매칭 후보:', { 
        우편번호후보: Array.from(candidateZips), 
        면적후보: Array.from(candidateAreas) 
      });
      
      // KB CSV에서 우편번호 또는 면적이 일치하는 것 찾기
      // 동일 면적에 여러 시세가 있으면 가장 낮은 가격 선택
      const candidates = [];
      const is1F = /^1\d{2}$/.test(String(ho||''));
      
      for (const [k, v] of idx.entries()) {
        for (const rec of getKbRecs(v)) {
          if (!rec) continue;
          const kbZip = (rec.zip||'').toString().trim();
          const [n, a] = k.split('|');
          const kbArea = Number(a);
          const areaDiff = Math.abs(kbArea - area);
          
          // 우편번호가 후보에 포함되고 면적이 일치하는 경우
          if (candidateZips.has(kbZip) && areaDiff < 0.01) {
            candidates.push({ key: k, rec, areaDiff: 0 });
          }
          
          // 우편번호가 후보에 포함되고 면적이 ±5㎡ 범위 내
          if (candidateZips.has(kbZip) && areaDiff <= 5) {
            candidates.push({ key: k, rec, areaDiff });
          }
        }
      }
      
      let best = null;
      let minDiff = Infinity;
      let matchedKey = '';
      
      if (candidates.length > 0) {
        // 면적 차이 작은 것 우선, 동일 면적이면 공급면적/가격 기준
        candidates.sort((a, b) => {
          if (a.areaDiff !== b.areaDiff) return a.areaDiff - b.areaDiff;
          return compareCandidatesBySaleArea(a, b, targetSaleArea, is1F);
        });
        best = candidates[0].rec;
        matchedKey = candidates[0].key;
        minDiff = candidates[0].areaDiff;
      }
      
      if (best) {
        rec = best;
        matchMethod = '도로명+건물번호 → 우편번호 + 면적';
        const [matchedName, matchedArea] = matchedKey.split('|');
        console.log('✅ 도로명+건물번호 기반 매칭 성공:', {
          방법: matchMethod,
          도로명: unitRoadName,
          건물번호: unitBuildingNo,
          찾는면적: area,
          매칭된아파트명: matchedName,
          매칭된면적: matchedArea,
          면적차이: minDiff.toFixed(2),
          시세: best.price || best.priceStd || best.price1F
        });
      }
    }
  }
  
  // 3순위: 지번(lot_main_no + lot_sub_no)으로 UNIT 필터링 후, 그 결과로 KB CSV 필터링
  // (KB CSV에는 지번 정보가 없으므로, UNIT에서 같은 지번을 가진 아파트들의 우편번호/지역으로 KB CSV 필터링)
  if (!rec && unitLotNo && si && gu && dong){
    console.log('🔍 지번 기반 매칭 시도:', { lot_no: unitLotNo, si, gu, dong });
    
    const { unitLotIndex } = state;
    const lotKey = [si, gu, dong, unitLotNo].join('|');
    const lotMatches = unitLotIndex?.get(lotKey);
    
    if (lotMatches && lotMatches.size > 0) {
      // 같은 지번을 가진 UNIT들의 우편번호와 지역 정보 수집
      const candidateZips = new Set();
      const candidateAreas = new Set();
      for (const match of lotMatches) {
        if (match.zip) candidateZips.add(match.zip);
        if (Number.isFinite(match.area)) candidateAreas.add(match.area);
      }
      
      console.log('🔍 지번 매칭 후보:', { 
        우편번호후보: Array.from(candidateZips), 
        면적후보: Array.from(candidateAreas) 
      });
      
      // KB CSV에서 우편번호 또는 면적이 일치하는 것 찾기
      // 동일 면적에 여러 시세가 있으면 가장 낮은 가격 선택
      const candidates = [];
      const is1F = /^1\d{2}$/.test(String(ho||''));
      
      for (const [k, v] of idx.entries()) {
        for (const rec of getKbRecs(v)) {
          if (!rec) continue;
          const kbZip = (rec.zip||'').toString().trim();
          const [n, a] = k.split('|');
          const kbArea = Number(a);
          const areaDiff = Math.abs(kbArea - area);
          
          // 우편번호가 후보에 포함되고 면적이 일치하는 경우
          if (candidateZips.has(kbZip) && areaDiff < 0.01) {
            candidates.push({ key: k, rec, areaDiff: 0 });
          }
          
          // 우편번호가 후보에 포함되고 면적이 ±5㎡ 범위 내
          if (candidateZips.has(kbZip) && areaDiff <= 5) {
            candidates.push({ key: k, rec, areaDiff });
          }
        }
      }
      
      let best = null;
      let minDiff = Infinity;
      let matchedKey = '';
      
      if (candidates.length > 0) {
        // 면적 차이 작은 것 우선, 동일 면적이면 공급면적/가격 기준
        candidates.sort((a, b) => {
          if (a.areaDiff !== b.areaDiff) return a.areaDiff - b.areaDiff;
          return compareCandidatesBySaleArea(a, b, targetSaleArea, is1F);
        });
        best = candidates[0].rec;
        matchedKey = candidates[0].key;
        minDiff = candidates[0].areaDiff;
      }
      
      if (best) {
        rec = best;
        matchMethod = '지번 → 우편번호 + 면적';
        const [matchedName, matchedArea] = matchedKey.split('|');
        console.log('✅ 지번 기반 매칭 성공:', {
          방법: matchMethod,
          지번: unitLotNo,
          찾는면적: area,
          매칭된아파트명: matchedName,
          매칭된면적: matchedArea,
          면적차이: minDiff.toFixed(2),
          시세: best.price || best.priceStd || best.price1F
        });
      }
    }
  }
  
  // 4순위: 지역(시/구/동) + 면적 매칭 (아파트명 무시)
  if (!rec && si && gu && dong){
    console.log('🔍 지역 정보 기반 매칭 시도:', { si, gu, dong });
    
    let best = null;
    let minDiff = Infinity;
    let regionMatchCount = 0; // 디버깅용
    let matchedKey = '';
    const candidates = []; // 동일 면적 후보들
    const is1F = /^1\d{2}$/.test(String(ho||''));
    
    for (const [k, v] of idx.entries()){
      for (const rec of getKbRecs(v)) {
        if (!rec) continue;
        
        // 지역 정보 매칭 (시/구/동)
        const kbSi = normalizeSiName((rec.si||'').toString().trim());
        const kbGu = (rec.gu||'').toString().trim();
        const kbDong = (rec.dong||'').toString().trim();
        
        // 지역이 일치하지 않으면 스킵
        if (kbSi && kbSi !== si) continue;
        if (kbGu && kbGu !== gu) continue;
        if (kbDong && kbDong !== dong) continue;
        
        regionMatchCount++;
        
        const [n, a] = k.split('|');
        const kbArea = Number(a);
        const areaDiff = Math.abs(kbArea - area);
        
        // 정확히 동일한 면적
        if (areaDiff < 0.01){
          candidates.push({ key: k, rec, areaDiff: 0 });
        }
        
        // ±5㎡ 허용 범위 내에서 가장 가까운 면적
        if (areaDiff <= 5){
          candidates.push({ key: k, rec, areaDiff });
          if (areaDiff < minDiff) minDiff = areaDiff;
        }
      }
    }
    
    // 동일 면적 후보가 있으면 가장 낮은 가격 선택
    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        if (a.areaDiff !== b.areaDiff) return a.areaDiff - b.areaDiff; // 면적 차이 작은 것 우선
        return compareCandidatesBySaleArea(a, b, targetSaleArea, is1F);
      });
      best = candidates[0].rec;
      minDiff = candidates[0].areaDiff;
      matchedKey = candidates[0].key;
    }
    
    if (best) {
      rec = best;
      matchMethod = '지역(시/구/동) + 면적';
      // 매칭된 시세 정보 출력 (디버깅)
      const [matchedName, matchedArea] = (matchedKey || '').split('|');
      console.log('✅ 지역 정보 기반 매칭 성공:', {
        방법: matchMethod,
        지역: `${si} ${gu} ${dong}`,
        찾는면적: area,
        매칭된아파트명: matchedName,
        매칭된면적: matchedArea,
        면적차이: minDiff.toFixed(2),
        시세: best.price || best.priceStd || best.price1F,
        시세상세: {
          priceStd: best.priceStd,
          price1F: best.price1F,
          price: best.price
        }
      });
    } else {
      console.warn('⚠️ 지역 정보 기반 매칭 실패:', {
        지역: `${si} ${gu} ${dong}`,
        찾는면적: area,
        지역일치레코드수: regionMatchCount
      });
      
      // 지역 정보 샘플 확인
      const regionSamples = [];
      for (const [k, v] of idx.entries()){
        for (const rec of getKbRecs(v)) {
          if (rec && (rec.si || rec.gu || rec.dong)) {
            regionSamples.push({
              si: rec.si || '(없음)',
              gu: rec.gu || '(없음)',
              dong: rec.dong || '(없음)',
              apartment: k.split('|')[0]
            });
            if (regionSamples.length >= 5) break;
          }
        }
        if (regionSamples.length >= 5) break;
      }
      console.log('🔍 KB 시세 지역 정보 샘플:', regionSamples);
    }
  }
  
  // 5순위: 아파트명 + 면적 매칭 (최후의 수단)
  if (!rec){
    const is1F = /^1\d{2}$/.test(String(ho||''));
    const directRecs = getKbRecs(idx.get(key));
    rec = pickBestRecord(directRecs, targetSaleArea, is1F);
    if (!rec){
      const nKey = `${normalizeApt(apt)}|${area.toFixed(2)}`;
      const normRecs = getKbRecs(idx.get(nKey));
      rec = pickBestRecord(normRecs, targetSaleArea, is1F);
    }
    // 이름 기반 근사 (±5㎡)
    // 동일 면적에 여러 시세가 있으면 가장 낮은 가격 선택
    if (!rec){
      const targetName = normalizeApt(apt);
      const candidates = [];
      const is1F = /^1\d{2}$/.test(String(ho||''));
      
      for (const [k, v] of idx.entries()){
        const [n, a] = k.split('|');
        if (normalizeApt(n) !== targetName) continue;
        const diff = Math.abs(Number(a) - area);
        if (diff <= 5){
          for (const rec of getKbRecs(v)) {
            candidates.push({ key: k, rec, areaDiff: diff });
          }
        }
      }
      
      if (candidates.length > 0) {
        // 면적 차이 작은 것 우선, 동일 면적이면 공급면적/가격 기준
        candidates.sort((a, b) => {
          if (a.areaDiff !== b.areaDiff) return a.areaDiff - b.areaDiff;
          return compareCandidatesBySaleArea(a, b, targetSaleArea, is1F);
        });
        const picked = candidates[0];
        rec = picked.rec;
        matchMethod = '아파트명 + 면적';
        // 매칭된 시세 정보 출력 (디버깅)
        const [matchedName, matchedArea] = picked.key.split('|');
        console.log('✅ 이름 기반 매칭 성공:', {
          방법: matchMethod,
          찾는아파트명: apt,
          찾는면적: area,
          매칭된아파트명: matchedName,
          매칭된면적: matchedArea,
          면적차이: picked.areaDiff.toFixed(2),
          시세: rec.price || rec.priceStd || rec.price1F,
          시세상세: {
            priceStd: rec.priceStd,
            price1F: rec.price1F,
            price: rec.price
          }
        });
      }
    }
  }
  
  // 매칭 성공 시 최종 확인
  if (rec){
    const matchedKey = findKeyByRecord(idx, rec);
    const [matchedName, matchedArea] = matchedKey.split('|');
    console.log('📊 최종 매칭 결과:', {
      매칭방법: matchMethod || '(직접 매칭)',
      입력아파트명: apt,
      입력면적: area,
      단지정보우편번호: unitZip || '(없음)',
      매칭된KB아파트명: matchedName,
      매칭된KB면적: matchedArea,
      매칭된시세: rec.price || rec.priceStd || rec.price1F,
      시세상세: {
        priceStd: rec.priceStd || '(없음)',
        price1F: rec.price1F || '(없음)',
        price: rec.price || '(없음)'
      },
      KB시세우편번호: rec.zip || '(없음)',
      KB시세지역: rec.si && rec.gu && rec.dong ? `${rec.si} ${rec.gu} ${rec.dong}` : '(없음)'
    });
  }
  
  if (!rec){
    // 디버깅 정보 출력
    console.warn('KB 미니앱: 시세 미매칭', { 
      apt, 
      area, 
      key, 
      normalizedKey: `${normalizeApt(apt)}|${area.toFixed(2)}`,
      unitZip: unitZip || '(없음)',
      idxSize: idx.size,
      sampleKeys: Array.from(idx.keys()).slice(0, 5)
    });
    
    // 우편번호가 있으면 해당 우편번호의 KB 시세 목록 출력 (디버깅)
    if (unitZip){
      const zipMatches = [];
      const zipMatchesByArea = [];
      for (const [k, v] of idx.entries()){
        for (const rec of getKbRecs(v)) {
          const kbZip = (rec.zip||'').toString().trim();
          if (kbZip === unitZip){
            const [n, a] = k.split('|');
            const kbArea = Number(a);
            const areaDiff = Math.abs(kbArea - area);
            zipMatches.push({ 
              key: k, 
              name: n, 
              area: kbArea, 
              areaDiff: areaDiff.toFixed(2), 
              zip: rec.zip, 
              price: rec.price || rec.priceStd 
            });
            // 해당 면적과 가까운 것들만 별도 저장
            if (areaDiff <= 5) {
              zipMatchesByArea.push({ 
                key: k, 
                name: n, 
                area: kbArea, 
                areaDiff: areaDiff.toFixed(2), 
                zip: rec.zip, 
                price: rec.price || rec.priceStd 
              });
            }
            if (zipMatches.length >= 20) break; // 최대 20개
          }
        }
        if (zipMatches.length >= 20) break;
      }
      console.log('동일 우편번호 KB 시세 목록 (전체):', zipMatches);
      console.log('동일 우편번호 KB 시세 목록 (±5㎡):', zipMatchesByArea);
      console.log('찾는 면적:', area, '우편번호:', unitZip);
    }
    
    text($('#kbResult'), `KB 시세를 찾지 못했습니다${unitZip ? ` (우편번호: ${unitZip})` : ''}`);
    $('#kbResult').className = 'muted error';
    return;
  }
    // 1층 여부 간단 판정(100~199호 가정)
    const is1F = /^1\d{2}$/.test(String(ho||''));
    
    // 시세 값 정제 (따옴표 제거 및 숫자만 추출)
    const cleanPriceValue = (v) => {
      if (!v) return '';
      const s = String(v).trim();
      // 따옴표 제거 ("307500" -> 307500)
      const cleaned = s.replace(/^["']+|["']+$/g, '').replace(/[^0-9.]/g, '');
      return cleaned || '';
    };
    
    const rawPrice1F = rec.price1F || '';
    const rawPriceStd = rec.priceStd || '';
    const price1F = cleanPriceValue(rawPrice1F);
    const priceStd = cleanPriceValue(rawPriceStd);
    const price = is1F ? (price1F || priceStd) : (priceStd || price1F);
    
    // 디버깅: 시세 값 확인
    console.log('💰 시세 출력 디버깅:', {
      호수: ho,
      is1F: is1F,
      rawPrice1F: rawPrice1F,
      rawPrice1F_타입: typeof rawPrice1F,
      price1F: price1F,
      rawPriceStd: rawPriceStd,
      rawPriceStd_타입: typeof rawPriceStd,
      priceStd: priceStd,
      선택된price: price,
      선택된price_타입: typeof price,
      선택된price_숫자변환: Number(price)
    });
    
    const pretty = formatEokCheonFromManwon(price);
    console.log('💰 포맷 결과:', {
      입력값: price,
      입력값_숫자변환: Number(price),
      포맷결과: pretty,
      최종출력: pretty || price + '만원'
    });
    
    text($('#kbResult'), `KB 시세: ${pretty||price+'만원'}`);
    $('#kbResult').className = 'muted success';
  } catch (error) {
    console.error('KB 시세 조회 오류:', error);
    text($('#kbResult'), `KB 시세 조회 오류: ${error.message || '알 수 없는 오류'}`);
    $('#kbResult').className = 'muted error';
  } finally {
    // 로딩 애니메이션 종료
    const btn = $('#fetchKB');
    if (btn) {
      btn.textContent = '시세조회';
      btn.disabled = false;
      btn.classList.remove('loading');
    }
  }
}

// 이벤트 바인딩
$('#openPostcode').addEventListener('click', openPostcode);
$('#lookupArea').addEventListener('click', () => lookupArea());
$('#fetchKB').addEventListener('click', () => fetchKB());

// 헤더 탭 클릭 시 같은 동작 수행 + 초기화 + 애니메이션
function addTabAnimation(element, callback) {
  if (!element) return;
  
  // 눌러지는 효과 (mousedown/touchstart)
  element.addEventListener('mousedown', () => {
    element.style.transform = 'translateY(2px) scale(0.98)';
    element.style.transition = 'transform 0.1s ease';
  });
  
  element.addEventListener('mouseup', () => {
    element.style.transform = 'translateY(0) scale(1)';
    setTimeout(() => {
      element.style.transition = '';
    }, 100);
  });
  
  element.addEventListener('mouseleave', () => {
    element.style.transform = 'translateY(0) scale(1)';
    element.style.transition = '';
  });
  
  // 터치 디바이스 지원
  element.addEventListener('touchstart', () => {
    element.style.transform = 'translateY(2px) scale(0.98)';
    element.style.transition = 'transform 0.1s ease';
  });
  
  element.addEventListener('touchend', () => {
    element.style.transform = 'translateY(0) scale(1)';
    setTimeout(() => {
      element.style.transition = '';
    }, 100);
  });
  
  element.addEventListener('click', () => {
    callback();
  });
}

const h2Address = document.querySelector('#step-address h2');
const h2Area = document.querySelector('#step-area h2');
const h2KB = document.querySelector('#step-kb h2');
if (h2Address) addTabAnimation(h2Address, () => { resetAll(); openPostcode(); });
if (h2Area) addTabAnimation(h2Area, () => lookupArea());
if (h2KB) addTabAnimation(h2KB, () => fetchKB());

// 스플래시 스크린 제어
function hideSplash() {
  const splash = document.getElementById('splash-screen');
  const main = document.getElementById('main-content');
  if (splash) {
    splash.classList.add('hidden');
    setTimeout(() => {
      splash.style.display = 'none';
      if (main) main.style.display = 'block';
    }, 300);
  } else if (main) {
    main.style.display = 'block';
  }
}

// 페이지 로드 시 스플래시 표시 후 숨김
window.addEventListener('DOMContentLoaded', () => {
  // 스플래시 스크린이 제대로 표시되는지 확인
  const splash = document.getElementById('splash-screen');
  const logo = document.querySelector('.splash-logo-img');
  if (splash) {
    console.log('✓ 스플래시 스크린 요소 발견');
    if (logo) {
      console.log('✓ 로고 이미지 요소 발견:', logo.src, logo.tagName);
      // 이미지 로드 상태 확인
      if (logo.complete) {
        console.log('✓ 로고 이미지 로드 완료');
      } else {
        logo.addEventListener('load', () => console.log('✓ 로고 이미지 로드 완료'));
        logo.addEventListener('error', () => console.error('✗ 로고 이미지 로드 실패:', logo.src));
      }
    } else {
      console.warn('⚠️ 로고 이미지 요소를 찾을 수 없습니다');
    }
  } else {
    console.warn('⚠️ 스플래시 스크린 요소를 찾을 수 없습니다');
  }
  
  // 최소 3초는 스플래시 표시 (로딩 시간 포함)
  const minDisplayTime = 3000;
  const startTime = Date.now();
  
  // 모든 리소스 로드 완료 대기
  window.addEventListener('load', () => {
    const elapsed = Date.now() - startTime;
    const remainingTime = Math.max(0, minDisplayTime - elapsed);
    setTimeout(hideSplash, remainingTime);
  });
  
  // 최대 5초 후에는 강제로 숨김
  setTimeout(hideSplash, 5000);
});

// Service Worker 등록
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js')
      .then((registration) => {
        console.log('Service Worker 등록 성공:', registration.scope);
      })
      .catch((error) => {
        console.log('Service Worker 등록 실패:', error);
      });
  });
}


