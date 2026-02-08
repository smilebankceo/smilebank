const $ = (sel) => document.querySelector(sel);

const state = {
  kbRegions: new Map(),
  kbAptsByRegion: new Map(),
  kbRecsByRegionApt: new Map(),
  unitsByRegionApt: new Map(),
  kbAsOf: '',
  jeonseLimitSettings: {
    hfDebtRate: 27,
    hugDebtRate: 5.5,
    sgiDebtRate: 5.5,
    hfJeonseRatio: 0,
    hugJeonseRatio: 0
  }
};

const JEONSE_LIMITS = Object.freeze({
  HF: 440000000,
  HUG: 400000000,
  SGI: 500000000
});
const DEFAULT_HUG_SGI_RATE = 4.0;
const SEOUL_GYEONGGI_MAX_DEPOSIT = 700000000;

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
  const rows = lines.slice(1).map((l) => {
    const cols = parseCSVLine(l);
    const o = {};
    headers.forEach((h, i) => (o[h] = (cols[i] || '').trim()));
    return o;
  });
  return { headers, rows };
}

function normalizeSiName(si) {
  const s = (si || '').trim();
  if (s === '서울시') return '서울특별시';
  return s;
}

function normalizeApt(s) {
  return (s || '')
    .replace(/아파트/gi, '')
    .replace(/apt/gi, '')
    .replace(/[^0-9A-Za-z가-힣]/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function isNumericOnly(s) {
  return /^\d+(\.\d+)?$/.test((s || '').toString().trim());
}

function compareLabels(a, b) {
  const aStr = (a || '').toString().trim();
  const bStr = (b || '').toString().trim();
  const aNum = isNumericOnly(aStr);
  const bNum = isNumericOnly(bStr);

  if (aNum && bNum) return Number(bStr) - Number(aStr);
  if (aNum !== bNum) return aNum ? -1 : 1;

  const aEng = /^[A-Za-z]/.test(aStr);
  const bEng = /^[A-Za-z]/.test(bStr);
  if (aEng !== bEng) return aEng ? -1 : 1;

  const aKor = /^[가-힣]/.test(aStr);
  const bKor = /^[가-힣]/.test(bStr);
  if (aKor && bKor) return aStr.localeCompare(bStr, 'ko');
  if (aEng && bEng) return aStr.localeCompare(bStr, 'en', { sensitivity: 'base' });
  return aStr.localeCompare(bStr, 'ko');
}

function compareNumericAsc(a, b) {
  const aStr = (a || '').toString().trim();
  const bStr = (b || '').toString().trim();
  const aNum = isNumericOnly(aStr);
  const bNum = isNumericOnly(bStr);
  if (aNum && bNum) return Number(aStr) - Number(bStr);
  if (aNum !== bNum) return aNum ? -1 : 1;
  return compareLabels(aStr, bStr);
}

function formatNumber(v) {
  const n = Number(String(v || '').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return '-';
  return Math.round(n).toLocaleString('ko-KR');
}

function toNumber(v) {
  const n = Number(String(v || '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

function formatArea(v) {
  const n = Number(String(v || '').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return '-';
  return n.toFixed(2).replace(/\.00$/, '');
}

function getRegionKey(si, gu, dong) {
  return `${si}|${gu}|${dong}`;
}

function getAptKey(regionKey, aptName) {
  return `${regionKey}|${normalizeApt(aptName)}`;
}

function setSelectOptions(selectEl, options, placeholder) {
  if (!selectEl) return;
  selectEl.innerHTML = '';
  const ph = document.createElement('option');
  ph.value = '';
  ph.textContent = placeholder;
  selectEl.appendChild(ph);
  options.forEach((opt) => {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    selectEl.appendChild(o);
  });
}

function getSelected(selectEl) {
  return selectEl ? selectEl.value : '';
}

async function loadKBIndex() {
  if (state.kbRegions.size > 0) return;
  const resp = await fetch('/kb/latest.csv', { cache: 'no-store' });
  if (!resp.ok) throw new Error('KB 최신 CSV 불러오기 실패');
  const asofHeader = resp.headers.get('x-kb-asof');
  if (asofHeader) {
    state.kbAsOf = `${asofHeader.slice(0, 4)}.${asofHeader.slice(4, 6)}.${asofHeader.slice(6, 8)}`;
  }
  const text = await resp.text();
  const { rows } = parseCSV(text);

  rows.forEach((r) => {
    const si = normalizeSiName(r.address_si_do || r.address_si || '');
    const gu = (r.address_si_gun_gu || r.address_gu || '').trim();
    const dong = (r.address_dong || '').trim();
    const aptName = (r.apartment_name || r.apt_name || '').trim();
    const area = Number(String(r.exclusive_area_m2 || '').replace(/[^0-9.]/g, ''));
    if (!si || !gu || !dong || !aptName || !Number.isFinite(area)) return;

    const regionKey = getRegionKey(si, gu, dong);
    if (!state.kbRegions.has(si)) state.kbRegions.set(si, new Map());
    const guMap = state.kbRegions.get(si);
    if (!guMap.has(gu)) guMap.set(gu, new Set());
    guMap.get(gu).add(dong);

    if (!state.kbAptsByRegion.has(regionKey)) state.kbAptsByRegion.set(regionKey, new Map());
    const aptMap = state.kbAptsByRegion.get(regionKey);
    const aptKeyNorm = normalizeApt(aptName);
    if (!aptMap.has(aptKeyNorm)) aptMap.set(aptKeyNorm, aptName);

    const aptKey = getAptKey(regionKey, aptName);
    if (!state.kbRecsByRegionApt.has(aptKey)) state.kbRecsByRegionApt.set(aptKey, []);
    state.kbRecsByRegionApt.get(aptKey).push({
      si,
      gu,
      dong,
      aptName,
      area,
      priceLow: r.kb_price_1F || '',
      priceMid: r.kb_price || '',
      priceHigh: r.kb_price_side || ''
    });
  });

  if (!state.kbAsOf) {
    state.kbAsOf = new Date().toISOString().split('T')[0].replace(/-/g, '.');
  }
}

async function loadJeonseLimitSettings() {
  try {
    const resp = await fetch('/api/jeonse-limit', { cache: 'no-store' });
    if (!resp.ok) throw new Error('전세 한도 설정 로드 실패');
    const data = await resp.json();
    if (data?.success && data?.data) {
      state.jeonseLimitSettings = {
        hfDebtRate: Number(data.data.hfDebtRate ?? 27),
        hugDebtRate: Number(data.data.hugDebtRate ?? 5.5),
        sgiDebtRate: Number(data.data.sgiDebtRate ?? 5.5),
        hfJeonseRatio: Number(data.data.hfJeonseRatio ?? 0),
        hugJeonseRatio: Number(data.data.hugJeonseRatio ?? 0)
      };
    }
  } catch (error) {
    console.warn('전세 한도 설정 기본값 사용:', error);
    state.jeonseLimitSettings = {
      hfDebtRate: 27,
      hugDebtRate: 5.5,
      sgiDebtRate: 5.5,
      hfJeonseRatio: 0,
      hugJeonseRatio: 0
    };
  }
}

async function loadUnitsIndex() {
  if (state.unitsByRegionApt.size > 0) return;
  const resp = await fetch('/units/index.csv', { cache: 'no-store' });
  if (!resp.ok) throw new Error('동/호 인덱스 CSV 불러오기 실패');
  const text = await resp.text();
  const { rows } = parseCSV(text);

  rows.forEach((r) => {
    const si = normalizeSiName(r.address_si || '');
    const gu = (r.address_gu || '').trim();
    const dong = (r.address_dong || '').trim();
    const aptName = (r.apartment_name || '').trim();
    const bldgDong = (r.dong || '').trim();
    const ho = (r.ho || '').trim();
    const exclusive = r.exclusive_area_m2 || '';
    const supply =
      r.supply_area_m2 ||
      r.supply_area ||
      r.sale_area ||
      r['공급면적'] ||
      r['건축물대장'] ||
      '';
    const lotNo = (r.lot_no || '').toString().trim();
    const roadName = (r.road_name || '').toString().trim();
    const buildingMainNo = (r.building_main_no || '').toString().trim();
    const buildingSubNo = (r.building_sub_no || '').toString().trim();
    if (!si || !gu || !dong || !aptName || !bldgDong || !ho || !exclusive) return;

    const regionKey = getRegionKey(si, gu, dong);
    if (!state.kbRegions.has(si)) state.kbRegions.set(si, new Map());
    const guMap = state.kbRegions.get(si);
    if (!guMap.has(gu)) guMap.set(gu, new Set());
    guMap.get(gu).add(dong);

    if (!state.kbAptsByRegion.has(regionKey)) state.kbAptsByRegion.set(regionKey, new Map());
    const aptMap = state.kbAptsByRegion.get(regionKey);
    const aptKeyNorm = normalizeApt(aptName);
    if (!aptMap.has(aptKeyNorm)) aptMap.set(aptKeyNorm, aptName);

    const aptKey = getAptKey(regionKey, aptName);
    if (!state.unitsByRegionApt.has(aptKey)) {
      state.unitsByRegionApt.set(aptKey, { dongs: new Map(), units: new Map() });
    }
    const entry = state.unitsByRegionApt.get(aptKey);
    if (!entry.dongs.has(bldgDong)) entry.dongs.set(bldgDong, new Set());
    entry.dongs.get(bldgDong).add(ho);
    entry.units.set(`${bldgDong}|${ho}`, {
      exclusive,
      supply,
      lotNo,
      roadName,
      buildingMainNo,
      buildingSubNo
    });
  });
}

function populateRegionSelectors() {
  const siSelect = $('#siSelect');
  const guSelect = $('#guSelect');
  const regionDongSelect = $('#regionDongSelect');

  const siList = Array.from(state.kbRegions.keys()).sort(compareLabels);
  setSelectOptions(
    siSelect,
    siList.map((s) => ({ value: s, label: s })),
    '시/도'
  );

  const defaultSi = siList.includes('서울특별시') ? '서울특별시' : siList[0] || '';
  siSelect.value = defaultSi;
  updateGuOptions();
  if (guSelect) {
    const guList = Array.from(state.kbRegions.get(defaultSi || '')?.keys() || []).sort(compareLabels);
    const defaultGu = guList.includes('강남구') ? '강남구' : guList[0] || '';
    guSelect.value = defaultGu;
  }
  updateDongOptions();
  if (regionDongSelect) {
    const dongList = Array.from(
      state.kbRegions.get(getSelected(siSelect))?.get(getSelected(guSelect)) || []
    ).sort(compareLabels);
    const defaultDong = dongList.includes('개포동') ? '개포동' : dongList[0] || '';
    regionDongSelect.value = defaultDong;
  }
  updateAptOptions();
}

function updateGuOptions() {
  const si = getSelected($('#siSelect'));
  const guSelect = $('#guSelect');
  const guList = Array.from(state.kbRegions.get(si)?.keys() || []).sort(compareLabels);
  setSelectOptions(
    guSelect,
    guList.map((g) => ({ value: g, label: g })),
    '구'
  );
}

function updateDongOptions() {
  const si = getSelected($('#siSelect'));
  const gu = getSelected($('#guSelect'));
  const regionDongSelect = $('#regionDongSelect');
  const dongList = Array.from(state.kbRegions.get(si)?.get(gu) || []).sort(compareLabels);
  setSelectOptions(
    regionDongSelect,
    dongList.map((d) => ({ value: d, label: d })),
    '동'
  );
}

function updateAptOptions() {
  const regionKey = getRegionKey(
    getSelected($('#siSelect')),
    getSelected($('#guSelect')),
    getSelected($('#regionDongSelect'))
  );
  const aptSelect = $('#aptSelect');
  const aptMap = state.kbAptsByRegion.get(regionKey) || new Map();
  const aptList = Array.from(aptMap.entries())
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => compareLabels(a.name, b.name));
  setSelectOptions(
    aptSelect,
    aptList.map((a) => ({ value: a.name, label: a.name })),
    '단지 선택'
  );
  updateBuildingDongOptions();
}

function updateBuildingDongOptions() {
  const aptName = getSelected($('#aptSelect'));
  const regionKey = getRegionKey(
    getSelected($('#siSelect')),
    getSelected($('#guSelect')),
    getSelected($('#regionDongSelect'))
  );
  const aptKey = getAptKey(regionKey, aptName);
  const entry = state.unitsByRegionApt.get(aptKey);
  const buildingDongSelect = $('#buildingDongSelect');
  if (!entry) {
    setSelectOptions(buildingDongSelect, [], '동 선택');
    setSelectOptions($('#hoSelect'), [], '호 선택');
    return;
  }
  const dongList = Array.from(entry.dongs.keys()).sort(compareNumericAsc);
  setSelectOptions(
    buildingDongSelect,
    dongList.map((d) => ({ value: d, label: d })),
    '동 선택'
  );
  updateHoOptions();
}

function updateHoOptions() {
  const aptName = getSelected($('#aptSelect'));
  const regionKey = getRegionKey(
    getSelected($('#siSelect')),
    getSelected($('#guSelect')),
    getSelected($('#regionDongSelect'))
  );
  const aptKey = getAptKey(regionKey, aptName);
  const entry = state.unitsByRegionApt.get(aptKey);
  const buildingDong = getSelected($('#buildingDongSelect'));
  const hoSelect = $('#hoSelect');
  if (!entry || !buildingDong) {
    setSelectOptions(hoSelect, [], '호 선택');
    return;
  }
  const hoList = Array.from(entry.dongs.get(buildingDong) || []).sort(compareNumericAsc);
  setSelectOptions(
    hoSelect,
    hoList.map((h) => ({ value: h, label: h })),
    '호 선택'
  );
}

function findKBRecord(regionKey, aptName, area) {
  const aptKey = getAptKey(regionKey, aptName);
  const list = state.kbRecsByRegionApt.get(aptKey) || [];
  if (!list.length) return null;
  const exact = list.find((r) => Math.abs(r.area - area) < 0.01);
  if (exact) return exact;
  const candidates = list
    .map((r) => ({ rec: r, diff: Math.abs(r.area - area) }))
    .filter((r) => r.diff <= 0.5)
    .sort((a, b) => a.diff - b.diff);
  return candidates[0]?.rec || null;
}

function renderPriceTable(title, areaText, prices, titleClass) {
  return `
    <div class="price-section">
      <div class="price-section-title" style="color: ${titleClass}">${title}</div>
      <table class="price-table">
        <thead>
          <tr>
            <th>공급/전용(㎡)</th>
            <th>하위평균</th>
            <th>일반평균</th>
            <th>상위평균</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${areaText}</td>
            <td>${prices.low}</td>
            <td>${prices.mid}</td>
            <td>${prices.high}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

function renderLoanSection(midPrice) {
  const base = toNumber(midPrice);
  const calc = (percent) =>
    Number.isFinite(base) && base > 0 ? formatNumber((base * percent) / 100) : '-';

  return `
    <div class="loan-section">
      <div class="loan-title">대출가능액</div>
      <div class="loan-subtitle">기준: 일반평균가</div>
      <div class="loan-group">
        <div class="loan-group-title">개인</div>
        <div class="loan-row loan-row-head">
          <div>1주택(매매)</div>
          <div>대환</div>
        </div>
        <div class="loan-row loan-row-muted">
          <div>40%</div>
          <div>50%</div>
        </div>
        <div class="loan-row">
          <div class="loan-amount">${calc(40)}</div>
          <div class="loan-amount">${calc(50)}</div>
        </div>
      </div>
      <div class="loan-group">
        <div class="loan-group-title">사업자</div>
        <div class="loan-row loan-row-muted">
          <div>70%</div>
          <div>80%</div>
        </div>
        <div class="loan-row">
          <div class="loan-amount">${calc(70)}</div>
          <div class="loan-amount">${calc(80)}</div>
        </div>
      </div>
    </div>
  `;
}

function isSeoulOrGyeonggi(si) {
  return (si || '').includes('서울') || (si || '').includes('경기');
}

function calculateJeonseLimits({
  totalIncomeManwon,
  totalDebtManwon,
  jeonseDepositManwon,
  kbPriceManwon,
  priorityDebtManwon,
  monthlyRentManwon,
  si
}) {
  const depositWon = jeonseDepositManwon * 10000;
  const monthlyRentWon = monthlyRentManwon * 10000;
  const kbPriceWon = kbPriceManwon * 10000;
  const priorityDebtWon = priorityDebtManwon * 10000;

  const convertDepositWon = (ratioPercent) => {
    if (!Number.isFinite(ratioPercent) || ratioPercent <= 0 || monthlyRentWon <= 0) {
      return depositWon;
    }
    const ratioDecimal = ratioPercent / 100;
    const converted = (monthlyRentWon * 12) / ratioDecimal + depositWon;
    return converted;
  };

  const hfDepositBase = convertDepositWon(state.jeonseLimitSettings.hfJeonseRatio);
  const hugDepositBase = convertDepositWon(state.jeonseLimitSettings.hugJeonseRatio);
  const exceedHF = isSeoulOrGyeonggi(si) && hfDepositBase > SEOUL_GYEONGGI_MAX_DEPOSIT;
  const exceedHUG = isSeoulOrGyeonggi(si) && hugDepositBase > SEOUL_GYEONGGI_MAX_DEPOSIT;

  const kbPrice80 = kbPriceWon > 0 ? kbPriceWon * 0.8 : 0;
  const calcBaseLimit = (depositBase) => {
    const deposit80 = depositBase > 0 ? depositBase * 0.8 : 0;
    const cap = Math.min(
      kbPrice80 > 0 ? kbPrice80 : Infinity,
      deposit80 > 0 ? deposit80 : Infinity
    );
    if (!Number.isFinite(cap)) return 0;
    return Math.max(0, cap);
  };

  const hfBaseLimit = calcBaseLimit(hfDepositBase);
  const hugBaseLimit = calcBaseLimit(hugDepositBase);
  const sgiBaseLimit = calcBaseLimit(depositWon);

  let hfAmount = Math.min(JEONSE_LIMITS.HF, hfBaseLimit);
  if (exceedHF) hfAmount = 0;

  let hugAmount = Math.min(JEONSE_LIMITS.HUG, hugBaseLimit);
  if (exceedHUG) hugAmount = 0;

  const sgiAmount = Math.min(JEONSE_LIMITS.SGI, sgiBaseLimit);

  return {
    HF: hfAmount,
    HUG: hugAmount,
    SGI: sgiAmount
  };
}

function renderJeonseLimitSection(values) {
  const amountText = (v) => {
    if (!Number.isFinite(v) || v <= 0) return '-';
    const floored = Math.floor(v / 1000000) * 1000000;
    return formatNumber(floored / 10000);
  };
  return `
    <div class="jeonse-limit">
      <div class="jeonse-limit-title">전세 대출가능액</div>
      <div class="jeonse-limit-grid">
        <div class="jeonse-limit-item">
          <span class="jeonse-limit-name">HF</span>
          <span class="jeonse-limit-value">${amountText(values?.HF)}</span>
        </div>
        <div class="jeonse-limit-item">
          <span class="jeonse-limit-name">HUG</span>
          <span class="jeonse-limit-value">${amountText(values?.HUG)}</span>
        </div>
        <div class="jeonse-limit-item">
          <span class="jeonse-limit-name">SGI</span>
          <span class="jeonse-limit-value">${amountText(values?.SGI)}</span>
        </div>
      </div>
      <div class="jeonse-limit-note">기준: 소득/부채/보증금 및 KB시세</div>
    </div>
  `;
}

function showResult(html, type = '') {
  const resultArea = $('#kbResult');
  if (!resultArea) return;
  resultArea.innerHTML = html;
  resultArea.className = `result-area ${type}`;
}

function resetResult() {
  showResult('', '');
}

function updateJeonseFieldsVisibility() {
  const jeonseFields = $('#jeonseFields');
  if (!jeonseFields) return;
  const showJeonse = $('#typeJeonse')?.checked;
  jeonseFields.style.display = showJeonse ? 'block' : 'none';
}

function formatAmountInput(el) {
  const raw = (el.value || '').toString();
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (!cleaned) {
    el.value = '';
    return;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    el.value = '';
    return;
  }
  el.value = num.toLocaleString('ko-KR');
}

function bindAmountInputs() {
  const inputs = document.querySelectorAll('.amount-input');
  inputs.forEach((input) => {
    input.addEventListener('input', () => formatAmountInput(input));
    input.addEventListener('blur', () => formatAmountInput(input));
  });
}

function openJeonseDetail(e) {
  e.preventDefault();
  const url = e.currentTarget?.getAttribute('href') || './jeonse-detail.html';
  const w = 420;
  const h = 720;
  const left = Math.max(0, Math.floor((window.screen.width - w) / 2));
  const top = Math.max(0, Math.floor((window.screen.height - h) / 2));
  const features = [
    'popup=yes',
    `width=${w}`,
    `height=${h}`,
    `left=${left}`,
    `top=${top}`,
    'resizable=yes',
    'scrollbars=yes'
  ].join(',');
  window.open(url, 'jeonseDetail', features);
}

async function fetchKB() {
  const btn = $('#fetchKB');
  if (btn) {
    btn.textContent = '조회 중...';
    btn.disabled = true;
    btn.classList.add('loading');
  }

  try {
    const si = getSelected($('#siSelect'));
    const gu = getSelected($('#guSelect'));
    const dong = getSelected($('#regionDongSelect'));
    const aptName = getSelected($('#aptSelect'));
    const buildingDong = getSelected($('#buildingDongSelect'));
    const ho = getSelected($('#hoSelect'));

    if (!si || !gu || !dong || !aptName || !buildingDong || !ho) {
      showResult('시군/단지/동/호를 모두 선택해 주세요.', 'error');
      return;
    }

    const showSale = $('#typeSale')?.checked;
    const showJeonse = $('#typeJeonse')?.checked;
    if (!showSale && !showJeonse) {
      showResult('조회 유형을 선택해 주세요.', 'error');
      return;
    }

    const regionKey = getRegionKey(si, gu, dong);
    const aptKey = getAptKey(regionKey, aptName);
    const unitEntry = state.unitsByRegionApt.get(aptKey);
    const unitInfo = unitEntry?.units.get(`${buildingDong}|${ho}`);
    if (!unitInfo) {
      showResult('선택한 동/호 정보를 찾을 수 없습니다.', 'error');
      return;
    }

    const exclusiveArea = Number(String(unitInfo.exclusive || '').replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(exclusiveArea) || exclusiveArea <= 0) {
      showResult('전용면적 정보를 찾을 수 없습니다.', 'error');
      return;
    }

    const supplyArea = unitInfo.supply;
    const areaText = `${formatArea(supplyArea)} / ${formatArea(exclusiveArea)}`;
    const lotNo = (unitInfo.lotNo || '').toString().trim();
    const roadName = (unitInfo.roadName || '').toString().trim();
    const buildingMainNo = (unitInfo.buildingMainNo || '').toString().trim();
    const buildingSubNo = (unitInfo.buildingSubNo || '').toString().trim();
    const buildingNo =
      buildingMainNo && buildingSubNo && buildingSubNo !== '0'
        ? `${buildingMainNo}-${buildingSubNo}`
        : buildingMainNo;
    const lotAddress = lotNo ? `${si} ${gu} ${dong} ${lotNo}` : `${si} ${gu} ${dong}`;
    const roadAddress = roadName
      ? `${si} ${gu} ${roadName}${buildingNo ? ` ${buildingNo}` : ''}`
      : '-';
    const kbRec = findKBRecord(regionKey, aptName, exclusiveArea);

    const salePrices = kbRec
      ? {
          low: formatNumber(kbRec.priceLow),
          mid: formatNumber(kbRec.priceMid),
          high: formatNumber(kbRec.priceHigh)
        }
      : { low: '-', mid: '-', high: '-' };

    const sections = [];
    if (showSale || showJeonse) {
      sections.push(renderPriceTable('아파트 시세', areaText, salePrices, '#111'));
    }
    if (showSale) {
      sections.push(renderLoanSection(salePrices.mid));
    }
    if (showJeonse) {
      const incomeManwon = toNumber($('#debtorIncome')?.value);
      const debtManwon = toNumber($('#totalDebt')?.value);
      const depositManwon = toNumber($('#jeonseDeposit')?.value);
      const priorityManwon = toNumber($('#priorMortgage')?.value);
      const monthlyRentManwon = toNumber($('#monthlyRent')?.value);
      const kbPriceManwon = toNumber(salePrices.mid);
      const jeonseValues = calculateJeonseLimits({
        totalIncomeManwon: Number.isFinite(incomeManwon) ? incomeManwon : 0,
        totalDebtManwon: Number.isFinite(debtManwon) ? debtManwon : 0,
        jeonseDepositManwon: Number.isFinite(depositManwon) ? depositManwon : 0,
        kbPriceManwon: Number.isFinite(kbPriceManwon) ? kbPriceManwon : 0,
        priorityDebtManwon: Number.isFinite(priorityManwon) ? priorityManwon : 0,
        monthlyRentManwon: Number.isFinite(monthlyRentManwon) ? monthlyRentManwon : 0,
        si
      });
      sections.push(renderJeonseLimitSection(jeonseValues));

      if (Number.isFinite(kbPriceManwon) && kbPriceManwon > 0) {
        const kbPrice80 = kbPriceManwon * 0.8;
        const deposit80 = Number.isFinite(depositManwon) ? depositManwon * 0.8 : 0;
        const monthlyRentWon = Number.isFinite(monthlyRentManwon) ? monthlyRentManwon * 10000 : 0;
        const hfRatio = state.jeonseLimitSettings.hfJeonseRatio || 0;
        const hugRatio = state.jeonseLimitSettings.hugJeonseRatio || 0;
        const convertDeposit = (ratio) => {
          if (!ratio || ratio <= 0) return depositManwon || 0;
          return (monthlyRentWon * 12) / (ratio / 100) / 10000 + (depositManwon || 0);
        };
        const hfDepositBase = convertDeposit(hfRatio);
        const hugDepositBase = convertDeposit(hugRatio);
        const hfLoan = Math.min(kbPrice80, hfDepositBase * 0.8);
        const hugLoan = Math.min(kbPrice80, hugDepositBase * 0.8);
        const sgiLoan = Math.min(kbPrice80, deposit80);
        const maxLoan = Math.max(hfLoan, hugLoan, sgiLoan);
        const priorityTotal = Number.isFinite(priorityManwon) ? priorityManwon : 0;
        if (maxLoan + priorityTotal > kbPrice80) {
          alert('전세대출금 + 선순위 채권최고액이 KB시세 80%를 초과합니다.');
        }
      }
    }

    showResult(
      `
        <div class="result-meta">
          <div>조건에 맞는 단지가 <strong>1개</strong> 있습니다.</div>
          <div>갱신일: ${state.kbAsOf} · 단위: 만원</div>
        </div>
        <div class="result-apt">
          <div class="result-apt-name">${aptName}</div>
          <div class="result-apt-addr">지번: ${lotAddress}</div>
          <div class="result-apt-addr">도로명: ${roadAddress}</div>
          ${sections.join('')}
        </div>
      `,
      'success'
    );
  } catch (error) {
    console.error('시세 조회 오류:', error);
    showResult(`오류가 발생했습니다: ${error.message || '알 수 없는 오류'}`, 'error');
  } finally {
    if (btn) {
      btn.textContent = '조회하기';
      btn.disabled = false;
      btn.classList.remove('loading');
    }
  }
}

function setupEventHandlers() {
  $('#siSelect')?.addEventListener('change', () => {
    updateGuOptions();
    updateDongOptions();
    updateAptOptions();
    resetResult();
  });
  $('#guSelect')?.addEventListener('change', () => {
    updateDongOptions();
    updateAptOptions();
    resetResult();
  });
  $('#regionDongSelect')?.addEventListener('change', () => {
    updateAptOptions();
    resetResult();
  });
  $('#aptSelect')?.addEventListener('change', () => {
    updateBuildingDongOptions();
    resetResult();
  });
  $('#buildingDongSelect')?.addEventListener('change', () => {
    updateHoOptions();
    resetResult();
  });
  $('#hoSelect')?.addEventListener('change', resetResult);
  $('#typeSale')?.addEventListener('change', () => {
    updateJeonseFieldsVisibility();
    resetResult();
  });
  $('#typeJeonse')?.addEventListener('change', () => {
    updateJeonseFieldsVisibility();
    resetResult();
  });
  document.querySelector('.detail-link')?.addEventListener('click', openJeonseDetail);
  document.querySelectorAll('input[name="propertyType"]').forEach((el) => {
    el.addEventListener('change', () => {
      if (el.id !== 'propertyApt') {
        alert('지금은 KB시세가 있는 아파트만 서비스 중입니다.');
        const aptRadio = document.getElementById('propertyApt');
        if (aptRadio) aptRadio.checked = true;
      }
    });
  });
  $('#fetchKB')?.addEventListener('click', fetchKB);
  $('#resetBtn')?.addEventListener('click', () => {
    populateRegionSelectors();
    updateJeonseFieldsVisibility();
    resetResult();
  });
}

async function init() {
  try {
    await Promise.all([loadKBIndex(), loadUnitsIndex(), loadJeonseLimitSettings()]);
    populateRegionSelectors();
    updateJeonseFieldsVisibility();
    bindAmountInputs();
    setupEventHandlers();
  } catch (error) {
    console.error('초기화 오류:', error);
    showResult('데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', init);

// 스플래시 스크린 숨김
function hideSplash() {
  const splash = $('#splash-screen');
  const main = $('#main-content');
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
  const minDisplayTime = 1500;
  const startTime = Date.now();
  
  window.addEventListener('load', () => {
    const elapsed = Date.now() - startTime;
    const remainingTime = Math.max(0, minDisplayTime - elapsed);
    setTimeout(hideSplash, remainingTime);
  });

  // PWA: Service Worker 등록 (앱 설치용)
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./service-worker.js', { scope: './' })
      .then((reg) => console.log('kb-lite SW 등록:', reg.scope))
      .catch((err) => console.warn('kb-lite SW 등록 실패:', err));
  }

  setTimeout(hideSplash, 3000);
});


