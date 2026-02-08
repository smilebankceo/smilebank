// DTI/LTV 모달 열기/렌더/저장
function openDtiModal() {
  ensureRegionsAndPolicy(() => {
    renderSggModal('dti');
    $('#dtiModal')?.classList.remove('hidden');
  });
}

function openLtvModal() {
  ensureRegionsAndPolicy(() => {
    renderSggModal('ltv');
    $('#ltvModal')?.classList.remove('hidden');
  });
}

function ensureRegionsAndPolicy(cb){
  const tasks = [];
  if (!regionsData || !regionsData.regions) tasks.push(loadRegions());
  if (!policyData || Object.keys(policyData).length === 0) tasks.push(apiCall('/api/admin/policy').then(d=>{policyData=d||{};}));
  if (tasks.length){ Promise.all(tasks).then(cb).catch(()=>cb()); } else { cb(); }
}

function renderSggModal(kind){
  const listEl = kind==='dti' ? $('#dtiModalList') : $('#ltvModalList');
  if (!listEl) return;
  const regions = regionsData?.regions || {};
  const overrides = (policyData?.[kind]?.overrides || []).filter(o=>o && o.region && !o.dong);
  const ovKey = (r,d)=>`${r}|${d||''}`;
  const ovMap = new Map();
  overrides.forEach(o=>{ ovMap.set(ovKey(o.region,o.district), o.percent ?? o.effect?.[`${kind}_percent`]); });
  // 그룹핑: 수도권/광역시/기타
  const groups = {
    metropolitan: [],
    metropolitan_city: [],
    general: [],
    others: []
  };
  Object.entries(regions).forEach(([rCode, r]) => {
    const tpl = r.template || 'others';
    if (groups[tpl]) groups[tpl].push([rCode, r]); else groups.others.push([rCode, r]);
  });

  function renderRegionBlock(rCode, r){
    const regionPercent = ovMap.get(ovKey(rCode,'')) || '';
    const districts = r.districts || {};
    const hasAllDistrictsSet = Object.keys(districts).length > 0 && Object.keys(districts).every(dCode => ovMap.has(ovKey(rCode, dCode)));
    return `
      <div class="sgg-row region" data-region="${rCode}">
        <div class="sgg-name">
          <a href="#" class="region-link" data-region="${rCode}" data-kind="${kind}">${r.name}</a>
          <label class="sgg-checkbox-inline" style="margin-left: 8px; display: inline-block;"><input type="checkbox" class="sgg-apply-all" data-region="${rCode}" data-kind="${kind}" ${hasAllDistrictsSet ? 'checked' : ''} style="margin-right: 4px;"> 전체 ${r.name} 적용</label>
        </div>
        <div class="sgg-input">
          <input type="number" class="sgg-percent-input" data-kind="${kind}" data-region="${rCode}" placeholder="-" value="${regionPercent}">
        </div>
      </div>`;
  }

  function groupTitle(key){
    if (key === 'metropolitan') return '수도권';
    if (key === 'metropolitan_city') return '광역시';
    if (key === 'general') return '기타 지역';
    return '기타 지역';
  }

  // 가나다 순 정렬 (단, 수도권 그룹에서 서울특별시를 첫 번째로)
  function sortByName(items, groupKey) {
    return items.sort((a, b) => {
      // 수도권 그룹에서만 서울특별시를 첫 번째로
      if (groupKey === 'metropolitan') {
        if (a[0] === 'seoul') return -1;
        if (b[0] === 'seoul') return 1;
      }
      const nameA = a[1].name || '';
      const nameB = b[1].name || '';
      return nameA.localeCompare(nameB, 'ko');
    });
  }

  const order = ['metropolitan','metropolitan_city','general','others'];
  const html = order.map(k => {
    const items = groups[k];
    if (!items || items.length === 0) return '';
    const sortedItems = sortByName([...items], k);
    const body = sortedItems.map(([code, info]) => renderRegionBlock(code, info)).join('');
    return `
      <div class="sgg-group">
        <h4 class="sgg-group-title">${groupTitle(k)}</h4>
        ${body}
      </div>
    `;
  }).join('');
  listEl.innerHTML = html || '<p class="muted">지역 데이터가 없습니다.</p>';

  // 바인딩: 닫기/취소/저장
  const closeBtn = kind==='dti' ? '#closeDtiModal' : '#closeLtvModal';
  const cancelBtn = kind==='dti' ? '#cancelDtiModal' : '#cancelLtvModal';
  const saveBtn = kind==='dti' ? '#saveDtiModal' : '#saveLtvModal';
  $(closeBtn)?.addEventListener('click', ()=>hideSggModal(kind));
  $(cancelBtn)?.addEventListener('click', ()=>hideSggModal(kind));
  $(saveBtn)?.addEventListener('click', ()=>saveSggModal(kind));

  // 지역명 클릭 이벤트 (2단계 모달 열기)
  listEl.querySelectorAll('.region-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const regionCode = link.getAttribute('data-region');
      const modalKind = link.getAttribute('data-kind');
      openDistrictModalForSgg(modalKind, regionCode);
    });
  });

  // 전체 적용 체크박스 이벤트 (1단계) - 지역관리 탭 패턴 적용
  listEl.querySelectorAll('.sgg-apply-all').forEach(cb => {
    // 기존 이벤트 리스너 제거
    const newCb = cb.cloneNode(true);
    cb.parentNode.replaceChild(newCb, cb);
  });
  
  listEl.querySelectorAll('.sgg-apply-all').forEach(cb => {
    cb.addEventListener('change', function() {
      const regionCode = this.getAttribute('data-region');
      const modalKind = this.getAttribute('data-kind');
      const isChecked = this.checked;
      const input = $(`.sgg-percent-input[data-region="${regionCode}"][data-kind="${modalKind}"]:not([data-district])`);
      if (!input) return;
      const percentValue = input.value.trim();
      
      const region = regionsData?.regions?.[regionCode];
      if (!region || !region.districts) return;

      if (isChecked && percentValue) {
        const percent = Number(percentValue);
        if (!Number.isFinite(percent)) return;
        
        // 지역관리 탭 패턴: 모든 하위 구/군 체크박스도 체크
        applySggCheckboxToAll(modalKind, regionCode, isChecked, percent);
        
        // policyData 업데이트
        if (!policyData[modalKind]) policyData[modalKind] = {};
        if (!Array.isArray(policyData[modalKind].overrides)) policyData[modalKind].overrides = [];
        
        // 기존 해당 지역 구/군 오버라이드 제거
        policyData[modalKind].overrides = policyData[modalKind].overrides.filter(o => 
          o.region !== regionCode || (o.district && o.dong)
        );
        
        // 모든 구/군에 적용
        Object.keys(region.districts).forEach(dCode => {
          policyData[modalKind].overrides.push({ region: regionCode, district: dCode, percent });
        });
      } else if (!isChecked) {
        // 체크 해제 시 모든 하위 구/군 체크박스도 해제
        applySggCheckboxToAll(modalKind, regionCode, isChecked);
        
        // 체크 해제 시 해당 지역의 모든 구/군 오버라이드 제거
        if (policyData[modalKind] && Array.isArray(policyData[modalKind].overrides)) {
          policyData[modalKind].overrides = policyData[modalKind].overrides.filter(o => 
            o.region !== regionCode || (o.district && o.dong)
          );
        }
      }
    });
  });
}

// 지역관리 탭 패턴: 상위 체크박스를 체크하면 모든 하위 구/군 체크박스도 체크
function applySggCheckboxToAll(modalKind, regionCode, isChecked, percent = null) {
  const region = regionsData?.regions?.[regionCode];
  if (!region || !region.districts) return;
  
  // 2단계 모달이 열려있는 경우
  const districtModal = modalKind === 'dti' ? $('#dtiDistrictModal') : $('#ltvDistrictModal');
  const districtModalList = modalKind === 'dti' ? $('#dtiDistrictModalList') : $('#ltvDistrictModalList');
  
  if (districtModal && !districtModal.classList.contains('hidden') && districtModalList) {
    Object.keys(region.districts).forEach(dCode => {
      const districtCb = districtModalList.querySelector(`.sgg-apply-district[data-region="${regionCode}"][data-district="${dCode}"]`);
      if (districtCb) {
        districtCb.checked = isChecked;
        // 퍼센트 값도 적용
        if (isChecked && percent !== null) {
          const districtInput = districtModalList.querySelector(`.sgg-percent-input[data-region="${regionCode}"][data-district="${dCode}"]`);
          if (districtInput) districtInput.value = percent;
        }
      }
    });
  }
}

function hideSggModal(kind){
  (kind==='dti'? $('#dtiModal') : $('#ltvModal'))?.classList.add('hidden');
}

