const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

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

// 상태 관리
const state = {
  kbIndex: null,
  unitsIndexed: false,
  unitIndex: null,
  unitIndexNorm: null,
  unitAddrToApt: null
};

const JEONSE_LIMITS = Object.freeze({
  HF: 440000000,   // 4.4억원
  HUG: 400000000,  // 4억원
  SGI: 500000000   // 5억원
});
const DEFAULT_HUG_SGI_RATE = 4.0; // %
const ONE_HOUSE_LIMIT = 200000000; // 2억원 (1주택자 최대대출한도)
const SEOUL_GYEONGGI_MAX_DEPOSIT = 700000000; // 7억원 (서울, 경기권 최대보증금)

// 전세대출 한도 계산 변수 (서버에서 로드)
let jeonseLimitSettings = {
  hfDebtRate: 27,    // 한국은행 부채추정률 (기본값)
  hugDebtRate: 5.5,  // 한국주택금융공사 추정금리 (기본값)
  sgiDebtRate: 5.5   // 한국주택금융공사 추정금리 (기본값)
};

// 담보대출 금리 우대 변수 (서버에서 로드)
let mortgageBenefitSettings = {
  salary50w: 0.1,
  autoTransfer3: 0.1,
  savings10w: 0.1
};

const addressSections = {
  jeonse: {
    si: '#aptSi',
    gu: '#aptGu',
    dong: '#aptDong',
    road: '#aptRoad',
    roadNo: '#aptRoadNo',
    aptName: '#aptName',
    bldg: '#aptBldgDong',
    ho: '#aptHo',
    areaInput: '#aptArea',
    kbInput: '#kbPrice',
    resultDiv: '#kbPriceResult',
    unitZipKey: '__unitZip',
    buttons: {
      search: '#searchAptAddress',
      lookupArea: '#lookupAptArea',
      fetchKB: '#fetchKBPrice'
    },
    labels: {
      lookupArea: '전용면적 조회',
      fetchKB: 'KB시세 조회'
    }
  },
  mortgage: {
    si: '#mortgageSi',
    gu: '#mortgageGu',
    dong: '#mortgageDong',
    road: '#mortgageRoad',
    roadNo: '#mortgageRoadNo',
    aptName: '#mortgageAptName',
    bldg: '#mortgageBldgDong',
    ho: '#mortgageHo',
    areaInput: '#mortgageAptArea',
    kbInput: '#mortgageKbPrice',
    resultDiv: '#mortgageKbPriceResult',
    unitZipKey: '__unitZipMortgage',
    buttons: {
      search: '#mortgageSearchAddress',
      lookupArea: '#mortgageLookupArea',
      fetchKB: '#mortgageFetchKBPrice'
    },
    labels: {
      lookupArea: '전용면적 조회',
      fetchKB: 'KB시세 조회'
    }
  }
};

function getEl(selector) {
  return selector ? document.querySelector(selector) : null;
}

function getValue(selector) {
  const el = getEl(selector);
  return el ? el.value : '';
}

function setValue(selector, value) {
  const el = getEl(selector);
  if (el) el.value = value;
}

function setupAddressSection(config) {
  const searchBtn = getEl(config.buttons.search);
  if (searchBtn) {
    searchBtn.addEventListener('click', () => openPostcodeFor(config));
  }
  const lookupBtn = getEl(config.buttons.lookupArea);
  if (lookupBtn) {
    lookupBtn.addEventListener('click', () => lookupAreaFor(config));
  }
  const fetchBtn = getEl(config.buttons.fetchKB);
  if (fetchBtn) {
    fetchBtn.addEventListener('click', () => fetchKBFor(config));
  }
}

Object.values(addressSections).forEach(setupAddressSection);

// 서버에서 전세대출 한도 설정 로드
async function loadJeonseLimitSettings() {
  try {
    const response = await fetch('/api/jeonse-limit');
    if (response.ok) {
      const data = await response.json();
      if (data.success && data.data) {
        jeonseLimitSettings = {
          hfDebtRate: data.data.hfDebtRate || 27,
          hugDebtRate: data.data.hugDebtRate || 5.5,
          sgiDebtRate: data.data.sgiDebtRate || 5.5
        };
      }
    }
  } catch (error) {
    console.error('전세대출 한도 설정 로드 실패:', error);
    // 기본값 사용
  }
}

// 담보대출 우대금리 설정 로드
async function loadMortgageBenefitSettings() {
  try {
    const response = await fetch('/api/mortgage-benefits');
    if (response.ok) {
      const data = await response.json();
      if (data.success && data.data) {
        mortgageBenefitSettings = {
          salary50w: data.data.salary50w ?? 0.1,
          autoTransfer3: data.data.autoTransfer3 ?? 0.1,
          savings10w: data.data.savings10w ?? 0.1
        };
      }
    }
  } catch (error) {
    console.error('담보대출 우대금리 설정 로드 실패:', error);
  } finally {
    updateMortgageBenefitSummary();
  }
}

function formatLoanAmountKRW(amount){
  if (!Number.isFinite(amount) || amount <= 0) return '0원';
  if (amount >= 100000000) {
    const eok = amount / 100000000;
    const rounded = Math.round(eok * 10) / 10;
    return `${String(rounded).replace(/\.0$/, '')}억`;
  }
  if (amount >= 10000) {
    return `${Math.round(amount / 10000).toLocaleString()}만원`;
  }
  return `${Math.round(amount).toLocaleString()}원`;
}

function buildJeonseFormula(text){
  return text.replace(/\s+/g, ' ').trim();
}

// 유틸리티 함수들
function normalizeSiName(si) {
  const s = (si || '').trim();
  if (s === '서울' || s === '서울시') return '서울특별시';
  return s;
}

function normalizeApt(s) {
  return (s || '').replace(/아파트/gi, '').replace(/apt/gi, '').replace(/\s+/g, '').trim();
}

function buildKey(name, area) {
  return `${normalizeApt(name)}|${Number(area).toFixed(2)}`;
}

function digits(x) {
  return (x || '').toString().replace(/[^0-9]/g, '');
}

function sameNum(a, b) {
  return digits(a) === digits(b);
}

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return { headers: [], rows: [] };
  
  function parseCSVLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const nextChar = line[i + 1];
      
      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  }
  
  const headers = parseCSVLine(lines[0]);
  const rows = lines.slice(1).map(l => {
    const cols = parseCSVLine(l);
    const o = {};
    headers.forEach((h, i) => o[h] = (cols[i] || '').trim());
    return o;
  });
  return { headers, rows };
}

// UNIT 인덱스 로딩
async function loadUnits() {
  if (state.unitsIndexed) return;
  try {
    const resp = await fetch('/units/index.csv', { cache: 'no-store' });
    if (!resp.ok) {
      state.unitsIndexed = true;
      return;
    }
    const text = await resp.text();
    const { rows } = parseCSV(text);
    const idx = new Map();
    const idxNorm = new Map();
    const addrMap = new Map();
    
    for (const r of rows) {
      const si = normalizeSiName(r.address_si || '');
      const gu = (r.address_gu || '').trim();
      const dong = (r.address_dong || '').trim();
      const apt = (r.apartment_name || '').trim();
      const bldg = (r.dong || '').toString().trim();
      const ho = (r.ho || '').toString().trim();
      const area = Number(r.exclusive_area_m2);
      const road = (r.road_name || '').trim();
      const bno = (r.building_main_no || '').toString().trim();
      const zip = (r.zip || r['우편번호'] || r.postcode || r.post_code || '').toString().trim();
      
      if (apt && si && gu && dong && bldg && ho && Number.isFinite(area)) {
        const k = [si, gu, dong, apt, bldg, ho].join('|');
        if (!idx.has(k)) idx.set(k, { area, zip });
        const kN = [si, gu, dong, normalizeApt(apt), bldg, ho].join('|');
        if (!idxNorm.has(kN)) idxNorm.set(kN, { area, zip });
      }
      if (si && gu && dong && road && bno) {
        const k2 = [si, gu, dong, road, bno].join('|');
        if (!addrMap.has(k2)) addrMap.set(k2, new Set());
        if (apt) addrMap.get(k2).add(apt);
      }
    }
    
    state.unitIndex = idx;
    state.unitIndexNorm = idxNorm;
    state.unitAddrToApt = addrMap;
    state.unitsIndexed = true;
  } catch (e) {
    console.error('UNIT 인덱스 로딩 실패:', e);
    state.unitsIndexed = true;
  }
}