function openDistrictModalForSgg(kind, regionCode) {
  const region = regionsData?.regions?.[regionCode];
  if (!region) return;
  const districts = region.districts || {};
  const overrides = (policyData?.[kind]?.overrides || []).filter(o=>o && o.region === regionCode && !o.dong);
  const ovKey = (r,d)=>`${r}|${d||''}`;
  const ovMap = new Map();
  overrides.forEach(o=>{ ovMap.set(ovKey(o.region,o.district), o.percent ?? o.effect?.[`${kind}_percent`]); });

  // 2단계 모달 렌더
  const titleEl = kind==='dti' ? $('#dtiDistrictModalTitle') : $('#ltvDistrictModalTitle');
  const listEl = kind==='dti' ? $('#dtiDistrictModalList') : $('#ltvDistrictModalList');
  if (titleEl) titleEl.textContent = `${region.name} 구 설정`;
  
  // 구/군 가나다 순 정렬
  const sortedDistricts = Object.entries(districts).sort((a, b) => {
    const nameA = a[1].name || '';
    const nameB = b[1].name || '';
    return nameA.localeCompare(nameB, 'ko');
  });

  const html = sortedDistricts.map(([dCode, d])=>`
    <div class="sgg-row district" data-region="${regionCode}" data-district="${dCode}">
      <div class="sgg-name">
        - ${d.name}
        <label class="sgg-checkbox-inline" style="margin-left: 8px; display: inline-block;"><input type="checkbox" class="sgg-apply-district" data-region="${regionCode}" data-district="${dCode}" data-kind="${kind}" ${ovMap.has(ovKey(regionCode, dCode)) ? 'checked' : ''} style="margin-right: 4px;"> 전체 ${d.name} 적용</label>
      </div>
      <div class="sgg-input">
        <input type="number" class="sgg-percent-input" data-kind="${kind}" data-region="${regionCode}" data-district="${dCode}" placeholder="-" value="${ovMap.get(ovKey(regionCode, dCode)) || ''}">
      </div>
    </div>
  `).join('');
  if (listEl) listEl.innerHTML = html || '<p class="muted">구/군 정보가 없습니다.</p>';

  // 모달 표시
  const modalEl = kind==='dti' ? $('#dtiDistrictModal') : $('#ltvDistrictModal');
  if (modalEl) modalEl.classList.remove('hidden');

  // 이벤트 바인딩
  const closeBtn = kind==='dti' ? '#closeDtiDistrictModal' : '#closeLtvDistrictModal';
  const cancelBtn = kind==='dti' ? '#cancelDtiDistrictModal' : '#cancelLtvDistrictModal';
  const saveBtn = kind==='dti' ? '#saveDtiDistrictModal' : '#saveLtvDistrictModal';
  $(closeBtn)?.replaceWith($(closeBtn)?.cloneNode(true));
  $(cancelBtn)?.replaceWith($(cancelBtn)?.cloneNode(true));
  $(saveBtn)?.replaceWith($(saveBtn)?.cloneNode(true));
  $(closeBtn)?.addEventListener('click', ()=>hideDistrictModalForSgg(kind));
  $(cancelBtn)?.addEventListener('click', ()=>hideDistrictModalForSgg(kind));
  $(saveBtn)?.addEventListener('click', ()=>saveDistrictModalForSgg(kind, regionCode));

  // 전체 적용 체크박스 이벤트 (2단계) - 지역관리 탭 패턴 적용
  if (listEl) {
    // 기존 이벤트 리스너 제거
    listEl.querySelectorAll('.sgg-apply-district').forEach(cb => {
      const newCb = cb.cloneNode(true);
      cb.parentNode.replaceChild(newCb, cb);
    });
    
    listEl.querySelectorAll('.sgg-apply-district').forEach(cb => {
      cb.addEventListener('change', function() {
        const regionCode = this.getAttribute('data-region');
        const districtCode = this.getAttribute('data-district');
        const modalKind = this.getAttribute('data-kind');
        const isChecked = this.checked;
        const input = listEl.querySelector(`.sgg-percent-input[data-region="${regionCode}"][data-district="${districtCode}"]`);
        
        // policyData 업데이트
        if (!policyData[modalKind]) policyData[modalKind] = {};
        if (!Array.isArray(policyData[modalKind].overrides)) policyData[modalKind].overrides = [];
        
        if (isChecked && input && input.value.trim()) {
          const percent = Number(input.value.trim());
          if (Number.isFinite(percent)) {
            // 기존 동일 구/군 오버라이드 제거 후 추가
            policyData[modalKind].overrides = policyData[modalKind].overrides.filter(o => 
              !(o.region === regionCode && o.district === districtCode)
            );
            policyData[modalKind].overrides.push({ region: regionCode, district: districtCode, percent });
          }
        } else {
          // 체크 해제 시 해당 구/군 오버라이드 제거
          policyData[modalKind].overrides = policyData[modalKind].overrides.filter(o => 
            !(o.region === regionCode && o.district === districtCode)
          );
        }
        
        // 지역관리 탭 패턴: 1단계 모달의 지역명 체크박스 동기화 (모든 구/군이 체크되어 있으면)
        syncSggCheckbox(modalKind, regionCode);
      });
    });
  }
}

// 지역관리 탭 패턴: 하위 구/군이 모두 체크되면 상위 지역명 체크박스도 체크
function syncSggCheckbox(modalKind, regionCode) {
  const region = regionsData?.regions?.[regionCode];
  if (!region || !region.districts) return;
  
  // 2단계 모달의 모든 구/군 체크박스 확인
  const districtModalList = modalKind === 'dti' ? $('#dtiDistrictModalList') : $('#ltvDistrictModalList');
  if (!districtModalList) return;
  
  const districtCheckboxes = districtModalList.querySelectorAll(`.sgg-apply-district[data-region="${regionCode}"]`);
  if (!districtCheckboxes.length) return;
  
  const allChecked = Array.from(districtCheckboxes).every(cb => cb.checked);
  
  // 1단계 모달의 지역명 체크박스 동기화
  const mainModal = modalKind === 'dti' ? $('#dtiModal') : $('#ltvModal');
  if (mainModal && !mainModal.classList.contains('hidden')) {
    const regionCb = mainModal.querySelector(`.sgg-apply-all[data-region="${regionCode}"]`);
    if (regionCb && regionCb.checked !== allChecked) {
      regionCb.checked = allChecked;
    }
  }
}

function hideDistrictModalForSgg(kind){
  (kind==='dti'? $('#dtiDistrictModal') : $('#ltvDistrictModal'))?.classList.add('hidden');
}

function saveDistrictModalForSgg(kind, regionCode){
  const listEl = kind==='dti' ? $('#dtiDistrictModalList') : $('#ltvDistrictModalList');
  if (!listEl) return;
  const rows = listEl.querySelectorAll('.sgg-row');
  const collected = [];
  rows.forEach(row=>{
    const district = row.getAttribute('data-district') || '';
    const input = row.querySelector('.sgg-percent-input');
    const checkbox = row.querySelector('.sgg-apply-district');
    if (!input) return;
    
    // 체크박스가 체크되어 있거나 입력값이 있는 경우만 수집
    const valStr = input.value.trim();
    const isChecked = checkbox && checkbox.checked;
    
    if (isChecked && valStr) {
      const percent = Number(valStr);
      if (Number.isFinite(percent)) {
        collected.push({ region: regionCode, district, percent });
      }
    }
  });
  // 기존 오버라이드에서 해당 region 제거 후 새로 추가
  if (!policyData[kind]) policyData[kind] = {};
  if (!Array.isArray(policyData[kind].overrides)) policyData[kind].overrides = [];
  policyData[kind].overrides = policyData[kind].overrides.filter(o => o.region !== regionCode || o.district || o.dong).concat(collected);
  hideDistrictModalForSgg(kind);
  // 첫 번째 모달 재렌더 (지역명 체크박스 상태 업데이트)
  renderSggModal(kind);
  showSuccess(`${kind.toUpperCase()} 구 설정이 저장되었습니다.`);
}

function saveSggModal(kind){
  // 수집하여 policyData에 반영만 하고, 최종 저장은 기존 저장 버튼으로 처리
  const listEl = kind==='dti' ? $('#dtiModalList') : $('#ltvModalList');
  if (!listEl) return;
  const rows = listEl.querySelectorAll('.sgg-row');
  const collected = [];
  rows.forEach(row=>{
    const region = row.getAttribute('data-region') || '';
    const district = row.getAttribute('data-district') || '';
    const input = row.querySelector('.sgg-percent-input');
    if (!input) return;
    const valStr = input.value.trim();
    if (valStr === '') return; // 미입력은 무시
    const percent = Number(valStr);
    if (!Number.isFinite(percent)) return;
    const item = { region };
    if (district) item.district = district;
    item.percent = percent;
    collected.push(item);
  });
  // policyData 업데이트
  if (!policyData[kind]) policyData[kind] = {};
  policyData[kind].overrides = collected;
  hideSggModal(kind);
  showSuccess(`${kind.toUpperCase()} 지역별 설정이 임시 저장되었습니다. 하단 저장을 눌러 최종 반영하세요.`);
}
// 시스템 관리자 페이지 JavaScript (고객관리 기능 제거)
console.log('System Admin.js loaded successfully');

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// 관리자 세션 관리
const adminSession = {
  get() { 
    try { 
      return JSON.parse(localStorage.getItem('adminSession') || 'null'); 
    } catch { 
      return null; 
    } 
  },
  set(v) { 
    localStorage.setItem('adminSession', JSON.stringify(v)); 
  },
  clear() { 
    localStorage.removeItem('adminSession'); 
  }
};

// 현재 관리자 정보
let currentAdmin = null;

// 관리자 코드 (실제 운영시에는 서버에서 관리)
const ADMIN_CODE = 'smilebank2025';
const ADMIN_TOKEN = 'smilebank2025';

// 페이지 상태 관리
let currentPage = 'dashboard';
let banksData = [];
let currentEditingBank = null;
let rulesData = {};
let regionsData = {};
let policyData = {};
let ercRuleTemplates = [];
let currentErcRuleId = null;