// KB 시세 인덱스 로딩
async function loadKB() {
  if (state.kbIndex) return state.kbIndex;
  
  try {
    const resp = await fetch('/kb/latest.csv', { cache: 'no-store' });
    if (!resp.ok) throw new Error('KB 최신 CSV 불러오기 실패');
    const text = await resp.text();
    const { headers, rows } = parseCSV(text);
    const nameCol = headers.includes('apt_name') ? 'apt_name' : (headers.includes('apartment_name') ? 'apartment_name' : '');
    const areaCol = 'exclusive_area_m2';
    
    const siCol = headers.find(h => h.includes('address_si') || h.includes('si_do')) || '';
    const guCol = headers.find(h => h.includes('address_gu') || h.includes('si_gun_gu')) || '';
    const dongCol = headers.find(h => h.includes('address_dong') || h.includes('dong')) || '';
    
    let zipCol = null;
    for (const col of ['우편번호', 'zip', 'postcode', 'post_code', '우편', 'postal_code', 'postalcode']) {
      if (headers.includes(col)) {
        zipCol = col;
        break;
      }
    }
    
    const idx = new Map();
    for (const r of rows) {
      const name = r[nameCol] || '';
      const area = parseFloat(r[areaCol]);
      if (!name || !Number.isFinite(area)) continue;
      const key = buildKey(name, area);
      
      let zip = '';
      if (zipCol) {
        zip = (r[zipCol] || '').toString().trim();
      }
      
      const si = siCol ? normalizeSiName((r[siCol] || '').toString().trim()) : '';
      const gu = guCol ? (r[guCol] || '').toString().trim() : '';
      const dong = dongCol ? (r[dongCol] || '').toString().trim() : '';
      
      const cleanPrice = (v) => {
        if (!v) return '';
        const s = String(v).trim();
        return s.replace(/^["']+|["']+$/g, '').replace(/[^0-9.]/g, '');
      };
      
      idx.set(key, {
        price: cleanPrice(r.kb_price || r.kb_price_1F || ''),
        price1F: cleanPrice(r.kb_price_1F || ''),
        priceStd: cleanPrice(r.kb_price || ''),
        zip,
        si,
        gu,
        dong
      });
    }
    
    state.kbIndex = idx;
    return idx;
  } catch (e) {
    console.error('KB 시세 로딩 실패:', e);
    throw e;
  }
}

function updateMortgageBenefitSummary() {
  const summary = $('#mortgageBenefitSummary');
  const checkboxes = document.querySelectorAll('#mortgageMvpBenefits input[type="checkbox"]');
  let count = 0;
  checkboxes.forEach(cb => {
    if (cb.checked) count += 1;
  });
  if (summary) summary.textContent = `선택 우대 항목: ${count}개`;
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function updateMortgageLtvDisplay() {
  const collateral = toNumber($('#mortgageCollateralValue')?.value);
  const desired = toNumber($('#mortgageDesiredLoan')?.value);
  const ltv = collateral > 0 ? (desired / collateral) * 100 : 0;
  const ltvEl = $('#mortgageLtvDisplay');
  if (ltvEl) ltvEl.value = collateral > 0 ? ltv.toFixed(2) : '';
}

function getMortgageBenefitInputs() {
  const benefits = {};
  document.querySelectorAll('#mortgageMvpBenefits input[type="checkbox"]').forEach(cb => {
    const key = cb.dataset.benefitKey;
    if (key) benefits[key] = cb.checked;
  });
  return benefits;
}

function buildMortgageSearchPayload() {
  return {
    credit_score: toNumber($('#mortgageCreditScore')?.value),
    annual_income: toNumber($('#mortgageAnnualIncome')?.value),
    job_type: $('#mortgageJobType')?.value || 'employee',
    house_count: toNumber($('#mortgageHouseCount')?.value),
    dsr: toNumber($('#mortgageDsr')?.value),
    collateral_value: toNumber($('#mortgageCollateralValue')?.value),
    desired_loan: toNumber($('#mortgageDesiredLoan')?.value),
    loan_purpose: $('#mortgageLoanPurpose')?.value || 'purchase',
    benefits: getMortgageBenefitInputs()
  };
}

function renderMortgageSearchResults(data) {
  const container = $('#mortgageSearchResults');
  if (!container) return;
  const grid = container.querySelector('.calculation-results-grid');
  if (!grid) return;

  container.classList.remove('hidden');

  if (!data || !Array.isArray(data.results) || data.results.length === 0) {
    grid.innerHTML = `
      <div class="result-item mortgage-result-ineligible">
        <div class="label">검색 결과</div>
        <div class="value">없음</div>
        <div class="rule-note">조건에 맞는 상품이 없습니다.</div>
      </div>
    `;
    return;
  }

  grid.innerHTML = data.results.map(item => {
    const statusText = item.eligible ? '가능' : '조건미달';
    const reasons = (item.reasons || []).join(', ') || '사유 없음';
    const rate = item.rate || {};
    const prepayRates = (item.prepayment?.rates || [])
      .map(r => `${r.year}년 ${r.fee}%`)
      .join(', ') || '정보 없음';
    const prepayExemptions = (item.prepayment?.exemptions || []).join(', ') || '없음';
    const benefits = (item.benefits?.available || [])
      .map(b => `${b.checked ? '[O]' : '[ ]'} ${b.name} (-${b.discount}%)`)
      .join('<br>');
    const satisfied = (item.satisfied_rules || [])
      .map(r => r.title)
      .join('<br>') || '없음';
    const failed = (item.failed_rules || [])
      .map(r => `${r.title}: ${r.fail_message}`)
      .join('<br>') || '없음';

    return `
      <div class="result-item ${item.eligible ? 'mortgage-result-eligible' : 'mortgage-result-ineligible'}">
        <div class="mortgage-result-header">
          <div class="label">${item.bank_name} / ${item.product_name}</div>
          <div class="mortgage-result-status">${statusText}</div>
        </div>
        <div class="mortgage-result-section">사유: ${reasons}</div>
        <div class="mortgage-result-section">예상 금리: 기본 ${rate.base_min} ~ ${rate.base_max}% / 우대 적용 ${rate.discounted_min} ~ ${rate.discounted_max}% (${rate.benchmark})</div>
        <div class="mortgage-result-section">중도상환수수료: ${prepayRates} (면제: ${prepayExemptions})</div>
        <div class="mortgage-result-section">우대 체크리스트<br>${benefits}</div>
        <div class="mortgage-result-section">충족 조건<br>${satisfied}</div>
        <div class="mortgage-result-section">미충족 조건<br>${failed}</div>
      </div>
    `;
  }).join('');
}

async function handleMortgageSearch() {
  const container = $('#mortgageSearchResults');
  const grid = container?.querySelector('.calculation-results-grid');
  if (container && grid) {
    container.classList.remove('hidden');
    grid.innerHTML = `<div class="loading">검색 중입니다...</div>`;
  }

  try {
    const payload = buildMortgageSearchPayload();
    const response = await fetch('/api/mortgage-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      throw new Error(`API 오류: ${response.status}`);
    }
    const data = await response.json();
    renderMortgageSearchResults(data);
  } catch (error) {
    if (container && grid) {
      container.classList.remove('hidden');
      grid.innerHTML = `
        <div class="result-item mortgage-result-ineligible">
          <div class="label">검색 오류</div>
          <div class="value">실패</div>
          <div class="rule-note">잠시 후 다시 시도해주세요.</div>
        </div>
      `;
    }
    console.error('주담대 검색 오류:', error);
  }
}

// 대출 유형 선택 이벤트
$('#loanType').addEventListener('change', (e) => {
  const loanType = e.target.value;
  const mortgageSection = $('#mortgageSection');
  const jeonseSection = $('#jeonseSection');
  const businessSection = $('#businessSection');
  
  // 모든 섹션 숨기기
  mortgageSection.classList.add('hidden');
  jeonseSection.classList.add('hidden');
  businessSection.classList.add('hidden');
  
  // 선택된 유형에 따라 해당 섹션 표시
  if (loanType === 'mortgage') {
    mortgageSection.classList.remove('hidden');
  } else if (loanType === 'jeonse') {
    jeonseSection.classList.remove('hidden');
  } else if (loanType === 'business') {
    businessSection.classList.remove('hidden');
  }
});

async function openPostcodeFor(config) {
  try {
    new daum.Postcode({
      oncomplete: function(data) {
        setValue(config.si, (data.sido || '').trim());
        setValue(config.gu, (data.sigungu || '').trim());
        setValue(config.dong, (data.bname || '').trim());
        setValue(config.road, (data.roadname || '').trim());
        const roadNo = (data.roadAddress || '').split(' ').slice(-1)[0] || '';
        setValue(config.roadNo, roadNo);
        const aptInput = getEl(config.aptName);
        if (aptInput && !aptInput.value) {
          aptInput.value = (data.buildingName || '').trim();
        }
      }
    }).open();
  } catch (error) {
    console.error('주소 검색 오류:', error);
    alert(`주소 검색 오류: ${error.message || '알 수 없는 오류'}`);
  }
}

async function lookupAreaFor(config) {
  const btn = getEl(config.buttons.lookupArea);
  const originalText = btn?.textContent || '';
  if (btn) {
    btn.textContent = '조회 중...';
    btn.disabled = true;
    btn.classList.add('loading');
  }
  try {
    await loadUnits();
    const si = normalizeSiName(getValue(config.si));
    const gu = getValue(config.gu).trim();
    const dong = getValue(config.dong).trim();
    const apt = getValue(config.aptName).trim();
    const bldg = getValue(config.bldg).trim();
    const ho = getValue(config.ho).trim();
    const road = getValue(config.road).trim();
    const bno = getValue(config.roadNo).trim();

    const need = [];
    if (!si) need.push('시/도');
    if (!gu) need.push('구/군');
    if (!dong) need.push('동');
    if (!bldg) need.push('동(건물)');
    if (!ho) need.push('호수');
    if (need.length) {
      alert(need.join(', ') + ' 입력이 필요합니다');
      return;
    }

    const { unitIndex, unitIndexNorm, unitAddrToApt } = state;
    let k = [si, gu, dong, apt, bldg, ho].join('|');
    let rec = unitIndex?.get(k);

    if (!rec || !Number.isFinite(rec.area)) {
      const kN = [si, gu, dong, normalizeApt(apt), bldg, ho].join('|');
      rec = unitIndexNorm?.get(kN);
    }

    if ((!rec || !Number.isFinite(rec.area)) && road && bno) {
      const k2 = [si, gu, dong, road, bno].join('|');
      const cands = unitAddrToApt?.get(k2);
      if (cands && cands.size) {
        const target = normalizeApt(apt);
        let picked = null;
        for (const name of cands) {
          if (normalizeApt(name) === target) {
            picked = name;
            break;
          }
        }
        if (!picked) picked = [...cands][0];
        if (picked) {
          k = [si, gu, dong, picked, bldg, ho].join('|');
          rec = unitIndex?.get(k);
          if (!rec || !Number.isFinite(rec.area)) {
            const kN2 = [si, gu, dong, normalizeApt(picked), bldg, ho].join('|');
            rec = unitIndexNorm?.get(kN2);
          }
          if (!apt) setValue(config.aptName, picked);
        }
      }
    }

    if (!rec || !Number.isFinite(rec.area)) {
      let only = null;
      let count = 0;
      for (const [kk, vv] of unitIndex || []) {
        const [si2, gu2, dong2, apt2, bldg2, ho2] = kk.split('|');
        if (si2 === si && gu2 === gu && dong2 === dong && sameNum(bldg2, bldg) && sameNum(ho2, ho)) {
          only = vv;
          count++;
          if (count > 1) break;
        }
      }
      if (count === 1) rec = only;
    }

    if (rec && Number.isFinite(rec.area)) {
      setValue(config.areaInput, Number(rec.area).toFixed(2));
      if (rec.zip && config.unitZipKey) window[config.unitZipKey] = rec.zip;
    } else {
      alert('전용면적을 찾지 못했습니다. 아파트명/동/호, 도로명/번호를 확인해 주세요.');
    }
  } catch (error) {
    console.error('전용면적 조회 오류:', error);
    alert(`전용면적 조회 오류: ${error.message || '알 수 없는 오류'}`);
  } finally {
    if (btn) {
      btn.textContent = config.labels.lookupArea;
      btn.disabled = false;
      btn.classList.remove('loading');
    }
  }
}

async function fetchKBFor(config) {
  const btn = getEl(config.buttons.fetchKB);
  const resultDiv = getEl(config.resultDiv);
  const originalText = btn?.textContent || '';
  if (btn) {
    btn.textContent = '조회 중...';
    btn.disabled = true;
    btn.classList.add('loading');
  }
  if (resultDiv) {
    resultDiv.textContent = '';
    resultDiv.className = 'muted';
  }
  try {
    const apt = getValue(config.aptName).trim();
    const areaRaw = getValue(config.areaInput).trim();
    if (!apt || !areaRaw) {
      alert('아파트명/면적을 확인하세요');
      return;
    }
    const area = Number(areaRaw);
    const unitZipKey = config.unitZipKey || '__unitZip';
    let unitZip = (window[unitZipKey] || '').toString().trim();
    if (!unitZip) {
      await loadUnits();
      const si = normalizeSiName(getValue(config.si));
      const gu = getValue(config.gu).trim();
      const dong = getValue(config.dong).trim();
      const bldg = getValue(config.bldg).trim();
      const ho = getValue(config.ho).trim();

      if (si && gu && dong && bldg && ho) {
        const { unitIndex, unitIndexNorm } = state;
        let k = [si, gu, dong, apt, bldg, ho].join('|');
        let rec = unitIndex?.get(k);
        if (!rec || !Number.isFinite(rec.area)) {
          const kN = [si, gu, dong, normalizeApt(apt), bldg, ho].join('|');
          rec = unitIndexNorm?.get(kN);
        }
        if (rec && rec.zip) {
          unitZip = rec.zip;
          window[unitZipKey] = unitZip;
        }
      }
    }

    const idx = await loadKB();
    const key = buildKey(apt, area);
    const si = normalizeSiName(getValue(config.si));
    const gu = getValue(config.gu).trim();
    const dong = getValue(config.dong).trim();

    let rec = null;
    let matchMethod = '';

    if (unitZip) {
      let best = null;
      let minDiff = Infinity;
      for (const [k, v] of idx.entries()) {
        if (!v) continue;
        const kbZip = (v.zip || '').toString().trim();
        if (kbZip === unitZip) {
          const [n, a] = k.split('|');
          const kbArea = Number(a);
          const areaDiff = Math.abs(kbArea - area);
          if (areaDiff < 0.01) {
            best = v;
            minDiff = 0;
            break;
          }
          if (areaDiff <= 5 && areaDiff < minDiff) {
            minDiff = areaDiff;
            best = v;
          }
        }
      }
      if (best) {
        rec = best;
        matchMethod = '우편번호 + 면적';
      }
    }

    if (!rec) {
      const directRec = idx.get(key);
      if (directRec) {
        rec = directRec;
        matchMethod = '아파트명 + 면적';
      }
    }

    if (!rec && si && gu && dong) {
      let best = null;
      let minDiff = Infinity;
      for (const [k, v] of idx.entries()) {
        if (!v) continue;
        const [n, a] = k.split('|');
        const kbArea = Number(a);
        const areaDiff = Math.abs(kbArea - area);
        if (v.si === si && v.gu === gu && v.dong === dong && areaDiff <= 5 && areaDiff < minDiff) {
          minDiff = areaDiff;
          best = v;
        }
      }
      if (best) {
        rec = best;
        matchMethod = '지역 + 면적';
      }
    }

    if (rec && (rec.price || rec.priceStd || rec.price1F)) {
      const price = rec.price || rec.priceStd || rec.price1F || '0';
      const priceNum = Number(price);
      const priceFormatted = priceNum.toLocaleString('ko-KR');
      setValue(config.kbInput, priceFormatted);
      if (resultDiv) {
        resultDiv.textContent = `KB시세 조회 완료: ${priceFormatted}만원 (${matchMethod})`;
        resultDiv.className = 'muted success';
      }
    } else {
      setValue(config.kbInput, '');
      if (resultDiv) {
        resultDiv.textContent = 'KB시세를 찾지 못했습니다. 주소와 면적을 확인해 주세요.';
        resultDiv.className = 'muted error';
      }
    }
  } catch (error) {
    console.error('KB시세 조회 오류:', error);
    if (resultDiv) {
      resultDiv.textContent = `KB시세 조회 오류: ${error.message || '알 수 없는 오류'}`;
      resultDiv.className = 'muted error';
    }
  } finally {
    if (btn) {
      btn.textContent = config.labels.fetchKB;
      btn.disabled = false;
      btn.classList.remove('loading');
    }
  }
}

// 서울/경기권 판단 함수
function isSeoulOrGyeonggi(si) {
  const normalized = normalizeSiName(si);
  return normalized === '서울특별시' || normalized === '경기도';
}

/**
 * Python API를 통한 전세대출 한도 계산
 */
async function calculateJeonseLimitAPI(provider, params) {
  try {
    const response = await fetch('/api/loan/calculate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        product_type: 'jeonse',
        principal: 400000000, // 기본값 (한도 계산에는 영향 없음)
        annual_rate: 3.5,
        years: 30,
        repayment_type: 'amortized',
        income_self: params.incomeSelf,
        income_spouse: params.incomeSpouse,
        debt_self: params.debtSelf,
        debt_spouse: params.debtSpouse,
        jeonse_deposit: params.jeonseDeposit,
        kb_price: params.kbPrice,
        household_count: params.householdCount,
        priority_debt: params.priorityDebt,
        region_si: params.regionSi,
        has_benefit_boost: params.hasBenefitBoost,
        provider: provider
      })
    });

    if (!response.ok) {
      throw new Error(`API 오류: ${response.status}`);
    }

    const data = await response.json();
    if (data.jeonse_limit) {
      return data.jeonse_limit;
    }
    throw new Error('응답에 jeonse_limit이 없습니다.');
  } catch (error) {
    console.error(`Python API 호출 실패 (${provider}):`, error);
    throw error;
  }
}

/**
 * 전세대출 한도 계산 (Python API 사용)
 */
async function calculateJeonseLimits() {
  const resultBox = $('#calculationResults');
  if (!resultBox) return;

  // 로딩 상태 표시
  const gridContainer = resultBox.querySelector('.calculation-results-grid');
  if (gridContainer) {
    gridContainer.innerHTML = '<div class="loading">계산 중...</div>';
  } else {
    resultBox.innerHTML = '<div class="loading">계산 중...</div>';
  }
  resultBox.classList.remove('hidden');

  const incomeSelf = Number($('#selfIncome').value || 0);
  const incomeSpouse = Number($('#spouseIncome').value || 0);
  const debtSelf = Number($('#selfDebt').value || 0);
  const debtSpouse = Number($('#spouseDebt').value || 0);
  const jeonseDeposit = Number($('#jeonseDeposit').value || 0);
  const kbPrice = Number(($('#kbPrice').value || '').replace(/,/g, '')) || 0;
  // 주택보유수 (부부 합산) - 드롭다운에서 선택값 처리
  const householdCountValue = $('#householdCount').value || '0';
  const householdCount = householdCountValue === '5 이상' ? 5 : Number(householdCountValue);
  const priorityDebt = Number($('#priorityDebt').value || 0);
  const aptSi = $('#aptSi').value.trim();
  
  const benefitCheckboxes = Array.from(document.querySelectorAll('.benefit-checklist input[type="checkbox"]'));
  const activeBenefits = benefitCheckboxes
    .filter(cb => cb.checked)
    .map(cb => cb.dataset.label || cb.parentElement?.textContent?.trim() || '특별 대상');
  const hasBenefitBoost = activeBenefits.length > 0;
  const multiplier = hasBenefitBoost ? 4.5 : 4;
  const ratePercent = DEFAULT_HUG_SGI_RATE;

  if (!Number.isFinite(incomeSelf) || incomeSelf < 0 || !Number.isFinite(incomeSpouse) || incomeSpouse < 0) {
    alert('본인과 배우자의 연소득을 확인해주세요.');
    resultBox.innerHTML = '';
    resultBox.classList.add('hidden');
    return;
  }
  if (!Number.isFinite(debtSelf) || debtSelf < 0 || !Number.isFinite(debtSpouse) || debtSpouse < 0) {
    alert('본인과 배우자의 부채 금액을 확인해주세요.');
    resultBox.innerHTML = '';
    resultBox.classList.add('hidden');
    return;
  }

  const totalIncomeWon = (incomeSelf + incomeSpouse) * 10000;
  const totalDebtWon = (debtSelf + debtSpouse) * 10000;
  if (totalIncomeWon <= 0) {
    alert('최소 한 명 이상의 연소득을 입력해주세요.');
    resultBox.innerHTML = '';
    resultBox.classList.add('hidden');
    return;
  }

  // Python API 호출을 위한 파라미터
  const apiParams = {
    incomeSelf,
    incomeSpouse,
    debtSelf,
    debtSpouse,
    jeonseDeposit,
    kbPrice,
    householdCount,
    priorityDebt,
    regionSi: aptSi,
    hasBenefitBoost
  };

  try {
    // Python API로 각 상품별 계산 (병렬 호출)
    const [hfResult, hugResult, sgiResult] = await Promise.all([
      calculateJeonseLimitAPI('HF', apiParams).catch(() => null),
      calculateJeonseLimitAPI('HUG', apiParams).catch(() => null),
      calculateJeonseLimitAPI('SGI', apiParams).catch(() => null)
    ]);

    // API 결과가 모두 실패한 경우 기존 로직으로 fallback
    if (!hfResult && !hugResult && !sgiResult) {
      console.warn('Python API 호출 실패, 기존 계산 로직 사용');
      calculateJeonseLimitsLocal();
      return;
    }

    // API 결과로 UI 구성
    const cards = [];
    const jeonseDepositWon = jeonseDeposit * 10000;
    const isSeoulGyeonggi = isSeoulOrGyeonggi(aptSi);
    const priorityDebtWon = priorityDebt * 10000;

    // HF 결과 처리
    if (hfResult) {
      const hfNotes = [];
      if (hfResult.amount >= hfResult.cap - 1000) hfNotes.push('최대한도(4.4억원) 적용');
      if (isSeoulGyeonggi && jeonseDepositWon > SEOUL_GYEONGGI_MAX_DEPOSIT) {
        hfNotes.push('서울/경기권 최대보증금 7억 제한');
      }
      if (householdCount === 1 && hfResult.amount >= ONE_HOUSE_LIMIT - 1000) {
        hfNotes.push('1주택자 최대대출한도 2억 적용');
      }
      const deposit80Percent = jeonseDepositWon * 0.8;
      const kbPrice80Percent = kbPrice * 10000 * 0.8;
      let collateral80Percent = Infinity;
      if (deposit80Percent > 0 && kbPrice80Percent > 0) {
        collateral80Percent = Math.min(deposit80Percent, kbPrice80Percent);
      } else if (deposit80Percent > 0) {
        collateral80Percent = deposit80Percent;
      } else if (kbPrice80Percent > 0) {
        collateral80Percent = kbPrice80Percent;
      }
      if (collateral80Percent < Infinity) {
        const appliedLimit = Math.max(0, collateral80Percent - priorityDebtWon);
        if (hfResult.amount >= appliedLimit - 1000) {
          hfNotes.push('보증금/KB시세 80% 제한 적용');
        }
      }

      const multiplierLabel = hasBenefitBoost ? '4.5' : '4';
      cards.push({
        key: 'HF',
        name: 'HF · 주택금융공사 보증서',
        amount: hfResult.amount,
        cap: hfResult.cap,
        formula: buildJeonseFormula(hfResult.formula || `((소득 × ${multiplierLabel}배) - (부채 × ${jeonseLimitSettings.hfDebtRate}%)) ÷ 90%`),
        notes: hfNotes
      });
    }

    // HUG 결과 처리
    if (hugResult) {
      const hugNotes = [];
      if (hugResult.amount >= hugResult.cap - 1000) hugNotes.push('최대한도(4억원) 적용');
      if (isSeoulGyeonggi && jeonseDepositWon > SEOUL_GYEONGGI_MAX_DEPOSIT) {
        hugNotes.push('서울/경기권 최대보증금 7억 제한');
      }
      if (householdCount === 1 && hugResult.amount >= ONE_HOUSE_LIMIT - 1000) {
        hugNotes.push('1주택자 최대대출한도 2억 적용');
      }
      const deposit80Percent = jeonseDepositWon * 0.8;
      const kbPrice80Percent = kbPrice * 10000 * 0.8;
      let collateral80Percent = Infinity;
      if (deposit80Percent > 0 && kbPrice80Percent > 0) {
        collateral80Percent = Math.min(deposit80Percent, kbPrice80Percent);
      } else if (deposit80Percent > 0) {
        collateral80Percent = deposit80Percent;
      } else if (kbPrice80Percent > 0) {
        collateral80Percent = kbPrice80Percent;
      }
      if (collateral80Percent < Infinity) {
        const appliedLimit = Math.max(0, collateral80Percent - priorityDebtWon);
        if (hugResult.amount >= appliedLimit - 1000) {
          hugNotes.push('보증금/KB시세 80% 제한 적용');
        }
      }

      cards.push({
        key: 'HUG',
        name: 'HUG · 주택도시보증공사',
        amount: hugResult.amount,
        cap: hugResult.cap,
        formula: buildJeonseFormula(hugResult.formula || `((소득 × 40%) - (부채 × ${jeonseLimitSettings.hugDebtRate}%)) ÷ 금리(${ratePercent}%)`),
        notes: hugNotes
      });
    }

    // SGI 결과 처리
    if (sgiResult) {
      const sgiNotes = [];
      if (sgiResult.amount >= sgiResult.cap - 1000) sgiNotes.push('최대한도(5억원) 적용');
      if (householdCount === 1 && sgiResult.amount >= ONE_HOUSE_LIMIT - 1000) {
        sgiNotes.push('1주택자 최대대출한도 2억 적용');
      }
      const deposit80Percent = jeonseDepositWon * 0.8;
      const kbPrice80Percent = kbPrice * 10000 * 0.8;
      let collateral80Percent = Infinity;
      if (deposit80Percent > 0 && kbPrice80Percent > 0) {
        collateral80Percent = Math.min(deposit80Percent, kbPrice80Percent);
      } else if (deposit80Percent > 0) {
        collateral80Percent = deposit80Percent;
      } else if (kbPrice80Percent > 0) {
        collateral80Percent = kbPrice80Percent;
      }
      if (collateral80Percent < Infinity) {
        const appliedLimit = Math.max(0, collateral80Percent - priorityDebtWon);
        if (sgiResult.amount >= appliedLimit - 1000) {
          sgiNotes.push('보증금/KB시세 80% 제한 적용');
        }
      }

      cards.push({
        key: 'SGI',
        name: 'SGI · 서울보증보험',
        amount: sgiResult.amount,
        cap: sgiResult.cap,
        formula: buildJeonseFormula(sgiResult.formula || `((소득 × 40%) - (부채 × ${jeonseLimitSettings.sgiDebtRate}%)) ÷ 금리(${ratePercent}%)`),
        notes: sgiNotes
      });
    }

    // 실패한 상품은 기존 로직으로 계산
    if (!hfResult || !hugResult || !sgiResult) {
      console.warn('일부 상품 API 호출 실패, 기존 계산 로직으로 보완');
      const localResults = calculateJeonseLimitsLocal();
      if (!hfResult && localResults.hf) cards.push(localResults.hf);
      if (!hugResult && localResults.hug) cards.push(localResults.hug);
      if (!sgiResult && localResults.sgi) cards.push(localResults.sgi);
    }

    // UI 업데이트
    displayJeonseResults(cards, activeBenefits);

  } catch (error) {
    console.error('전세대출 계산 오류:', error);
    alert('계산 중 오류가 발생했습니다. 기존 계산 로직을 사용합니다.');
    calculateJeonseLimitsLocal();
  }
}