// API 헬퍼 함수
async function apiCall(endpoint, options = {}) {
  const defaultOptions = {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${currentAdmin?.token || ADMIN_TOKEN}`
    }
  };
  
  const mergedOptions = {
    ...defaultOptions,
    ...options,
    headers: {
      ...defaultOptions.headers,
      ...options.headers
    }
  };
  
  try {
    const response = await fetch(endpoint, mergedOptions);
    if (!response.ok) {
      if (response.status === 401) {
        showError('인증이 필요합니다. 다시 로그인해주세요.');
        logout();
        return;
      }
      throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }
    return await response.json();
  } catch (error) {
    console.error('API Call Error:', error);
    throw error;
  }
}

// 초기화
document.addEventListener('DOMContentLoaded', () => {
  initializeAdmin();
  bindEvents();
  loadInitialData();
});
async function loadRegulation() {
  try {
    if (!policyData || Object.keys(policyData).length === 0) {
      const data = await apiCall('/api/admin/policy');
      policyData = data || {};
    }
    renderRegulation();
  } catch (e) {
    console.error('규제관리 로드 실패:', e);
    showError('규제관리 로드 실패');
  }
}

function renderRegulation() {
  const wrap = $('#admin-regulation');
  if (!wrap) return;

  const capsSeoul = (policyData?.ltv?.price_caps?.seoul) || (policyData?.limits?.ltv_price_caps?.seoul) || [];
  const capsGyeonggi = (policyData?.ltv?.price_caps?.gyeonggi) || (policyData?.limits?.ltv_price_caps?.gyeonggi) || [];
  const regs = policyData?.regulation?.regulated_areas || [];

  wrap.innerHTML = `
    <h2>규제관리</h2>
    <div class="form-grid">
      <div class="card-section">
        <h3>서울 LTV 가격상한</h3>
        <div id="caps-seoul" class="caps-table">
          ${renderCapsRows('seoul', capsSeoul)}
        </div>
        <button class="secondary" id="add-cap-seoul">+ 구간 추가</button>
      </div>
      <div class="card-section">
        <h3>경기 LTV 가격상한</h3>
        <div id="caps-gyeonggi" class="caps-table">
          ${renderCapsRows('gyeonggi', capsGyeonggi)}
        </div>
        <button class="secondary" id="add-cap-gyeonggi">+ 구간 추가</button>
      </div>
      <div class="card-section">
        <h3>규제 지역 관리</h3>
        <div id="reg-table" class="reg-table">
          ${renderRegRows(regs)}
        </div>
        <button class="secondary" id="add-reg-row">+ 규제 추가</button>
      </div>
    </div>
    <div class="actions">
      <button id="btn-save-regulation" class="primary">저장</button>
      <button id="btn-reload-regulation" class="secondary">다시 불러오기</button>
    </div>
  `;

  $('#add-cap-seoul')?.addEventListener('click', () => addCapRow('seoul'));
  $('#add-cap-gyeonggi')?.addEventListener('click', () => addCapRow('gyeonggi'));
  $('#add-reg-row')?.addEventListener('click', addRegRow);
  $('#btn-save-regulation')?.addEventListener('click', savePolicyFromUI);
  $('#btn-reload-regulation')?.addEventListener('click', loadRegulation);
}

function initializeAdmin() {
  // 관리자 로그인 상태 확인
  const session = adminSession.get();
  if (session && session.isAdmin) {
    currentAdmin = session;
    showAdminInterface();
  } else {
    showLoginForm();
  }
}

function bindEvents() {
  // 네비게이션
  bindClick('#goDashboard', () => showPage('dashboard'));
  bindClick('#goUsers', () => showPage('users'));
  bindClick('#goBanks', () => showPage('banks'));
  bindClick('#goRules', () => showPage('rules'));
  bindClick('#goErcRules', () => showPage('erc-rules'));
  bindClick('#goRefinancing', () => { window.location.href = '/refinancing/'; });
  bindClick('#goDtiDsr', () => showPage('dti-dsr'));
  bindClick('#goRegulation', () => showPage('regulation'));
  bindClick('#goRegions', () => showPage('regions'));
  bindClick('#goData', () => showPage('data'));
  bindClick('#goRates', () => showPage('rates'));
  bindClick('#goInterestRates', () => showPage('interest-rates'));
  bindClick('#logout', logout);
  bindClick('#adminLogin', handleLogin);
  bindKeyPress('#adminCode', (e) => {
    if (e.key === 'Enter') {
      handleLogin();
    }
  });

  // 대시보드 액션
  bindClick('#quickAddBank', () => showPage('banks'));
  bindClick('#quickAddRule', () => showPage('rules'));
  bindClick('#quickUploadData', () => showPage('data'));
  bindClick('#quickBackup', () => createBackup());

  // 금융기관 관리
  bindClick('#addBank', () => showAddBankModal());
  bindClick('#bankSearch', () => searchBanks());

  // 대출 규칙 관리
  bindClick('#addRule', () => showAddRuleModal());

  // ERC 룰 관리
  bindClick('#addErcRule', () => startNewErcRule());
  bindClick('#ercRuleFilter', () => renderErcRuleTable());
  bindClick('#addErcPolicy', () => addErcPolicyRow());
  bindClick('#saveErcRule', () => saveErcRuleTemplate());
  bindClick('#resetErcRule', () => resetErcRuleEditor());
  bindClick('#runErcPreview', () => runErcRulePreview());

  // DTI/DSR 설정
  bindClick('#saveDtiDsrSettings', () => saveDtiDsrSettings());
  bindClick('#resetDtiDsrSettings', () => resetDtiDsrSettings());

  // 지역 관리
  bindClick('#addRegion', () => showAddRegionModal());

  // 데이터 관리
  bindClick('#uploadKbData', () => uploadKbData());
  bindClick('#downloadKbData', () => downloadKbData());
  bindClick('#uploadUnitData', () => uploadUnitData());
  bindClick('#downloadUnitData', () => downloadUnitData());
  bindClick('#createBackup', () => createBackup());
  bindClick('#restoreBackup', () => restoreBackup());

  // 금리 규칙 관리
  bindClick('#loadRates', () => loadRates());
  bindClick('#saveRates', () => saveRates());
}

// 유틸리티 함수
function bindClick(selector, handler) {
  const el = document.querySelector(selector);
  if (el) el.onclick = handler;
}

function bindKeyPress(selector, handler) {
  const el = document.querySelector(selector);
  if (el) el.onkeypress = handler;
}

function show(id) {
  $$('section.card').forEach(s => s.classList.add('hidden'));
  $(id).classList.remove('hidden');
}

function showError(message) {
  alert('오류: ' + message);
}

function showSuccess(message) {
  alert('성공: ' + message);
}

// 로그인 처리
function handleLogin() {
  const code = $('#adminCode').value.trim();
  
  if (code === ADMIN_CODE) {
    currentAdmin = {
      isAdmin: true,
      token: ADMIN_TOKEN,
      loginTime: new Date().toISOString()
    };
    
    adminSession.set(currentAdmin);
    showAdminInterface();
  } else {
    showError('올바른 관리자 코드를 입력하세요.');
  }
}

function logout() {
  currentAdmin = null;
  adminSession.clear();
  showLoginForm();
}

function showLoginForm() {
  show('#admin-login');
}

function showAdminInterface() {
  show('#admin-dashboard');
  updateDashboard();
}

// 페이지 표시
function showPage(page) {
  const pageElement = $(`#admin-${page}`);
  if (pageElement) {
    $$('section.card').forEach(s => s.classList.add('hidden'));
    pageElement.classList.remove('hidden');
    console.log(`페이지 ${page} 표시됨`);
  } else {
    console.error(`페이지 요소 #admin-${page}를 찾을 수 없습니다.`);
  }
  
  currentPage = page;

  // 페이지별 초기화
  switch(page) {
    case 'dashboard':
      updateDashboard();
      break;
    case 'users':
      loadUsers();
      break;
    case 'banks':
      loadBanks();
      break;
    case 'rules':
      loadRules();
      break;
    case 'erc-rules':
      loadErcRuleTemplates();
      break;
    case 'dti-dsr':
      loadPolicy();
      break;
    case 'regulation':
      loadRegulation();
      break;
    case 'regions':
      loadRegions();
      break;
    case 'data':
      loadDataStatus();
      break;
    case 'rates':
      loadRates();
      break;
    case 'interest-rates':
      loadRates();
      break;
  }
}
// 정책 로드/렌더 (DTI/DSR/LTV + 규제관리)
async function loadPolicy() {
  try {
    const data = await apiCall('/api/admin/policy');
    policyData = data || {};
    renderPolicy();
  } catch (e) {
    console.error('정책 로드 실패:', e);
    showError('정책 로드 실패');
  }
}

function renderPolicy() {
  const page = $('#admin-dti-dsr');
  if (!page) return;

  const ltvPercent = policyData?.ltv?.defaults?.percent ?? policyData?.defaults?.ltv_percent ?? 40;
  const dsrBank = policyData?.dsr?.by_channel?.bank ?? 40;
  const dsrNonBank = policyData?.dsr?.by_channel?.nonbank ?? 50;
  const dtiOverrides = (Array.isArray(policyData?.dti?.overrides) ? policyData.dti.overrides : []).filter(o => o && o.region && !o.dong);
  const ltvOverrides = (Array.isArray(policyData?.ltv?.overrides) ? policyData.ltv.overrides : []).filter(o => o && o.region && !o.dong);

  // 지역 데이터가 없으면 로드 지연 처리
  if (!regionsData || !regionsData.regions) {
    // 비동기 로드 후 재렌더
    loadRegions().then(() => renderPolicy());
  }

  page.innerHTML = `
    <div class="form-grid">
      <div class="card-section">
        <h3>DTI 지역별 설정 (시·군·구)</h3>
        <div class="hint small muted">예: 서울특별시 (40%), 경기도 성남시 분당구 (40%)</div>
        <div class="actions compact">
          <button class="secondary" id="openDtiModal">지역별 설정 편집</button>
        </div>
      </div>

      <div class="card-section">
        <h3>DSR 설정</h3>
        <div class="row">
          <label>DSR(은행권 %)</label>
          <input id="inp-dsr-bank" type="number" min="0" max="100" value="${dsrBank}">
        </div>
        <div class="row">
          <label>DSR(비은행권 %)</label>
          <input id="inp-dsr-nonbank" type="number" min="0" max="100" value="${dsrNonBank}">
        </div>
      </div>

      <!-- LTV 기본(%) 입력 제거 -->

      <div class="card-section">
        <h3>LTV 지역별 설정 (시·군·구)</h3>
        <div class="hint small muted">예: 서울특별시 강남구 40%, 서울특별시 성동구 70%</div>
        <div class="actions compact">
          <button class="secondary" id="openLtvModal">지역별 설정 편집</button>
        </div>
      </div>
    </div>
    <div class="actions">
      <button id="btn-save-policy" class="primary">저장</button>
      <button id="btn-reload-policy" class="secondary">다시 불러오기</button>
    </div>
  `;

  // 이벤트 바인딩
  // 모달 열기
  $('#openDtiModal')?.addEventListener('click', openDtiModal);
  $('#openLtvModal')?.addEventListener('click', openLtvModal);
  $('#btn-save-policy')?.addEventListener('click', savePolicyFromUI);
  $('#btn-reload-policy')?.addEventListener('click', loadPolicy);

  // 의존 셀렉트 초기화
  initSggTableDependentSelects('dti-sgg-table');
  // 제거됨: 테이블 대신 모달 편집 사용
}

function renderSggOverrideRows(kind, items) {
  const header = `<div class="reg-row header"><div>지역(시/도)</div><div>시·군·구</div><div>${kind.toUpperCase()}%</div><div>삭제</div></div>`;
  const rows = (items||[]).map((r, idx) => {
    const regionCode = r.region || '';
    const districtCode = r.district || '';
    const percent = r.percent ?? r.effect?.[`${kind}_percent`] ?? 40;
    return `
    <div class="reg-row" data-index="${idx}">
      <select class="sgg-region" data-kind="${kind}">${buildRegionOptions(regionCode)}</select>
      <select class="sgg-district" data-kind="${kind}" data-region="${regionCode}">${buildDistrictOptions(regionCode, districtCode)}</select>
      <input class="sgg-percent" data-kind="${kind}" type="number" min="0" max="100" value="${percent}">
      <button class="danger sgg-del">삭제</button>
    </div>`;
  }).join('');
  return header + rows;
}

function addSggOverrideRow(kind) {
  const tableId = kind === 'dti' ? '#dti-sgg-table' : '#ltv-override-table';
  const wrap = $(tableId);
  if (!wrap) return;
  const idx = wrap.querySelectorAll('.reg-row:not(.header)').length;
  const firstRegion = Object.keys(regionsData?.regions || {})[0] || '';
  const div = document.createElement('div');
  div.className = 'reg-row';
  div.dataset.index = String(idx);
  div.innerHTML = `
    <select class="sgg-region" data-kind="${kind}">${buildRegionOptions(firstRegion)}</select>
    <select class="sgg-district" data-kind="${kind}" data-region="${firstRegion}">${buildDistrictOptions(firstRegion, '')}</select>
    <input class="sgg-percent" data-kind="${kind}" type="number" min="0" max="100" value="40">
    <button class="danger sgg-del">삭제</button>
  `;
  wrap.appendChild(div);
  div.querySelector('.sgg-del')?.addEventListener('click', () => div.remove());
  initRowDependentSelect(div);
}

function buildRegionOptions(selected) {
  const regions = regionsData?.regions || {};
  return Object.entries(regions).map(([code, info]) => {
    const sel = code === selected ? 'selected' : '';
    return `<option value="${code}" ${sel}>${info.name}</option>`;
  }).join('');
}

function buildDistrictOptions(regionCode, selectedDistrict) {
  const region = regionsData?.regions?.[regionCode];
  if (!region || !region.districts) return `<option value="">(전체)</option>`;
  const opts = [`<option value="" ${selectedDistrict?'' : 'selected'}>(전체)</option>`];
  Object.entries(region.districts).forEach(([dCode, d]) => {
    const sel = dCode === selectedDistrict ? 'selected' : '';
    opts.push(`<option value="${dCode}" ${sel}>${region.name} ${d.name}</option>`);
  });
  return opts.join('');
}

function initSggTableDependentSelects(tableId) {
  const wrap = document.getElementById(tableId);
  if (!wrap) return;
  wrap.querySelectorAll('.reg-row').forEach(row => initRowDependentSelect(row));
}

function initRowDependentSelect(row) {
  const regionSel = row.querySelector('.sgg-region');
  const districtSel = row.querySelector('.sgg-district');
  if (regionSel && districtSel) {
    regionSel.addEventListener('change', () => {
      const regionCode = regionSel.value;
      districtSel.innerHTML = buildDistrictOptions(regionCode, '');
    });
  }
}

function renderCapsRows(regionKey, caps) {
  if (!Array.isArray(caps)) caps = [];
  const header = `<div class="cap-row header"><div>max_price(원, null 가능)</div><div>max_loan(원)</div><div>삭제</div></div>`;
  const rows = caps.map((c, idx) => `
    <div class="cap-row" data-region="${regionKey}" data-index="${idx}">
      <input class="cap-price" type="text" value="${c.max_price === null || c.max_price === undefined ? '' : c.max_price}">
      <input class="cap-loan" type="number" min="0" value="${c.max_loan || 0}">
      <button class="danger cap-del">삭제</button>
    </div>
  `).join('');
  return header + rows;
}

function addCapRow(regionKey) {
  const wrap = regionKey === 'seoul' ? $('#caps-seoul') : $('#caps-gyeonggi');
  if (!wrap) return;
  const idx = wrap.querySelectorAll('.cap-row:not(.header)').length;
  const div = document.createElement('div');
  div.className = 'cap-row';
  div.dataset.region = regionKey;
  div.dataset.index = String(idx);
  div.innerHTML = `
    <input class="cap-price" type="text" value="">
    <input class="cap-loan" type="number" min="0" value="0">
    <button class="danger cap-del">삭제</button>
  `;
  wrap.appendChild(div);
  div.querySelector('.cap-del')?.addEventListener('click', () => div.remove());
}

function renderRegRows(regs) {
  const header = `<div class="reg-row header"><div>region</div><div>district</div><div>dti%</div><div>ltv%</div><div>삭제</div></div>`;
  const rows = (regs||[]).map((r, idx) => `
    <div class="reg-row" data-index="${idx}">
      <input class="reg-region" type="text" value="${r.region || ''}" placeholder="예: seoul">
      <input class="reg-district" type="text" value="${r.district || ''}" placeholder="예: gangnam (선택)">
      <input class="reg-dti" type="number" min="0" max="100" value="${r.effect?.dti_percent ?? 40}">
      <input class="reg-ltv" type="number" min="0" max="100" value="${r.effect?.ltv_percent ?? 40}">
      <button class="danger reg-del">삭제</button>
    </div>
  `).join('');
  return header + rows;
}

function addRegRow() {
  const wrap = $('#reg-table');
  if (!wrap) return;
  const idx = wrap.querySelectorAll('.reg-row:not(.header)').length;
  const div = document.createElement('div');
  div.className = 'reg-row';
  div.dataset.index = String(idx);
  div.innerHTML = `
    <input class=\"reg-region\" type=\"text\" value=\"\" placeholder=\"예: seoul\">
    <input class=\"reg-district\" type=\"text\" value=\"\" placeholder=\"예: gangnam (선택)\">
    <input class=\"reg-dti\" type=\"number\" min=\"0\" max=\"100\" value=\"40\">
    <input class=\"reg-ltv\" type=\"number\" min=\"0\" max=\"100\" value=\"40\">
    <button class=\"danger reg-del\">삭제</button>
  `;
  wrap.appendChild(div);
  div.querySelector('.reg-del')?.addEventListener('click', () => div.remove());
}

async function savePolicyFromUI() {
  try {
    // 기본값 (DTI/LTV 기본은 UI 입력 제거, 기존 정책값 유지)
    const dtiDefault = policyData?.dti?.defaults?.percent ?? policyData?.defaults?.dti_percent ?? 40;
    const ltvDefault = policyData?.ltv?.defaults?.percent ?? policyData?.defaults?.ltv_percent ?? 40;
    const dsrBank = Number(($('#inp-dsr-bank')?.value || '40'));
    const dsrNonBank = Number(($('#inp-dsr-nonbank')?.value || '50'));

    // 가격상한 수집 (규제관리 탭)
    function collectCaps(containerId) {
      const wrap = $(containerId);
      if (!wrap) return [];
      const rows = wrap.querySelectorAll('.cap-row:not(.header)');
      const out = [];
      rows.forEach(r => {
        const priceRaw = r.querySelector('.cap-price')?.value?.trim();
        const max_price = priceRaw === '' ? null : Number(priceRaw);
        const max_loan = Number(r.querySelector('.cap-loan')?.value || '0');
        out.push({ max_price, max_loan });
      });
      return out;
    }
    const capsSeoul = collectCaps('#caps-seoul');
    const capsGyeonggi = collectCaps('#caps-gyeonggi');

    // 규제 수집 (규제관리 탭)
    const regRows = $$('#reg-table .reg-row:not(.header)');
    const regs = Array.from(regRows).map(r => ({
      region: r.querySelector('.reg-region')?.value?.trim() || '',
      district: r.querySelector('.reg-district')?.value?.trim() || undefined,
      effect: {
        dti_percent: Number(r.querySelector('.reg-dti')?.value || '40'),
        ltv_percent: Number(r.querySelector('.reg-ltv')?.value || '40')
      }
    })).filter(r => r.region);

    // DTI 지역별(시·군·구) 오버라이드 수집
    const dtiRows = $$('#dti-sgg-table .reg-row:not(.header)');
    const dtiOverrides = Array.from(dtiRows).map(r => ({
      region: r.querySelector('.sgg-region')?.value || '',
      district: (r.querySelector('.sgg-district')?.value || '') || undefined,
      percent: Number(r.querySelector('.sgg-percent')?.value || '40')
    })).filter(r => r.region);

    // LTV 지역별(시·군·구) 오버라이드 수집
    const ltvRows = $$('#ltv-override-table .reg-row:not(.header)');
    const ltvOverrides = Array.from(ltvRows).map(r => ({
      region: r.querySelector('.sgg-region')?.value || '',
      district: (r.querySelector('.sgg-district')?.value || '') || undefined,
      percent: Number(r.querySelector('.sgg-percent')?.value || '40')
    })).filter(r => r.region);

    // 저장 객체(신규 설계 + 레거시 호환)
    const next = {
      version: policyData.version || 1,
      updated_at: new Date().toISOString().slice(0,10),
      notes: policyData.notes || 'policy updated via UI',
      defaults: {
        dti_percent: dtiDefault,
        ltv_percent: ltvDefault
      },
      dsr: {
        by_channel: { bank: dsrBank, nonbank: dsrNonBank }
      },
      limits: {
        ltv_price_caps: {
          seoul: capsSeoul,
          gyeonggi: capsGyeonggi
        }
      },
      dti: { defaults: { percent: dtiDefault }, overrides: dtiOverrides },
      ltv: { defaults: { percent: ltvDefault }, price_caps: { seoul: capsSeoul, gyeonggi: capsGyeonggi }, overrides: ltvOverrides },
      regulation: { regulated_areas: regs },
      rules: { regulated_areas: policyData?.rules?.regulated_areas || [] }
    };

    await apiCall('/api/admin/policy', { method: 'POST', body: JSON.stringify(next) });
    showSuccess('정책이 저장되었습니다.');
    await loadPolicy();
  } catch (e) {
    console.error('정책 저장 실패:', e);
    showError('정책 저장 실패');
  }
}

// 대시보드 업데이트
async function updateDashboard() {
  try {
    // 통계 데이터 로드
    const [banksResult, rulesResult, regionsResult, ratesResult] = await Promise.all([
      apiCall('/api/admin/banks').catch(() => ({ banks: [] })),
      apiCall('/api/admin/rules').catch(() => ({ rules: {} })),
      apiCall('/api/admin/regions').catch(() => ({ regions: {} })),
      apiCall('/api/admin/rates').catch(() => ({ rates: {} }))
    ]);

    $('#bankCount').textContent = banksResult.banks?.length || 0;
    $('#ruleCount').textContent = Object.keys(rulesResult.rules || {}).length;
    $('#regionCount').textContent = Object.keys(regionsResult.regions || {}).length;
    $('#rateCount').textContent = Object.keys(ratesResult.rates || {}).length;

    // 시스템 정보 업데이트
    $('#lastBackup').textContent = new Date().toLocaleDateString('ko-KR');
  } catch (error) {
    console.error('대시보드 업데이트 실패:', error);
  }
}

// 사용자 현황 로드
async function loadUsers() {
  try {
    // 실제 구현에서는 서버에서 사용자 데이터를 가져옴
    const users = [
      { id: 'user1', name: '김철수', phone: '010-1234-5678', joinDate: '2025-01-01', lastLogin: '2025-01-15', status: 'active' },
      { id: 'user2', name: '이영희', phone: '010-2345-6789', joinDate: '2025-01-02', lastLogin: '2025-01-14', status: 'active' },
      { id: 'user3', name: '박민수', phone: '010-3456-7890', joinDate: '2025-01-03', lastLogin: '2025-01-13', status: 'inactive' }
    ];

    $('#totalUsers').textContent = users.length;
    $('#activeUsers').textContent = users.filter(u => u.status === 'active').length;
    $('#newUsers').textContent = users.filter(u => {
      const joinDate = new Date(u.joinDate);
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      return joinDate > weekAgo;
    }).length;

    // 사용자 테이블 렌더링
    const tbody = $('#usersTableBody');
    if (tbody) {
      tbody.innerHTML = '';
      users.forEach(user => {
        const row = document.createElement('tr');
        row.innerHTML = `
          <td>${user.id}</td>
          <td>${user.name}</td>
          <td>${user.phone}</td>
          <td>${user.joinDate}</td>
          <td>${user.lastLogin}</td>
          <td><span class="status-${user.status}">${user.status === 'active' ? '활성' : '비활성'}</span></td>
          <td><button class="secondary">관리</button></td>
        `;
        tbody.appendChild(row);
      });
    }
  } catch (error) {
    console.error('사용자 데이터 로드 실패:', error);
  }
}

// 금융기관 로드
async function loadBanks() {
  try {
    const data = await apiCall('/api/admin/banks');
    banksData = data.banks || [];
    renderBanks();
  } catch (error) {
    console.error('금융기관 데이터 로드 실패:', error);
  }
}

function renderBanks() {
  const container = $('#banksList');
  if (!container) return;

  if (banksData.length === 0) {
    container.innerHTML = '<p>등록된 금융기관이 없습니다.</p>';
    return;
  }

  container.innerHTML = banksData.map(bank => `
    <div class="bank-card">
      <h3>${bank.name}</h3>
      <p>코드: ${bank.code}</p>
      <p>카테고리: ${bank.category}</p>
      <div class="bank-actions">
        <button class="secondary" onclick="editBank('${bank.code}')">편집</button>
        <button class="danger" onclick="deleteBank('${bank.code}')">삭제</button>
      </div>
    </div>
  `).join('');
}

// 대출 규칙 로드
async function loadRules() {
  try {
    const data = await apiCall('/api/admin/rules');
    rulesData = data.rules || {};
    renderRules();
  } catch (error) {
    console.error('대출 규칙 데이터 로드 실패:', error);
  }
}

function renderRules() {
  const container = $('#rulesList');
  if (!container) return;

  const rules = Object.entries(rulesData);
  if (rules.length === 0) {
    container.innerHTML = '<p>등록된 대출 규칙이 없습니다.</p>';
    return;
  }

  container.innerHTML = rules.map(([key, rule]) => `
    <div class="rule-card">
      <h3>${rule.name || key}</h3>
      <p>타입: ${rule.type}</p>
      <p>설명: ${rule.description || '-'}</p>
      <div class="rule-actions">
        <button class="secondary" onclick="editRule('${key}')">편집</button>
        <button class="danger" onclick="deleteRule('${key}')">삭제</button>
      </div>
    </div>
  `).join('');
}

// 지역 데이터 로드
async function loadRegions() {
  try {
    const data = await apiCall('/api/admin/regions');
    regionsData = data || {}; // templates, regions, exceptions 포함
    loadRegionSettings();
    bindEditButtons();
  } catch (error) {
    console.error('지역 데이터 로드 실패:', error);
  }
}

function loadRegionSettings() {
  const regions = regionsData.regions || {};
  const templates = regionsData.templates || {};
  
  // 각 지역의 체크박스 상태 설정
  Object.entries(regions).forEach(([regionCode, regionData]) => {
    const template = templates[regionData.template];
    const regulatedValue = regionData.regulated !== undefined ? regionData.regulated : (template?.regulated || false);
    const landPermitValue = regionData.land_permit !== undefined ? regionData.land_permit : (template?.land_permit || false);
    
    const regulatedCheckbox = document.querySelector(`input[data-region="${regionCode}"][data-type="regulated"]`);
    const landPermitCheckbox = document.querySelector(`input[data-region="${regionCode}"][data-type="land_permit"]`);
    
    if (regulatedCheckbox) regulatedCheckbox.checked = regulatedValue;
    if (landPermitCheckbox) landPermitCheckbox.checked = landPermitValue;
  });
  
  bindRegionCheckboxEvents();
}

function bindRegionCheckboxEvents() {
  document.querySelectorAll('input[data-region][data-type]').forEach(checkbox => {
    checkbox.addEventListener('change', function() {
      const regionCode = this.dataset.region;
      const field = this.dataset.type;
      const isChecked = this.checked;
      
      if (regionsData.regions[regionCode]) {
        regionsData.regions[regionCode][field] = isChecked;
      }
    });
  });
}

function bindEditButtons() {
  document.querySelectorAll('.edit-districts-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const regionCode = btn.dataset.region;
      openDistrictModal(regionCode);
    });
  });
}