/**
 * 전세대출 결과 표시 함수
 */
function displayJeonseResults(cards, activeBenefits) {
  const resultBox = $('#calculationResults');
  if (!resultBox) return;

  const gridContainer = resultBox.querySelector('.calculation-results-grid');
  if (!gridContainer) {
    // 기존 구조 호환성
    const listHtml = cards.map(card => {
      const noteText = card.notes.filter(Boolean).join(' · ');
      return `
        <div class="result-item">
          <div class="label">${card.name}</div>
          <div class="value">${formatLoanAmountKRW(card.amount)}</div>
          <p class="rule-formula">${card.formula}</p>
          <p class="rule-note">최대 ${formatLoanAmountKRW(card.cap)}</p>
          ${noteText ? `<p class="rule-note">${noteText}</p>` : ''}
        </div>
      `;
    }).join('');

    const benefitSummary = activeBenefits.length
      ? `<div class="benefit-summary">선택된 특별 대상: ${activeBenefits.join(', ')} · HF 배수 4.5배 적용</div>`
      : '';

    resultBox.innerHTML = `
      <div class="calculation-results-grid">${listHtml}</div>
      ${benefitSummary}
    `;
  } else {
    // 새로운 구조
    const listHtml = cards.map(card => {
      const noteText = card.notes.filter(Boolean).join(' · ');
      return `
        <div class="result-item">
          <div class="label">${card.name}</div>
          <div class="value">${formatLoanAmountKRW(card.amount)}</div>
          <p class="rule-formula">${card.formula}</p>
          <p class="rule-note">최대 ${formatLoanAmountKRW(card.cap)}</p>
          ${noteText ? `<p class="rule-note">${noteText}</p>` : ''}
        </div>
      `;
    }).join('');

    gridContainer.innerHTML = listHtml;

    const benefitSummary = activeBenefits.length
      ? `<div class="benefit-summary">선택된 특별 대상: ${activeBenefits.join(', ')} · HF 배수 4.5배 적용</div>`
      : '';

    // benefit-summary가 없으면 추가
    if (!resultBox.querySelector('.benefit-summary')) {
      resultBox.insertAdjacentHTML('beforeend', benefitSummary);
    } else {
      resultBox.querySelector('.benefit-summary').outerHTML = benefitSummary;
    }
  }

  resultBox.classList.remove('hidden');
}

/**
 * 기존 로컬 계산 로직 (fallback용)
 */
function calculateJeonseLimitsLocal() {
  const resultBox = $('#calculationResults');
  if (!resultBox) return;

  const incomeSelf = Number($('#selfIncome').value || 0);
  const incomeSpouse = Number($('#spouseIncome').value || 0);
  const debtSelf = Number($('#selfDebt').value || 0);
  const debtSpouse = Number($('#spouseDebt').value || 0);
  const jeonseDeposit = Number($('#jeonseDeposit').value || 0);
  const kbPrice = Number(($('#kbPrice').value || '').replace(/,/g, '')) || 0;
  const householdCountValue = $('#householdCount').value || '0';
  const householdCount = householdCountValue === '5 이상' ? 5 : Number(householdCountValue);
  const priorityDebt = Number($('#priorityDebt').value || 0);
  const aptSi = $('#aptSi').value.trim();
  
  const benefitCheckboxes = Array.from(document.querySelectorAll('.benefit-checklist input[type="checkbox"]'));
  const activeBenefits = benefitCheckboxes
    .filter(cb => cb.checked)
    .map(cb => cb.dataset.label || cb.parentElement?.textContent?.trim() || '특별 대상');
  const hasBenefitBoost = activeBenefits.length > 0;
  const multiplier = hasBenefitBoost ? 4.5 : 4;
  const ratePercent = DEFAULT_HUG_SGI_RATE;

  const totalIncomeWon = (incomeSelf + incomeSpouse) * 10000;
  const totalDebtWon = (debtSelf + debtSpouse) * 10000;

  const jeonseDepositWon = jeonseDeposit * 10000;
  const kbPriceWon = kbPrice * 10000;
  const deposit80Percent = jeonseDepositWon * 0.8;
  const kbPrice80Percent = kbPriceWon * 0.8;
  
  let collateral80Percent = Infinity;
  if (deposit80Percent > 0 && kbPrice80Percent > 0) {
    collateral80Percent = Math.min(deposit80Percent, kbPrice80Percent);
  } else if (deposit80Percent > 0) {
    collateral80Percent = deposit80Percent;
  } else if (kbPrice80Percent > 0) {
    collateral80Percent = kbPrice80Percent;
  }
  
  const priorityDebtWon = priorityDebt * 10000;
  const isSeoulGyeonggi = isSeoulOrGyeonggi(aptSi);
  const isOneHouse = householdCount === 1;

  const cards = [];
  const multiplierLabel = Number.isInteger(multiplier) ? multiplier.toString() : multiplier.toFixed(1);

  // HF 계산
  const hfDebtRate = jeonseLimitSettings.hfDebtRate / 100;
  const hfRaw = ((totalIncomeWon * multiplier) - (totalDebtWon * hfDebtRate)) / 0.9;
  let hfAmount = Math.max(0, Math.min(JEONSE_LIMITS.HF, hfRaw));
  
  if (collateral80Percent < Infinity) {
    const collateralLimit = Math.max(0, collateral80Percent - priorityDebtWon);
    hfAmount = Math.min(hfAmount, collateralLimit);
  }
  
  if (isSeoulGyeonggi && jeonseDepositWon > SEOUL_GYEONGGI_MAX_DEPOSIT) {
    const maxDepositLimit = Math.max(0, SEOUL_GYEONGGI_MAX_DEPOSIT * 0.8 - priorityDebtWon);
    hfAmount = Math.min(hfAmount, maxDepositLimit);
  }
  
  if (isOneHouse) {
    hfAmount = Math.min(hfAmount, ONE_HOUSE_LIMIT);
  }
  
  hfAmount = Math.min(hfAmount, JEONSE_LIMITS.HF);
  hfAmount = Math.max(0, hfAmount);
  
  const hfNotes = [];
  if (hfRaw > JEONSE_LIMITS.HF) hfNotes.push('최대한도(4.4억원) 적용');
  if (isSeoulGyeonggi && jeonseDepositWon > SEOUL_GYEONGGI_MAX_DEPOSIT) hfNotes.push('서울/경기권 최대보증금 7억 제한');
  if (isOneHouse && hfAmount >= ONE_HOUSE_LIMIT) hfNotes.push('1주택자 최대대출한도 2억 적용');
  if (collateral80Percent < Infinity) {
    const appliedLimit = Math.max(0, collateral80Percent - priorityDebtWon);
    if (hfAmount >= appliedLimit - 1000) hfNotes.push('보증금/KB시세 80% 제한 적용');
  }
  if (hfRaw <= 0) hfNotes.push('부채 대비 소득 부족');
  
  cards.push({
    key: 'HF',
    name: 'HF · 주택금융공사 보증서',
    amount: hfAmount,
    cap: JEONSE_LIMITS.HF,
    formula: buildJeonseFormula(`((소득 × ${multiplierLabel}배) - (부채 × ${jeonseLimitSettings.hfDebtRate}%)) ÷ 90%`),
    notes: hfNotes
  });

  // HUG 계산
  const rateDecimal = ratePercent / 100;
  const hugDebtRate = jeonseLimitSettings.hugDebtRate / 100;
  const numerator = (totalIncomeWon * 0.4) - (totalDebtWon * hugDebtRate);
  let hugRaw = Math.max(0, numerator / rateDecimal);
  let hugAmount = Math.min(JEONSE_LIMITS.HUG, hugRaw);
  
  if (collateral80Percent < Infinity) {
    const collateralLimit = Math.max(0, collateral80Percent - priorityDebtWon);
    hugAmount = Math.min(hugAmount, collateralLimit);
  }
  
  if (isSeoulGyeonggi && jeonseDepositWon > SEOUL_GYEONGGI_MAX_DEPOSIT) {
    const maxDepositLimit = Math.max(0, SEOUL_GYEONGGI_MAX_DEPOSIT * 0.8 - priorityDebtWon);
    hugAmount = Math.min(hugAmount, maxDepositLimit);
  }
  
  if (isOneHouse) {
    hugAmount = Math.min(hugAmount, ONE_HOUSE_LIMIT);
  }
  
  hugAmount = Math.min(hugAmount, JEONSE_LIMITS.HUG);
  hugAmount = Math.max(0, hugAmount);
  
  const hugNotes = [];
  if (hugRaw > JEONSE_LIMITS.HUG) hugNotes.push('최대한도(4억원) 적용');
  if (isSeoulGyeonggi && jeonseDepositWon > SEOUL_GYEONGGI_MAX_DEPOSIT) hugNotes.push('서울/경기권 최대보증금 7억 제한');
  if (isOneHouse && hugAmount >= ONE_HOUSE_LIMIT) hugNotes.push('1주택자 최대대출한도 2억 적용');
  if (collateral80Percent < Infinity) {
    const appliedLimit = Math.max(0, collateral80Percent - priorityDebtWon);
    if (hugAmount >= appliedLimit - 1000) hugNotes.push('보증금/KB시세 80% 제한 적용');
  }
  if (hugRaw <= 0) hugNotes.push('부채 대비 소득 부족');
  
  const hugFormula = buildJeonseFormula(`((소득 × 40%) - (부채 × ${jeonseLimitSettings.hugDebtRate}%)) ÷ 금리(${ratePercent}%)`);
  const sgiFormula = buildJeonseFormula(`((소득 × 40%) - (부채 × ${jeonseLimitSettings.sgiDebtRate}%)) ÷ 금리(${ratePercent}%)`);

  cards.push({
    key: 'HUG',
    name: 'HUG · 주택도시보증공사',
    amount: hugAmount,
    cap: JEONSE_LIMITS.HUG,
    formula: hugFormula,
    notes: hugNotes
  });

  // SGI 계산
  const sgiDebtRate = jeonseLimitSettings.sgiDebtRate / 100;
  const sgiNumerator = (totalIncomeWon * 0.4) - (totalDebtWon * sgiDebtRate);
  let sgiRaw = Math.max(0, sgiNumerator / rateDecimal);
  let sgiAmount = Math.min(JEONSE_LIMITS.SGI, sgiRaw);
  
  if (collateral80Percent < Infinity) {
    const collateralLimit = Math.max(0, collateral80Percent - priorityDebtWon);
    sgiAmount = Math.min(sgiAmount, collateralLimit);
  }
  
  if (isOneHouse) {
    sgiAmount = Math.min(sgiAmount, ONE_HOUSE_LIMIT);
  }
  
  sgiAmount = Math.min(sgiAmount, JEONSE_LIMITS.SGI);
  sgiAmount = Math.max(0, sgiAmount);
  
  const sgiNotes = [];
  if (sgiRaw > JEONSE_LIMITS.SGI) sgiNotes.push('최대한도(5억원) 적용');
  if (isOneHouse && sgiAmount >= ONE_HOUSE_LIMIT) sgiNotes.push('1주택자 최대대출한도 2억 적용');
  if (collateral80Percent < Infinity) {
    const appliedLimit = Math.max(0, collateral80Percent - priorityDebtWon);
    if (sgiAmount >= appliedLimit - 1000) sgiNotes.push('보증금/KB시세 80% 제한 적용');
  }
  if (sgiRaw <= 0) sgiNotes.push('부채 대비 소득 부족');

  cards.push({
    key: 'SGI',
    name: 'SGI · 서울보증보험',
    amount: sgiAmount,
    cap: JEONSE_LIMITS.SGI,
    formula: sgiFormula,
    notes: sgiNotes
  });

  displayJeonseResults(cards, activeBenefits);
  
  // 결과 반환 (fallback용)
  return {
    hf: cards.find(c => c.key === 'HF'),
    hug: cards.find(c => c.key === 'HUG'),
    sgi: cards.find(c => c.key === 'SGI')
  };
}