let currentEditingRegion = null;

function openDistrictModal(regionCode) {
  currentEditingRegion = regionCode;
  const region = regionsData.regions[regionCode];
  
  if (!region) {
    alert('지역 정보를 찾을 수 없습니다.');
    return;
  }
  
  $('#districtRegionName').textContent = region.name;
  
  // 경기도는 "시/군/구/동 설정", 세종시는 "시/군/동 설정", 그 외는 "구/군/동 설정"
  let modalTitleSuffix = '구/군/동 설정';
  if (regionCode === 'gyeonggi') {
    modalTitleSuffix = '시/군/구/동 설정';
  } else if (regionCode === 'sejong') {
    modalTitleSuffix = '시/군/동 설정';
  }
  $('#districtModalTitle').textContent = `${region.name} ${modalTitleSuffix}`;
  
  $('#districtTemplateRegulated').checked = region.regulated || false;
  $('#districtTemplateLandPermit').checked = region.land_permit || false;
  
  loadDistrictList(regionCode);
  $('#districtModal').classList.remove('hidden');
  bindRegionHeaderCheckboxes(regionCode);
}

function loadDistrictList(regionCode) {
  console.log('Loading district list for region:', regionCode);
  const region = regionsData.regions[regionCode];
  console.log('Region data:', region);
  const container = $('#districtList');
  container.innerHTML = '';
  
  if (!region.districts) {
    container.innerHTML = '<p class="muted">구/군 정보가 없습니다.</p>';
    return;
  }

  // 템플릿과 지역 설정을 조합하여 기본값 계산
  const templates = regionsData.templates || {};
  const template = templates[region.template];
  const regionRegulated = region.regulated !== undefined ? region.regulated : (template?.regulated || false);
  const regionLandPermit = region.land_permit !== undefined ? region.land_permit : (template?.land_permit || false);
  
  console.log('Template:', template);
  console.log('Region regulated:', regionRegulated, 'Region land_permit:', regionLandPermit);
  
  Object.entries(region.districts).forEach(([districtCode, districtData]) => {
    console.log('Processing district:', districtCode, districtData);
    const item = document.createElement('div');
    item.className = 'district-item';
    
    // 구/군 레벨 설정 (지역 설정이 우선, 없으면 템플릿 값 사용)
    const districtRegulated = districtData.regulated !== undefined ? districtData.regulated : regionRegulated;
    const districtLandPermit = districtData.land_permit !== undefined ? districtData.land_permit : regionLandPermit;
    
    console.log('District final values - regulated:', districtRegulated, 'land_permit:', districtLandPermit);
    
    // 동 단위 설정이 있는지 확인 (배열로 변경됨)
    const hasDongs = districtData.dongs && Array.isArray(districtData.dongs) && districtData.dongs.length > 0;
    console.log('Has dongs:', hasDongs, districtData.dongs);
    
    let dongsHtml = '';
    if (hasDongs) {
      dongsHtml = `
        <div class="dongs-section">
          <div class="dongs-list">
            ${districtData.dongs.map((dongName, index) => `
              <div class="dong-item">
                <div class="dong-name">${dongName}</div>
                <div class="dong-controls">
                  <label>
                    <input type="checkbox" data-district="${districtCode}" data-dong="${index}" data-type="regulated" ${districtRegulated ? 'checked' : ''} />
                    규제지역
                  </label>
                  <label>
                    <input type="checkbox" data-district="${districtCode}" data-dong="${index}" data-type="land_permit" ${districtLandPermit ? 'checked' : ''} />
                    토지거래허가구역
                  </label>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }
    
    item.innerHTML = `
      <div class="district-header">
        <h5>${districtData.name}</h5>
        <div class="district-controls">
          <label>
            <input type="checkbox" data-district="${districtCode}" data-type="regulated" ${districtRegulated ? 'checked' : ''} />
            규제지역
          </label>
          <label>
            <input type="checkbox" data-district="${districtCode}" data-type="land_permit" ${districtLandPermit ? 'checked' : ''} />
            토지거래허가구역
          </label>
        </div>
      </div>
      <div class="district-notes">
        <textarea data-district="${districtCode}" data-type="notes" placeholder="특이사항 입력...">${districtData.notes || ''}</textarea>
    </div>
      ${dongsHtml}
    `;
    container.appendChild(item);
  });
  
  // 구/군과 동 레벨 체크박스 이벤트 바인딩
  bindDistrictCheckboxEvents(regionCode);
}