$('#calculateJeonse').addEventListener('click', calculateJeonseLimits);

/**
 * ChatGPT 답변 텍스트 포맷팅
 * - 마크다운 스타일을 HTML로 변환
 * - 순서 있는 리스트 정리 (숫자가 앞에 오도록)
 * - 줄바꿈 처리
 * - 하위 항목 처리
 */
function formatChatMessage(text) {
  if (!text) return '';
  
  // 먼저 줄바꿈을 기준으로 분리
  const lines = text.split('\n');
  const formattedLines = [];
  let inList = false;
  let listItems = [];
  let currentListItem = null; // 현재 리스트 항목 (하위 항목 포함)
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // 빈 줄 처리
    if (!line) {
      if (currentListItem) {
        listItems.push(currentListItem);
        currentListItem = null;
      }
      if (inList && listItems.length > 0 && !currentListItem) {
        formattedLines.push(`<ol>${listItems.join('')}</ol>`);
        listItems = [];
        inList = false;
      }
      if (!inList) {
        formattedLines.push('<br>');
      }
      continue;
    }
    
    // **숫자. 텍스트** 또는 숫자. 텍스트 형식 (순서 있는 리스트)
    const numberedMatch = line.match(/^\*\*(\d+)\.\s+(.+?)\*\*$/) || 
                          line.match(/^\*(\d+)\.\s+(.+?)\*$/) || 
                          line.match(/^(\d+)\.\s+(.+)$/);
    if (numberedMatch) {
      // 이전 리스트 항목 저장
      if (currentListItem) {
        if (currentListItem.includes('<ul')) {
          currentListItem += '</ul>';
        }
        currentListItem += '</li>';
        listItems.push(currentListItem);
      }
      
      const content = numberedMatch[2] || numberedMatch[3];
      // **텍스트** 처리 (이미 **로 감싸져 있으면 제거)
      const cleanContent = content.replace(/^\*\*(.+?)\*\*$/, '$1');
      const formattedContent = cleanContent
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>');
      
      currentListItem = `<li><strong>${formattedContent}</strong>`;
      inList = true;
      continue;
    }
    
    // 하위 항목 처리 (들여쓰기 또는 - 로 시작)
    if (inList && currentListItem) {
      // - 항목 또는 * 항목 또는 들여쓰기된 항목
      const subItemMatch = line.match(/^[-•*]\s+(.+)$/) || 
                           line.match(/^\s+[-•*]\s+(.+)$/) || 
                           (line.match(/^\s{2,}(.+)$/) && !line.match(/^\d+\./));
      if (subItemMatch) {
        const subContent = subItemMatch[1]
          .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
          .replace(/\*(.+?)\*/g, '<em>$1</em>');
        
        if (!currentListItem.includes('<ul')) {
          currentListItem += '<ul>';
        }
        currentListItem += `<li>${subContent}</li>`;
        continue;
      }
    }
    
    // 리스트가 끝났으면 닫기 (빈 줄이 아닌 일반 텍스트가 나왔을 때)
    if (inList && !line.match(/^[-•*]\s+/) && !line.match(/^\s+[-•*]\s+/) && !line.match(/^\s{2,}/)) {
      if (currentListItem) {
        if (currentListItem.includes('<ul')) {
          currentListItem += '</ul>';
        }
        currentListItem += '</li>';
        listItems.push(currentListItem);
        currentListItem = null;
      }
      
      // 다음 줄이 리스트가 아니면 리스트 닫기
      const nextLine = i < lines.length - 1 ? lines[i + 1].trim() : '';
      const isNextListItem = nextLine.match(/^\*\*?(\d+)\./) || nextLine.match(/^(\d+)\./);
      
      if (!isNextListItem && listItems.length > 0) {
        formattedLines.push(`<ol>${listItems.join('')}</ol>`);
        listItems = [];
        inList = false;
      }
    }
    
    // 제목 처리 (**제목** 또는 ### 제목)
    if (line.startsWith('### ')) {
      formattedLines.push(`<h4>${line.substring(4).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</h4>`);
      continue;
    }
    
    if (line.startsWith('## ')) {
      formattedLines.push(`<h3>${line.substring(3).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</h3>`);
      continue;
    }
    
    // 일반 텍스트 처리 (리스트가 아닌 경우만)
    // 리스트 안에 있지만 하위 항목도 아니고 리스트 항목도 아닌 경우는 설명 텍스트로 처리
    if (!inList) {
      const formattedLine = line
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>');
      
      formattedLines.push(`<p>${formattedLine}</p>`);
    } else if (inList && currentListItem && 
               !line.match(/^[-•*]\s+/) && 
               !line.match(/^\s+[-•*]\s+/) && 
               !line.match(/^\s{2,}/) &&
               !line.match(/^\*\*?(\d+)\./) &&
               !line.match(/^(\d+)\./)) {
      // 리스트 항목의 설명 텍스트 (하위 항목이 아닌 일반 텍스트)
      const formattedLine = line
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>');
      
      // 현재 리스트 항목에 설명 추가
      if (!currentListItem.includes('<ul')) {
        currentListItem += '<br>';
      }
      currentListItem += formattedLine;
    }
  }
  
  // 마지막 리스트 항목 처리
  if (currentListItem) {
    if (currentListItem.includes('<ul')) {
      currentListItem += '</ul>';
    }
    currentListItem += '</li>';
    listItems.push(currentListItem);
  }
  
  // 마지막 리스트 닫기
  if (inList && listItems.length > 0) {
    formattedLines.push(`<ol>${listItems.join('')}</ol>`);
  }
  
  return formattedLines.join('');
}

/**
 * 업로드된 파일 관리 (각 메시지별)
 */
let currentMessageFiles = []; // 현재 입력 중인 메시지의 파일들
const MAX_FILE_SIZE = 1 * 1024 * 1024; // 1MB (압축 후 최대 크기)
const MAX_FILE_SIZE_BEFORE_COMPRESS = 20 * 1024 * 1024; // 20MB (압축 전 최대 크기)
const MAX_TOTAL_SIZE = 2 * 1024 * 1024; // 2MB (전체 파일 합계 최대 크기, Base64 고려)

/**
 * 이미지 압축 함수 (더 강력한 압축)
 */
function compressImage(file, maxWidth = 800, maxHeight = 800, quality = 0.5, maxSizeMB = 0.8) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      resolve(file);
      return;
    }
    
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        
        // 크기 조정 (더 작게)
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.floor(width * ratio);
          height = Math.floor(height * ratio);
        }
        
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        
        // 이미지 품질 향상 설정
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);
        
        // JPEG로 변환하여 용량 절감 (PNG보다 작음)
        const outputType = file.type === 'image/png' ? 'image/jpeg' : file.type;
        let currentQuality = quality;
        
        const tryCompress = () => {
          canvas.toBlob((blob) => {
            if (!blob) {
              reject(new Error('이미지 압축 실패'));
              return;
            }
            
            const sizeMB = blob.size / (1024 * 1024);
            
            // 목표 크기보다 크면 품질을 낮춰서 재시도
            if (sizeMB > maxSizeMB && currentQuality > 0.2) {
              currentQuality -= 0.05;
              tryCompress();
              return;
            }
            
            const compressedFile = new File([blob], file.name.replace(/\.(png|gif|bmp)$/i, '.jpg'), {
              type: outputType,
              lastModified: Date.now()
            });
            
            console.log(`이미지 압축 완료: ${(file.size / 1024 / 1024).toFixed(2)}MB → ${(compressedFile.size / 1024 / 1024).toFixed(2)}MB`);
            resolve(compressedFile);
          }, outputType, currentQuality);
        };
        
        tryCompress();
      };
      img.onerror = () => reject(new Error('이미지 로드 실패'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('파일 읽기 실패'));
    reader.readAsDataURL(file);
  });
}

function initFileUpload() {
  const fileUpload = $('#fileUpload');
  const chatInputArea = document.querySelector('.chat-input-area');
  const chatMessages = $('#chatMessages');
  const attachButton = $('#attachButton');
  const attachMenu = $('#attachMenu');
  const uploadedFilesList = $('#uploadedFiles');
  
  if (!fileUpload || !uploadedFilesList) return;
  
  // "+" 버튼 클릭 시 메뉴 토글
  if (attachButton && attachMenu) {
    attachButton.addEventListener('click', (e) => {
      e.stopPropagation();
      attachMenu.classList.toggle('hidden');
    });
    
    // 메뉴 외부 클릭 시 닫기
    document.addEventListener('click', (e) => {
      if (!attachMenu.contains(e.target) && !attachButton.contains(e.target)) {
        attachMenu.classList.add('hidden');
      }
    });
  }
  
  // 파일 선택
  fileUpload.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    await processFiles(files);
    e.target.value = '';
    if (attachMenu) attachMenu.classList.add('hidden');
  });
  
  // 채팅 입력 영역 드래그 앤 드롭
  if (chatInputArea) {
    chatInputArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      chatInputArea.classList.add('drag-over');
    });
    
    chatInputArea.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      chatInputArea.classList.remove('drag-over');
    });
    
    chatInputArea.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      chatInputArea.classList.remove('drag-over');
      
      const files = Array.from(e.dataTransfer.files);
      await processFiles(files);
    });
  }
  
  // 대화창 전체 드래그 앤 드롭
  if (chatMessages) {
    chatMessages.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      chatMessages.classList.add('drag-over');
    });
    
    chatMessages.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      chatMessages.classList.remove('drag-over');
    });
    
    chatMessages.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      chatMessages.classList.remove('drag-over');
      
      const files = Array.from(e.dataTransfer.files);
      await processFiles(files);
    });
  }
  
  // 클립보드 붙여넣기 (이미지)
  const chatInput = $('#chatInput');
  if (chatInput) {
    chatInput.addEventListener('paste', async (e) => {
      const items = e.clipboardData.items;
      const files = [];
      
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) files.push(file);
        }
      }
      
      if (files.length > 0) {
        e.preventDefault();
        await processFiles(files);
      }
    });
  }
}

/**
 * 파일 처리 함수 (크기 체크 및 압축)
 */
async function processFiles(files) {
  for (const file of files) {
    // 파일 타입 체크
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      alert(`${file.name}: 이미지 또는 PDF 파일만 업로드 가능합니다.`);
      continue;
    }
    
    // 파일 크기 체크 (압축 전)
    if (file.size > MAX_FILE_SIZE_BEFORE_COMPRESS) {
      alert(`${file.name}: 파일 크기가 너무 큽니다. (최대 20MB)`);
      continue;
    }
    
    // 이미지는 항상 압축 (용량 절감)
    if (file.type.startsWith('image/')) {
      try {
        const compressedFile = await compressImage(file, 800, 800, 0.5, 0.8); // 최대 0.8MB로 압축
        
        if (compressedFile.size > MAX_FILE_SIZE) {
          alert(`${file.name}: 압축 후에도 파일 크기가 너무 큽니다. (${(compressedFile.size / 1024 / 1024).toFixed(2)}MB / 최대 1MB)`);
          continue;
        }
        
        if (!currentMessageFiles.find(f => f.name === compressedFile.name && f.size === compressedFile.size)) {
          currentMessageFiles.push(compressedFile);
        }
      } catch (error) {
        console.error('이미지 압축 실패:', error);
        alert(`${file.name}: 이미지 처리 중 오류가 발생했습니다.`);
      }
    } else {
      // PDF는 크기만 체크
      if (file.size > MAX_FILE_SIZE) {
        alert(`${file.name}: 파일 크기가 너무 큽니다. (최대 1MB)`);
        continue;
      }
      
      if (!currentMessageFiles.find(f => f.name === file.name && f.size === file.size)) {
        currentMessageFiles.push(file);
      }
    }
  }
  
  // 전체 파일 크기 체크 (Base64 인코딩 고려하여 더 작게 제한)
  const totalSize = currentMessageFiles.reduce((sum, file) => sum + file.size, 0);
  // Base64 인코딩으로 약 33% 증가하므로 원본 크기를 더 작게 제한
  if (totalSize > MAX_TOTAL_SIZE * 0.7) {
    alert(`전체 파일 크기가 너무 큽니다. (${(totalSize / 1024 / 1024).toFixed(2)}MB / 최대 약 1.4MB)\n일부 파일을 제거해주세요.`);
    // 가장 큰 파일부터 제거
    currentMessageFiles.sort((a, b) => b.size - a.size);
    while (currentMessageFiles.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_SIZE * 0.7) {
      const removed = currentMessageFiles.shift();
      console.log(`파일 제거: ${removed.name} (${(removed.size / 1024 / 1024).toFixed(2)}MB)`);
    }
    displayCurrentMessageFiles();
  }
  
  displayCurrentMessageFiles();
}

/**
 * 현재 메시지에 첨부된 파일 목록 표시
 */
function displayCurrentMessageFiles() {
  const uploadedFilesList = $('#uploadedFiles');
  if (!uploadedFilesList) return;
  
  // 기존 목록 초기화
  uploadedFilesList.innerHTML = '';
  
  if (currentMessageFiles.length === 0) {
    uploadedFilesList.style.display = 'none';
    return;
  }
  
  uploadedFilesList.style.display = 'flex';
  
  currentMessageFiles.forEach((file, index) => {
    const fileItem = document.createElement('div');
    fileItem.className = 'uploaded-file-item';
    fileItem.dataset.fileName = file.name;
    
    // 이미지 미리보기
    if (file.type.startsWith('image/')) {
      const imgPreview = document.createElement('img');
      imgPreview.src = URL.createObjectURL(file);
      imgPreview.className = 'file-preview';
      imgPreview.style.maxWidth = '40px';
      imgPreview.style.maxHeight = '40px';
      imgPreview.style.objectFit = 'cover';
      imgPreview.style.borderRadius = '4px';
      fileItem.appendChild(imgPreview);
    } else {
      const fileIcon = document.createElement('span');
      fileIcon.textContent = '📄';
      fileIcon.style.fontSize = '20px';
      fileItem.appendChild(fileIcon);
    }
    
    const fileName = document.createElement('span');
    fileName.className = 'file-name';
    fileName.textContent = file.name;
    fileName.style.maxWidth = '150px';
    fileName.style.overflow = 'hidden';
    fileName.style.textOverflow = 'ellipsis';
    fileName.style.whiteSpace = 'nowrap';
    
    const fileSize = document.createElement('span');
    fileSize.textContent = `(${(file.size / 1024).toFixed(1)}KB)`;
    fileSize.style.fontSize = '0.85rem';
    fileSize.style.color = '#6b7280';
    
    const removeBtn = document.createElement('span');
    removeBtn.className = 'file-remove';
    removeBtn.textContent = '×';
    removeBtn.onclick = () => {
      currentMessageFiles.splice(index, 1);
      displayCurrentMessageFiles();
    };
    
    fileItem.appendChild(fileName);
    fileItem.appendChild(fileSize);
    fileItem.appendChild(removeBtn);
    uploadedFilesList.appendChild(fileItem);
  });
}

/**
 * 파일을 Base64로 변환
 */