function bindDistrictCheckboxEvents(regionCode) {
  const region = regionsData.regions[regionCode];
  
  document.querySelectorAll(`input[data-district][data-type]:not([data-dong])`).forEach(checkbox => {
    checkbox.replaceWith(checkbox.cloneNode(true));
  });
  document.querySelectorAll(`input[data-district][data-dong][data-type]`).forEach(checkbox => {
    checkbox.replaceWith(checkbox.cloneNode(true));
  });
  
  // 구/군 체크박스
  document.querySelectorAll(`input[data-district][data-type]:not([data-dong])`).forEach(checkbox => {
    checkbox.addEventListener('change', function() {
      const districtCode = this.dataset.district;
      const field = this.dataset.type;
      const isChecked = this.checked;
      
      if (region && region.districts && region.districts[districtCode]) {
        region.districts[districtCode][field] = isChecked;
      }
      
      const district = region.districts[districtCode];
      if (district && district.dongs) {
        district.dongs.forEach((dong, index) => {
          const dongCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-dong="${index}"][data-type="${field}"]`);
          if (dongCheckbox) dongCheckbox.checked = isChecked;
        });
      }
      
      // 시(서울시) 체크박스 동기화
      syncRegionCheckbox(regionCode, field);
    });
  });
  
  // 동 체크박스
  document.querySelectorAll(`input[data-district][data-dong][data-type]`).forEach(checkbox => {
    checkbox.addEventListener('change', function() {
      const districtCode = this.dataset.district;
      const index = this.dataset.dong;
      const field = this.dataset.type;
      const isChecked = this.checked;
      
      const district = region.districts[districtCode];
      if (district && district.dongs) {
        if (isChecked) {
          const allChecked = district.dongs.every((dong, idx) => {
            const cb = document.querySelector(`input[data-district="${districtCode}"][data-dong="${idx}"][data-type="${field}"]`);
            return cb ? cb.checked : false;
          });
          if (allChecked) {
            const districtCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-type="${field}"]:not([data-dong])`);
            if (districtCheckbox) districtCheckbox.checked = true;
            // 데이터 반영
            region.districts[districtCode][field] = true;
          }
        } else {
          // 동이 해제되면 해당 구/군 체크도 해제 및 데이터 반영
          const districtCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-type="${field}"]:not([data-dong])`);
          if (districtCheckbox) districtCheckbox.checked = false;
          region.districts[districtCode][field] = false;
        }
      }
      // 시(모달 상단) 체크박스 동기화
      syncRegionCheckbox(regionCode, field);
    });
  });
}

// 상단(시/도) 체크박스와 하위(구/군, 동) 동기화
function bindRegionHeaderCheckboxes(regionCode) {
  const region = regionsData.regions[regionCode];
  const headerRegulated = $('#districtTemplateRegulated');
  const headerLandPermit = $('#districtTemplateLandPermit');

  if (headerRegulated) {
    headerRegulated.replaceWith(headerRegulated.cloneNode(true));
  }
  if (headerLandPermit) {
    headerLandPermit.replaceWith(headerLandPermit.cloneNode(true));
  }

  const regEl = $('#districtTemplateRegulated');
  const landEl = $('#districtTemplateLandPermit');

  if (regEl) {
    regEl.addEventListener('change', () => {
      const isChecked = regEl.checked;
      // 데이터 반영
      region.regulated = isChecked;
      // 하위 전체에 적용
      applyRegionCheckboxToAll(regionCode, 'regulated', isChecked);
      // 외부(지역 설정 탭) 체크박스도 동기화
      const outerCb = document.querySelector(`input[data-region="${regionCode}"][data-type="regulated"]`);
      if (outerCb) outerCb.checked = isChecked;
    });
  }

  if (landEl) {
    landEl.addEventListener('change', () => {
      const isChecked = landEl.checked;
      region.land_permit = isChecked;
      applyRegionCheckboxToAll(regionCode, 'land_permit', isChecked);
      const outerCb = document.querySelector(`input[data-region="${regionCode}"][data-type="land_permit"]`);
      if (outerCb) outerCb.checked = isChecked;
    });
  }
}

function applyRegionCheckboxToAll(regionCode, field, isChecked) {
  const region = regionsData.regions[regionCode];
  if (!region || !region.districts) return;

  Object.entries(region.districts).forEach(([districtCode, district]) => {
    // 데이터 업데이트
    region.districts[districtCode][field] = isChecked;

    // 구/군 체크박스
    const districtCb = document.querySelector(`input[data-district="${districtCode}"][data-type="${field}"]:not([data-dong])`);
    if (districtCb) districtCb.checked = isChecked;

    // 동 체크박스
    if (Array.isArray(district.dongs)) {
      district.dongs.forEach((_, idx) => {
        const dongCb = document.querySelector(`input[data-district="${districtCode}"][data-dong="${idx}"][data-type="${field}"]`);
        if (dongCb) dongCb.checked = isChecked;
      });
    }
  });
}

function syncRegionCheckbox(regionCode, field) {
  const region = regionsData.regions[regionCode];
  if (!region) return;
  const districtCheckboxes = document.querySelectorAll(`input[data-district][data-type="${field}"]:not([data-dong])`);
  if (!districtCheckboxes.length) return;
  const allChecked = Array.from(districtCheckboxes).every(cb => cb.checked);

  // 모달 상단 체크박스 상태 반영 + 데이터 저장
  if (field === 'regulated') {
    const header = $('#districtTemplateRegulated');
    if (header) header.checked = allChecked;
    region.regulated = allChecked;
    const outerCb = document.querySelector(`input[data-region="${regionCode}"][data-type="regulated"]`);
    if (outerCb) outerCb.checked = allChecked;
  } else if (field === 'land_permit') {
    const header = $('#districtTemplateLandPermit');
    if (header) header.checked = allChecked;
    region.land_permit = allChecked;
    const outerCb = document.querySelector(`input[data-region="${regionCode}"][data-type="land_permit"]`);
    if (outerCb) outerCb.checked = allChecked;
  }
}

// 모달 이벤트
bindClick('#closeDistrictModal', () => {
  $('#districtModal').classList.add('hidden');
});

bindClick('#cancelDistricts', () => {
  $('#districtModal').classList.add('hidden');
});

bindClick('#saveDistricts', async () => {
  try {
    await apiCall('/api/admin/regions', {
      method: 'POST',
      body: JSON.stringify(regionsData)
    });
    showSuccess('지역 설정이 저장되었습니다.');
    $('#districtModal').classList.add('hidden');
  } catch (error) {
    showError('지역 설정 저장 실패: ' + error.message);
  }
});

// 탭 전환
document.addEventListener('click', (e) => {
  if (e.target.matches('.tab-btn')) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(panel => panel.classList.remove('active'));
    
    e.target.classList.add('active');
    const tabName = e.target.dataset.tab;
    document.getElementById(`${tabName}-tab`)?.classList.add('active');
  }
});

// 데이터 상태 로드
async function loadDataStatus() {
  try {
    // KB 데이터 상태
    const kbStatus = await apiCall('/api/admin/data/kb-status').catch(() => ({ status: 'unknown' }));
    $('#kbDataStatus').textContent = `KB 데이터 상태: ${kbStatus.status}`;

    // 단위 데이터 상태
    const unitStatus = await apiCall('/api/admin/data/unit-status').catch(() => ({ status: 'unknown' }));
    $('#unitDataStatus').textContent = `단위 데이터 상태: ${unitStatus.status}`;

    // 백업 상태
    const backupStatus = await apiCall('/api/admin/data/backup-status').catch(() => ({ lastBackup: 'unknown' }));
    $('#backupStatus').textContent = `마지막 백업: ${backupStatus.lastBackup}`;
  } catch (error) {
    console.error('데이터 상태 로드 실패:', error);
  }
}

// 금리 규칙 로드
async function loadRates() {
  try {
    // 금융기관 데이터 로드
    const banksData = await apiCall('/api/admin/banks').catch(() => ({ banks: [] }));
    const banks = banksData.banks || [];
    
    // 카테고리별로 구분
    const bankList = banks.filter(b => b.category === 'bank');
    const insuranceList = banks.filter(b => b.category === 'insurance');
    const mutualList = banks.filter(b => b.category === 'mutual' || b.category === 'savings');
    
    // 기본 은행권 목록 (banks.yaml에 없는 경우)
    const defaultBanks = [
      { code: 'kb', name: 'KB국민은행' },
      { code: 'nh', name: '농협은행' },
      { code: 'sh', name: '신한은행' },
      { code: 'wr', name: '우리은행' },
      { code: 'hn', name: '하나은행' }
    ];
    
    // 기본 보험사 목록
    const defaultInsurance = [
      { code: 'kb_life', name: 'KB생명보험' },
      { code: 'samsung_life', name: '삼성생명보험' },
      { code: 'samsung_fire', name: '삼성화재보험' }
    ];
    
    // 기본 상호금융사 목록
    const defaultMutual = [
      { code: 'local_nh', name: '지역농협' },
      { code: 'saemaul', name: '새마을금고' },
      { code: 'credit_union', name: '신협' },
      { code: 'savings_bank', name: '저축은행' }
    ];
    
    // 은행권 렌더
    renderRateInstitutions('rateBanksList', bankList.length > 0 ? bankList : defaultBanks, 'bank');
    
    // 보험사 렌더
    renderRateInstitutions('rateInsuranceList', insuranceList.length > 0 ? insuranceList : defaultInsurance, 'insurance');
    
    // 상호금융사 렌더
    renderRateInstitutions('rateMutualList', mutualList.length > 0 ? mutualList : defaultMutual, 'mutual');
    
  } catch (error) {
    console.error('금리 규칙 로드 실패:', error);
    showError('금리 규칙 로드에 실패했습니다.');
  }
}

// 금융기관 리스트 렌더
function renderRateInstitutions(containerId, institutions, category) {
  const container = $(`#${containerId}`);
  if (!container) return;
  
  if (institutions.length === 0) {
    container.innerHTML = '<p class="muted">등록된 금융기관이 없습니다.</p>';
    return;
  }
  
  container.innerHTML = institutions.map(inst => {
    const name = inst.name || inst.code;
    return `
      <div class="rate-institution-item" data-code="${inst.code}" data-category="${category}">
        <div class="institution-name">- ${name}</div>
      </div>
    `;
  }).join('');
}

// 금리규칙 추가 버튼 이벤트
bindClick('#addBankRate', () => showAddInstitutionModal('bank'));
bindClick('#addInsuranceRate', () => showAddInstitutionModal('insurance'));
bindClick('#addMutualRate', () => showAddInstitutionModal('mutual'));
bindClick('#reloadRates', loadRates);

function showAddInstitutionModal(category) {
  alert(`${category === 'bank' ? '은행권' : category === 'insurance' ? '보험사' : '상호금융사'} 추가 기능 (구현 예정)`);
}

// 금리 규칙 저장
async function saveRates() {
  try {
    // 현재는 기본 저장만 수행 (추후 확장)
    showSuccess('금리 규칙이 저장되었습니다.');
  } catch (error) {
    console.error('금리 규칙 저장 실패:', error);
    showError('금리 규칙 저장에 실패했습니다.');
  }
}

// 백업 생성
async function createBackup() {
  try {
    await apiCall('/api/admin/backup', { method: 'POST' });
    showSuccess('백업이 생성되었습니다.');
    loadDataStatus();
  } catch (error) {
    console.error('백업 생성 실패:', error);
    showError('백업 생성에 실패했습니다.');
  }
}

// 초기 데이터 로드
function loadInitialData() {
  loadBanks();
  loadRules();
  loadRegions();
}

// ERC 룰 템플릿 관리
async function loadErcRuleTemplates() {
  try {
    const data = await apiCall('/api/admin/erc-rule-templates');
    ercRuleTemplates = Array.isArray(data.templates) ? data.templates : [];
    renderErcRuleTable();
    if (!currentErcRuleId && ercRuleTemplates.length) {
      setErcRuleEditor(ercRuleTemplates[0]);
    }
  } catch (error) {
    console.error('ERC 룰 템플릿 로드 실패:', error);
    showError('ERC 룰 템플릿 로드 실패');
  }
}

function renderErcRuleTable() {
  const tbody = $('#ercRuleTableBody');
  if (!tbody) return;
  const filter = $('#ercRuleFilter')?.value || 'all';
  const filtered = ercRuleTemplates.filter((tpl) => {
    if (filter === 'active') return tpl.isActive !== false;
    if (filter === 'inactive') return tpl.isActive === false;
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8">등록된 ERC 룰이 없습니다.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((tpl) => `
    <tr>
      <td>${tpl.ruleName || '-'}</td>
      <td>${tpl.lender || '-'}</td>
      <td>${tpl.productType || '-'}</td>
      <td>${formatPercentValue(tpl.baseRate)}</td>
      <td>${tpl.applyMonths || 36}</td>
      <td>${buildPolicySummary(tpl.policies || [])}</td>
      <td>${tpl.isActive === false ? '비활성' : '활성'}</td>
      <td>
        <button class="secondary" onclick="editErcRule('${tpl.id}')">편집</button>
        <button class="secondary" onclick="cloneErcRule('${tpl.id}')">복제</button>
        <button class="danger" onclick="toggleErcRule('${tpl.id}')">${tpl.isActive === false ? '활성화' : '비활성화'}</button>
      </td>
    </tr>
  `).join('');
}

function buildPolicySummary(policies) {
  return policies.map((p) => {
    if (p.type === 'DISCOUNT_PERCENT') return `${Math.round((p.percent || 0) * 100)}%감면`;
    const base = p.baseAmountType === 'CURRENT_BALANCE' ? '잔액' : '약정';
    if (p.type === 'EVENT_FREE_CAP_PERCENT') return `${Math.round((p.percent || 0) * 100)}%/회 면제(${base})`;
    if (p.type === 'CUMULATIVE_FREE_CAP_PERCENT') return `누적${Math.round((p.percent || 0) * 100)}%(${base})`;
    return p.type;
  }).join(' + ');
}

function formatPercentValue(value) {
  if (!Number.isFinite(value)) return '-';
  return `${(value * 100).toFixed(2)}%`;
}

function startNewErcRule() {
  currentErcRuleId = null;
  setErcRuleEditor({
    ruleName: '',
    lender: '',
    productType: 'MORTGAGE',
    ruleType: 'PRO_RATA_TIME',
    applyMonths: 36,
    baseRate: 0.012,
    policies: [],
    isActive: true,
    memo: ''
  });
}

function setErcRuleEditor(tpl) {
  if (!tpl) return;
  currentErcRuleId = tpl.id || null;
  $('#ercRuleName').value = tpl.ruleName || '';
  $('#ercRuleLender').value = tpl.lender || '';
  $('#ercRuleProductType').value = tpl.productType || 'MORTGAGE';
  $('#ercRuleApplyMonths').value = tpl.applyMonths || 36;
  $('#ercRuleBaseRate').value = tpl.baseRate !== undefined ? (tpl.baseRate * 100).toFixed(2) : '';
  $('#ercRuleMemo').value = tpl.memo || '';
  renderErcPolicyList(tpl.policies || []);
  clearErcPreview();
}

function renderErcPolicyList(policies) {
  const list = $('#ercPolicyList');
  if (!list) return;
  list.innerHTML = '';
  policies.forEach((policy) => list.appendChild(createErcPolicyRow(policy)));
}

function addErcPolicyRow() {
  const list = $('#ercPolicyList');
  if (!list) return;
  list.appendChild(createErcPolicyRow());
}

function createErcPolicyRow(data = {}) {
  const row = document.createElement('div');
  row.className = 'erc-policy-row';
  row.draggable = true;
  row.innerHTML = `
    <div class="policy-drag">↕</div>
    <div class="policy-fields">
      <label>타입
        <select class="policy-type">
          <option value="EVENT_FREE_CAP_PERCENT">EVENT_FREE_CAP_PERCENT</option>
          <option value="CUMULATIVE_FREE_CAP_PERCENT">CUMULATIVE_FREE_CAP_PERCENT</option>
          <option value="DISCOUNT_PERCENT">DISCOUNT_PERCENT</option>
        </select>
      </label>
      <label class="policy-base-wrap">기준금액
        <select class="policy-base">
          <option value="ORIGINATION_AMOUNT">ORIGINATION_AMOUNT</option>
          <option value="CURRENT_BALANCE">CURRENT_BALANCE</option>
        </select>
      </label>
      <label>percent(%)
        <input type="number" class="policy-percent" min="0" step="0.01" />
      </label>
      <label>메모
        <input type="text" class="policy-memo" placeholder="설명/메모" />
      </label>
    </div>
    <div class="policy-actions">
      <button type="button" class="secondary policy-up">위</button>
      <button type="button" class="secondary policy-down">아래</button>
      <button type="button" class="danger policy-remove">삭제</button>
    </div>
  `;

  const typeEl = $('.policy-type', row);
  const baseWrap = $('.policy-base-wrap', row);
  typeEl.value = data.type || 'EVENT_FREE_CAP_PERCENT';
  $('.policy-base', row).value = data.baseAmountType || 'ORIGINATION_AMOUNT';
  $('.policy-percent', row).value = data.percent !== undefined ? (data.percent * 100).toFixed(2) : '';
  $('.policy-memo', row).value = data.memo || '';

  const toggleBase = () => {
    baseWrap.style.display = typeEl.value === 'DISCOUNT_PERCENT' ? 'none' : 'block';
  };
  typeEl.addEventListener('change', toggleBase);
  toggleBase();

  $('.policy-remove', row).addEventListener('click', () => row.remove());
  $('.policy-up', row).addEventListener('click', () => movePolicyRow(row, -1));
  $('.policy-down', row).addEventListener('click', () => movePolicyRow(row, 1));

  row.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', 'erc-policy');
    row.classList.add('dragging');
  });
  row.addEventListener('dragend', () => row.classList.remove('dragging'));
  row.addEventListener('dragover', (e) => {
    e.preventDefault();
    const dragging = $('.erc-policy-row.dragging');
    if (!dragging || dragging === row) return;
    const list = row.parentElement;
    const rect = row.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    list.insertBefore(dragging, after ? row.nextSibling : row);
  });

  return row;
}

function movePolicyRow(row, direction) {
  const list = row.parentElement;
  if (!list) return;
  const rows = Array.from(list.children);
  const idx = rows.indexOf(row);
  const nextIdx = idx + direction;
  if (nextIdx < 0 || nextIdx >= rows.length) return;
  list.insertBefore(row, direction > 0 ? rows[nextIdx].nextSibling : rows[nextIdx]);
}

function collectErcRuleFromEditor() {
  const policies = Array.from($$('#ercPolicyList .erc-policy-row')).map((row) => {
    const type = $('.policy-type', row).value;
    return {
      type,
      baseAmountType: type === 'DISCOUNT_PERCENT' ? undefined : $('.policy-base', row).value,
      percent: parseFloat($('.policy-percent', row).value || '0') / 100,
      memo: $('.policy-memo', row).value.trim()
    };
  });

  return {
    id: currentErcRuleId,
    ruleName: $('#ercRuleName').value.trim(),
    lender: $('#ercRuleLender').value.trim(),
    productType: $('#ercRuleProductType').value.trim() || 'MORTGAGE',
    ruleType: 'PRO_RATA_TIME',
    applyMonths: Number($('#ercRuleApplyMonths').value || 36),
    baseRate: parseFloat($('#ercRuleBaseRate').value || '0') / 100,
    policies,
    isActive: true,
    memo: $('#ercRuleMemo').value.trim()
  };
}

async function saveErcRuleTemplate() {
  const payload = collectErcRuleFromEditor();
  if (!payload.ruleName || !payload.lender || !Number.isFinite(payload.baseRate)) {
    showError('룰명/금융사/baseRate를 확인하세요.');
    return;
  }
  try {
    let result;
    if (payload.id) {
      result = await apiCall(`/api/admin/erc-rule-templates/${payload.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    } else {
      result = await apiCall('/api/admin/erc-rule-templates', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }
    currentErcRuleId = result?.template?.id || payload.id;
    await loadErcRuleTemplates();
    showSuccess('ERC 룰이 저장되었습니다.');
  } catch (error) {
    console.error('ERC 룰 저장 실패:', error);
    showError('ERC 룰 저장 실패');
  }
}

function resetErcRuleEditor() {
  if (currentErcRuleId) {
    const tpl = ercRuleTemplates.find((t) => t.id === currentErcRuleId);
    if (tpl) setErcRuleEditor(tpl);
    return;
  }
  startNewErcRule();
}

async function runErcRulePreview() {
  const status = $('#ercPreviewStatus');
  status.textContent = '';
  const template = collectErcRuleFromEditor();
  if (!template.ruleName || !template.lender) {
    status.textContent = '룰명/금융사를 먼저 입력하세요.';
    return;
  }
  const sample = {
    startDate: $('#previewStartDate').value,
    payoffDate: $('#previewPayoffDate').value,
    originationAmount: Number($('#previewOriginationAmount').value || 0),
    currentBalance: Number($('#previewCurrentBalance').value || 0),
    payoffAmount: Number($('#previewPayoffAmount').value || 0),
    cumFreeUsedAmount: Number($('#previewCumUsedAmount').value || 0)
  };
  try {
    const result = await apiCall('/api/admin/erc-rule-templates/preview', {
      method: 'POST',
      body: JSON.stringify({ template, sample })
    });
    renderErcPreviewResult(result);
  } catch (error) {
    console.error('ERC 프리뷰 실패:', error);
    status.textContent = '프리뷰 계산 실패';
  }
}

function renderErcPreviewResult(result) {
  const wrap = $('#ercPreviewResult');
  if (!wrap) return;
  const applied = (result.appliedPolicies || []).map((p) => `
    <div class="preview-item">
      <span class="preview-label">${p.type}</span>
      <span class="preview-value">${p.message || ''}</span>
    </div>
  `).join('');
  wrap.innerHTML = `
    <div class="preview-item"><span class="preview-label">chargedAmount</span><span class="preview-value">${formatNumber(result.chargedAmount)}</span></div>
    <div class="preview-item"><span class="preview-label">feeBase</span><span class="preview-value">${formatNumber(result.feeBase)}</span></div>
    <div class="preview-item"><span class="preview-label">fee</span><span class="preview-value">${formatNumber(result.fee)}</span></div>
    <div class="preview-item"><span class="preview-label">remainRatio</span><span class="preview-value">${(result.remainRatio * 100).toFixed(2)}%</span></div>
    <div class="preview-section">
      <h4>적용된 정책 로그</h4>
      ${applied || '<div class="muted">정책 없음</div>'}
    </div>
  `;
}

function clearErcPreview() {
  const wrap = $('#ercPreviewResult');
  if (wrap) wrap.innerHTML = '';
  const status = $('#ercPreviewStatus');
  if (status) status.textContent = '';
}

window.editErcRule = function(id) {
  const tpl = ercRuleTemplates.find((t) => t.id === id);
  if (tpl) setErcRuleEditor(tpl);
};

window.cloneErcRule = async function(id) {
  try {
    const result = await apiCall(`/api/admin/erc-rule-templates/${id}/clone`, { method: 'POST' });
    if (result?.template) {
      await loadErcRuleTemplates();
      setErcRuleEditor(result.template);
    }
  } catch (error) {
    console.error('ERC 룰 복제 실패:', error);
    showError('ERC 룰 복제 실패');
  }
};

window.toggleErcRule = async function(id) {
  const tpl = ercRuleTemplates.find((t) => t.id === id);
  if (!tpl) return;
  try {
    await apiCall(`/api/admin/erc-rule-templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...tpl, isActive: tpl.isActive === false })
    });
    await loadErcRuleTemplates();
  } catch (error) {
    console.error('ERC 룰 상태 변경 실패:', error);
    showError('ERC 룰 상태 변경 실패');
  }
};

function formatNumber(value) {
  if (!Number.isFinite(value)) return '-';
  return Math.round(value).toLocaleString('ko-KR');
}

// 모달 표시 함수들 (기본 구현)
function showAddBankModal() {
  alert('금융기관 추가 모달 (구현 예정)');
}

function showAddRuleModal() {
  alert('대출 규칙 추가 모달 (구현 예정)');
}

function showAddRegionModal() {
  alert('지역 추가 모달 (구현 예정)');
}

// 기타 함수들 (기본 구현)
function searchBanks() {
  alert('금융기관 검색 (구현 예정)');
}

function saveDtiDsrSettings() {
  alert('DTI/DSR 설정 저장 (구현 예정)');
}

function resetDtiDsrSettings() {
  alert('DTI/DSR 설정 초기화 (구현 예정)');
}

function uploadKbData() {
  alert('KB 데이터 업로드 (구현 예정)');
}

function downloadKbData() {
  alert('KB 데이터 다운로드 (구현 예정)');
}

function uploadUnitData() {
  alert('단위 데이터 업로드 (구현 예정)');
}

function downloadUnitData() {
  alert('단위 데이터 다운로드 (구현 예정)');
}

function restoreBackup() {
  alert('백업 복원 (구현 예정)');
}

// 전역 함수들 (HTML에서 호출)
window.editBank = function(code) {
  alert(`금융기관 ${code} 편집 (구현 예정)`);
};

window.deleteBank = function(code) {
  if (confirm(`금융기관 ${code}를 삭제하시겠습니까?`)) {
    alert('삭제 기능 구현 예정');
  }
};

window.editRule = function(key) {
  alert(`대출 규칙 ${key} 편집 (구현 예정)`);
};

window.deleteRule = function(key) {
  if (confirm(`대출 규칙 ${key}를 삭제하시겠습니까?`)) {
    alert('삭제 기능 구현 예정');
  }
};

window.editRegion = function(key) {
  alert(`지역 ${key} 편집 (구현 예정)`);
};

window.deleteRegion = function(key) {
  if (confirm(`지역 ${key}를 삭제하시겠습니까?`)) {
    alert('삭제 기능 구현 예정');
  }
};