async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(',')[1]; // data:image/png;base64, 제거
      resolve({
        data: base64,
        mimeType: file.type,
        name: file.name
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * ChatGPT 상담 기능
 */
async function sendChatMessage() {
  const chatInput = $('#chatInput');
  const chatMessages = $('#chatMessages');
  const sendButton = $('#sendChat');
  
  if (!chatInput || !chatMessages || !sendButton) return;
  
  const message = chatInput.value.trim();
  const filesToSend = [...currentMessageFiles]; // 현재 메시지의 파일 복사
  
  if (!message && filesToSend.length === 0) return;
  
  // 사용자 메시지 표시 (파일 포함)
  let filePreviewHtml = '';
  if (filesToSend.length > 0) {
    filePreviewHtml = '<div class="message-files">';
    filesToSend.forEach(file => {
      if (file.type.startsWith('image/')) {
        const imgUrl = URL.createObjectURL(file);
        filePreviewHtml += `<div class="message-file-item"><img src="${imgUrl}" alt="${file.name}" class="message-file-preview" /></div>`;
      } else {
        filePreviewHtml += `<div class="message-file-item">📄 ${file.name} (${(file.size / 1024).toFixed(1)}KB)</div>`;
      }
    });
    filePreviewHtml += '</div>';
  }
  
  const userMessageHtml = `
    <div class="chat-message user">
      <div class="message-content">${message || '(파일만 첨부됨)'}${filePreviewHtml}</div>
      <div class="message-timestamp">${new Date().toLocaleTimeString('ko-KR')}</div>
      </div>
    `;
  chatMessages.insertAdjacentHTML('beforeend', userMessageHtml);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  
  // 입력 필드 초기화 및 버튼 비활성화
  chatInput.value = '';
  currentMessageFiles = []; // 현재 메시지 파일 초기화
  displayCurrentMessageFiles(); // 파일 목록 UI 초기화
  sendButton.disabled = true;
  sendButton.textContent = '전송 중...';
  
  // 로딩 표시
  const loadingHtml = '<div class="chat-loading">답변 생성 중...</div>';
  chatMessages.insertAdjacentHTML('beforeend', loadingHtml);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  
  try {
    // 계산 결과 정보 수집
    const calculationData = getCurrentCalculationData();
    
    // FormData 사용 (multipart/form-data) - Base64 변환 없이 파일 직접 전송
    const formData = new FormData();
    
    // 메시지와 계산 파라미터를 JSON으로 추가
    const requestData = {
      messages: [
        {
          role: 'user',
          content: message || '업로드된 파일을 분석해주세요.'
        }
      ]
    };
    if (calculationData) {
      requestData.calc_params = {
        product_type: 'jeonse',
        principal: calculationData.principal || 400000000,
        annual_rate: 3.5,
        years: 30,
        repayment_type: 'amortized'
      };
    }
    
    formData.append('data', JSON.stringify(requestData));
    
    // 파일 크기 체크 및 추가 (multipart/form-data 사용 시 원본 크기로 체크)
    let totalFileSize = 0;
    if (filesToSend.length > 0) {
      for (const file of filesToSend) {
        // 파일 크기 재확인 (1MB 제한)
        if (file.size > MAX_FILE_SIZE) {
          console.warn(`파일이 너무 큽니다: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)}MB)`);
          alert(`${file.name}: 파일 크기가 너무 큽니다. (${(file.size / 1024 / 1024).toFixed(2)}MB / 최대 1MB)`);
          continue;
        }
        totalFileSize += file.size;
        formData.append('files', file);
        console.log(`파일 추가: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)}MB)`);
      }
      
      // 전체 파일 크기 체크
      if (totalFileSize > MAX_TOTAL_SIZE) {
        alert(`전체 파일 크기가 너무 큽니다. (${(totalFileSize / 1024 / 1024).toFixed(2)}MB / 최대 ${(MAX_TOTAL_SIZE / 1024 / 1024).toFixed(2)}MB)`);
        sendButton.disabled = false;
        sendButton.textContent = '전송';
        const loadingEl = chatMessages.querySelector('.chat-loading');
        if (loadingEl) loadingEl.remove();
        return;
      }
      
      console.log(`전체 파일 크기: ${(totalFileSize / 1024 / 1024).toFixed(2)}MB`);
    }
    
    // ChatGPT API 호출 (multipart/form-data)
    const response = await fetch('/api/loan/chat', {
      method: 'POST',
      // Content-Type 헤더를 설정하지 않음 (브라우저가 자동으로 multipart/form-data로 설정)
      body: formData
    });
    
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`API 오류: ${response.status}${errText ? ` - ${errText}` : ''}`);
    }
    
    const data = await response.json();
    
    // 로딩 제거
    const loadingEl = chatMessages.querySelector('.chat-loading');
    if (loadingEl) loadingEl.remove();
    
    // AI 답변 표시 (텍스트 포맷팅 적용)
    const answerText = data.answer || '답변을 생성할 수 없습니다.';
    const formattedAnswer = formatChatMessage(answerText);
    
    const assistantMessageHtml = `
      <div class="chat-message assistant">
        <div class="message-content">${formattedAnswer}</div>
        <div class="message-timestamp">${new Date().toLocaleTimeString('ko-KR')}</div>
      </div>
    `;
    chatMessages.insertAdjacentHTML('beforeend', assistantMessageHtml);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    
  } catch (error) {
    console.error('ChatGPT 상담 오류:', error);
    
    // 로딩 제거
    const loadingEl = chatMessages.querySelector('.chat-loading');
    if (loadingEl) loadingEl.remove();
    
    // 에러 메시지 표시
    const errorMessageHtml = `
      <div class="chat-message assistant">
        <div class="message-content">죄송합니다. 상담 서비스에 일시적인 문제가 발생했습니다. 잠시 후 다시 시도해주세요.</div>
        <div class="message-timestamp">${new Date().toLocaleTimeString('ko-KR')}</div>
      </div>
    `;
    chatMessages.insertAdjacentHTML('beforeend', errorMessageHtml);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  } finally {
    sendButton.disabled = false;
    sendButton.textContent = '전송';
    chatInput.focus();
  }
}

/**
 * 현재 계산 결과 데이터 수집 (ChatGPT 상담용)
 */
function getCurrentCalculationData() {
  const resultBox = $('#calculationResults');
  if (!resultBox || resultBox.classList.contains('hidden')) return null;
  
  const resultItems = resultBox.querySelectorAll('.result-item');
  if (resultItems.length === 0) return null;
  
  // 첫 번째 결과의 금액을 principal로 사용
  const firstValue = resultItems[0]?.querySelector('.value')?.textContent;
  if (!firstValue) return null;
  
  // 금액 문자열에서 숫자 추출 (예: "20,000만원" -> 200000000)
  const amountMatch = firstValue.match(/[\d,]+/);
  if (!amountMatch) return null;
  
  const amountStr = amountMatch[0].replace(/,/g, '');
  const principal = parseFloat(amountStr) * 10000; // 만원 -> 원
  
  return {
    principal: principal || 400000000
  };
}

// ChatGPT 상담 이벤트 리스너
const chatInput = $('#chatInput');
const sendChatButton = $('#sendChat');

if (chatInput && sendChatButton) {
  sendChatButton.addEventListener('click', sendChatMessage);
  
  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage();
    }
  });
}

// 파일 업로드 초기화
initFileUpload();

// 페이지 로드 시 전세대출 한도 설정 로드
loadJeonseLimitSettings();

// 페이지 로드 시 스플래시 표시 후 숨김
window.addEventListener('DOMContentLoaded', () => {
  const splash = document.getElementById('splash-screen');
  const logo = document.querySelector('.splash-logo-img');
  if (splash) {
    console.log('✓ 스플래시 스크린 요소 발견');
    if (logo) {
      console.log('✓ 로고 이미지 요소 발견:', logo.src);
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
  
  // 최소 2초는 스플래시 표시 (로딩 시간 포함)
  const minDisplayTime = 2000;
  const startTime = Date.now();
  
  // 모든 리소스 로드 완료 대기
  window.addEventListener('load', () => {
    const elapsed = Date.now() - startTime;
    const remainingTime = Math.max(0, minDisplayTime - elapsed);
    setTimeout(hideSplash, remainingTime);
  });
  
  // 최대 5초 후에는 강제로 숨김
  setTimeout(hideSplash, 5000);

  document.querySelectorAll('.mortgage-benefit-checklist input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', updateMortgageBenefitSummary);
  });
  ['#mortgageCollateralValue', '#mortgageDesiredLoan'].forEach(sel => {
    const el = $(sel);
    if (el) el.addEventListener('input', updateMortgageLtvDisplay);
  });
  const mortgageSearchBtn = $('#searchMortgageProducts');
  if (mortgageSearchBtn) mortgageSearchBtn.addEventListener('click', handleMortgageSearch);
  updateMortgageBenefitSummary();
});

function resetAllForms() {
  $('#loanType').value = '';
  $('#mortgageSection').classList.add('hidden');
  $('#jeonseSection').classList.add('hidden');
  $('#businessSection').classList.add('hidden');
  
  // 전세대출 필드 초기화
  $('#householdCount').value = '0';
  $('#houseAcquisitionDate').value = '';
  $('#familyMemberCount').value = '';
  $('#jeonseDeposit').value = '';
  $('#monthlyRent').value = '';
  $('#priorityDebt').value = '';
  $('#aptSi').value = '';
  $('#aptGu').value = '';
  $('#aptDong').value = '';
  $('#aptRoad').value = '';
  $('#aptRoadNo').value = '';
  $('#aptName').value = '';
  $('#aptBldgDong').value = '';
  $('#aptHo').value = '';
  $('#aptArea').value = '';
  $('#kbPrice').value = '';
  $('#mortgageSi').value = '';
  $('#mortgageGu').value = '';
  $('#mortgageDong').value = '';
  $('#mortgageRoad').value = '';
  $('#mortgageRoadNo').value = '';
  $('#mortgageAptName').value = '';
  $('#mortgageBldgDong').value = '';
  $('#mortgageHo').value = '';
  $('#mortgageAptArea').value = '';
  $('#mortgageKbPrice').value = '';
  $('#mortgageCreditScore').value = '';
  $('#mortgageAnnualIncome').value = '';
  $('#mortgageJobType').value = 'employee';
  $('#mortgageHouseCount').value = '0';
  $('#mortgageDsr').value = '';
  $('#mortgageCollateralValue').value = '';
  $('#mortgageDesiredLoan').value = '';
  $('#mortgageLoanPurpose').value = 'purchase';
  $('#mortgageLtvDisplay').value = '';
  $('#selfIncome').value = '';
  $('#selfDebt').value = '';
  $('#spouseIncome').value = '';
  $('#spouseDebt').value = '';
  $('#hfMultiplier').value = '4';
  $('#jeonseRate').value = '';
  document.querySelectorAll('.benefit-checklist input[type="checkbox"]').forEach(cb => {
    cb.checked = false;
  });
  document.querySelectorAll('.mortgage-benefit-checklist input[type="checkbox"]').forEach(cb => {
    cb.checked = false;
  });
  const mortgageResults = $('#mortgageSearchResults');
  if (mortgageResults) {
    mortgageResults.classList.add('hidden');
    const grid = mortgageResults.querySelector('.calculation-results-grid');
    if (grid) grid.innerHTML = '';
  }
  $('#kbPriceResult').textContent = '';
  $('#kbPriceResult').className = 'muted';
  $('#mortgageKbPriceResult').textContent = '';
  $('#mortgageKbPriceResult').className = 'muted';
  $('#calculationResults').classList.add('hidden');
  $('#calculationResults').innerHTML = '';
  updateMortgageBenefitSummary();
}

// 폼 초기화
$('#resetForm').addEventListener('click', () => {
  if (confirm('입력한 모든 정보를 초기화하시겠습니까?')) {
    resetAllForms();
  }
});

const resetMortgageBtn = $('#resetMortgageForm');
if (resetMortgageBtn) {
  resetMortgageBtn.addEventListener('click', () => {
    if (confirm('입력한 모든 정보를 초기화하시겠습니까?')) {
      resetAllForms();
    }
  });
}
