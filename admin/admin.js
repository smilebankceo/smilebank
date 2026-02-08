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
let dtiLtvRegionalRules = {};
let dtiRegionsData = null;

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

function applyRegionAllDti(regionCode, percent) {
  if (!dtiRegionsData || !dtiRegionsData.regions || !dtiRegionsData.regions[regionCode]) return;
  const region = dtiRegionsData.regions[regionCode];
  if (!dtiLtvRegionalRules[regionCode]) dtiLtvRegionalRules[regionCode] = {};
  const regionRule = dtiLtvRegionalRules[regionCode];
  const v = percent / 100;
  regionRule.dti = v;
  regionRule._dtiAll = true;
  const districts = region.districts || {};
  Object.entries(districts).forEach(([districtCode, district]) => {
    if (!regionRule.districts) regionRule.districts = {};
    if (!regionRule.districts[districtCode]) regionRule.districts[districtCode] = {};
    const distRule = regionRule.districts[districtCode];
    distRule.dti = v;
    distRule._dtiAll = true;
    const dongs = Array.isArray(district.dongs) ? district.dongs : [];
    if (dongs.length) {
      if (!distRule.dongs) distRule.dongs = {};
      dongs.forEach((dongName) => {
        if (!distRule.dongs[dongName]) distRule.dongs[dongName] = {};
        distRule.dongs[dongName].dti = v;
      });
    }
  });
}

function applyRegionAllLtv(regionCode, percent) {
  if (!dtiRegionsData || !dtiRegionsData.regions || !dtiRegionsData.regions[regionCode]) return;
  const region = dtiRegionsData.regions[regionCode];
  if (!dtiLtvRegionalRules[regionCode]) dtiLtvRegionalRules[regionCode] = {};
  const regionRule = dtiLtvRegionalRules[regionCode];
  const v = percent / 100;
  regionRule.ltv = v;
  regionRule._ltvAll = true;
  const districts = region.districts || {};
  Object.entries(districts).forEach(([districtCode, district]) => {
    if (!regionRule.districts) regionRule.districts = {};
    if (!regionRule.districts[districtCode]) regionRule.districts[districtCode] = {};
    const distRule = regionRule.districts[districtCode];
    distRule.ltv = v;
    distRule._ltvAll = true;
    const dongs = Array.isArray(district.dongs) ? district.dongs : [];
    if (dongs.length) {
      if (!distRule.dongs) distRule.dongs = {};
      dongs.forEach((dongName) => {
        if (!distRule.dongs[dongName]) distRule.dongs[dongName] = {};
        distRule.dongs[dongName].ltv = v;
      });
    }
  });
}

// 초기화
document.addEventListener('DOMContentLoaded', () => {
  initializeAdmin();
  bindEvents();
  loadInitialData();
});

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
  bindClick('#goMortgageBenefits', () => showPage('mortgage-benefits'));
  bindClick('#goMortgageProducts', () => showPage('mortgage-products'));
  bindClick('#goJeonseLimit', () => showPage('jeonse-limit'));
  bindClick('#goDtiDsr', () => showPage('dti-dsr'));
  bindClick('#goRegions', () => showPage('regions'));
  bindClick('#goData', () => showPage('data'));
  bindClick('#goRates', () => showPage('rates'));
  bindClick('#logout', logout);

  // 로그인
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

  // DTI/DSR 설정
  bindClick('#saveDtiDsrSettings', () => saveDtiDsrSettings());
  bindClick('#resetDtiDsrSettings', () => resetDtiDsrSettings());
  bindClick('#saveJeonseLimitSettings', () => saveJeonseLimitSettings());
  bindClick('#resetJeonseLimitSettings', () => resetJeonseLimitSettings());
  bindClick('#saveMortgageBenefitSettings', () => saveMortgageBenefitSettings());
  bindClick('#resetMortgageBenefitSettings', () => resetMortgageBenefitSettings());
  bindClick('#addMortgageBenefitCondition', () => addMortgageBenefitCondition());
  bindClick('#removeMortgageBenefitCondition', () => removeMortgageBenefitCondition());
bindClick('#closeRegionDtiLtvModal', () => closeRegionDtiLtvModal());
bindClick('#cancelRegionDtiLtv', () => closeRegionDtiLtvModal());
bindClick('#saveRegionDtiLtv', () => saveRegionDtiLtv());
  document.getElementById('admin-mortgage-benefits')?.addEventListener('click', (e) => {
    const addBtn = e.target.closest('.btn-add-bank');
    const removeBtn = e.target.closest('.btn-remove-bank');
    if (addBtn) {
      const benefit = addBtn.dataset.benefit;
      if (benefit) showAddBankToBenefitModal(benefit);
    } else if (removeBtn) {
      const benefit = removeBtn.dataset.benefit;
      const container = document.querySelector(`.bank-pills[data-benefit="${benefit}"]`);
      if (!container) return;
      const list = getBankPillsFromContainer(container);
      try {
        sessionStorage.setItem('benefit_delete_banks', JSON.stringify(list));
        sessionStorage.setItem('benefit_delete_key', benefit);
      } catch (_) {}
      const url = '/admin/benefit-delete.html?benefit=' + encodeURIComponent(benefit);
      window.open(url, 'benefit_delete_' + benefit, 'width=440,height=420,scrollbars=yes');
    }
  });

  window.addEventListener('message', (e) => {
    if (e.data?.type === 'mortgageBenefitBanksUpdate') {
      const { benefit, banks: newList } = e.data;
      const container = document.querySelector(`.bank-pills[data-benefit="${benefit}"]`);
      if (container) renderBankPills(container, Array.isArray(newList) ? newList : []);
    } else if (e.data?.type === 'mortgageBenefitRatesUpdated') {
      const { benefit } = e.data;
      const container = document.querySelector(`.bank-pills[data-benefit="${benefit}"]`);
      if (container) renderBankPills(container, getBankPillsFromContainer(container));
    } else if (e.data?.type === 'mortgageBenefitConditionsRemove') {
      const keysToRemove = Array.isArray(e.data.keysToRemove) ? e.data.keysToRemove : [];
      const keysToRestore = Array.isArray(e.data.keysToRestore) ? e.data.keysToRestore : [];
      const container = document.getElementById('mortgage-benefit-groups');
      if (!container) return;
      keysToRemove.forEach((key) => {
        const group = container.querySelector('.setting-group[data-benefit="' + key + '"]');
        if (group) group.remove();
      });
      keysToRestore.forEach((key) => restoreBenefitGroup(key));
      (async () => {
        await saveMortgageBenefitSettings(keysToRemove);
      })();
    }
  });
  bindClick('#saveMortgageProducts', () => saveMortgageProducts());
  bindClick('#reloadMortgageProducts', () => loadMortgageProducts());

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
    case 'mortgage-benefits':
      renderMortgageBenefits();
      break;
    case 'mortgage-products':
      loadMortgageProducts();
      break;
    case 'jeonse-limit':
      renderJeonseGuide();
      break;
    case 'dti-dsr':
      loadDtiDsrSettings();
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
  }
}

async function renderJeonseGuide() {
  await loadJeonseLimitSettings();
  
  // 입력 필드 변경 시 실시간 미리보기 업데이트
  $('#hfDebtRate').addEventListener('input', updateJeonsePreview);
  $('#hugDebtRate').addEventListener('input', updateJeonsePreview);
  $('#sgiDebtRate').addEventListener('input', updateJeonsePreview);
}

async function renderMortgageBenefits() {
  await loadMortgageBenefitSettings();
}

const MORTGAGE_BENEFIT_KEYS = ['salary50w', 'autoTransfer3', 'savings10w'];

const MORTGAGE_BENEFIT_BANKS_DEFAULT = {
  salary50w: [],
  autoTransfer3: [],
  savings10w: []
};

const COMMON_BANKS = ['KB국민', '농협', '신한', '우리', '하나'];

function mortgageBenefitDefaults() {
  return {
    salary50w: 0.1,
    autoTransfer3: 0.1,
    savings10w: 0.1
  };
}

function mortgageBenefitBanksDefaults() {
  return { ...MORTGAGE_BENEFIT_BANKS_DEFAULT };
}

function renderBankPills(container, banks) {
  if (!container) return;
  const benefitKey = container.dataset.benefit || '';
  const list = Array.isArray(banks) ? banks : [];
  container.innerHTML = '';
  list.forEach((name) => {
    const pill = document.createElement('span');
    pill.className = 'bank-pill';
    pill.dataset.name = name;
    pill.setAttribute('aria-hidden', 'true');
    container.appendChild(pill);
  });
  const wrap = container.closest('.benefit-banks');
  if (!wrap) return;
  const listMortgage = wrap.querySelector('.bank-rate-list[data-type="mortgage"]');
  const listJeonse = wrap.querySelector('.bank-rate-list[data-type="jeonse"]');
  if (listMortgage) {
    listMortgage.innerHTML = '';
    list.forEach((name) => {
      const rate = getStoredRate(benefitKey, name, 'mortgage');
      const row = document.createElement('div');
      row.className = 'bank-rate-row';
      const link = document.createElement('span');
      link.className = 'bank-name-link';
      link.textContent = name + ' (' + rate + '%)';
      link.title = '클릭 시 상세 창 열기';
      link.style.cursor = 'pointer';
      link.addEventListener('click', () => {
        const group = container.closest('.setting-group');
        const titleParam = (group && benefitKey.startsWith('custom_')) ? '&title=' + encodeURIComponent((group.querySelector('h4')?.textContent || '')) : '';
        const url = '/admin/benefit-detail.html?bank=' + encodeURIComponent(name) + '&benefit=' + encodeURIComponent(benefitKey) + titleParam;
        window.open(url, 'benefit_' + benefitKey + '_' + encodeURIComponent(name), 'width=480,height=320,scrollbars=yes');
      });
      row.appendChild(link);
      listMortgage.appendChild(row);
    });
  }
  if (listJeonse) {
    listJeonse.innerHTML = '';
    list.forEach((name) => {
      const rate = getStoredRate(benefitKey, name, 'jeonse');
      const row = document.createElement('div');
      row.className = 'bank-rate-row';
      const link = document.createElement('span');
      link.className = 'bank-name-link';
      link.textContent = name + ' (' + rate + '%)';
      link.title = '클릭 시 상세 창 열기';
      link.style.cursor = 'pointer';
      link.addEventListener('click', () => {
        const group = container.closest('.setting-group');
        const titleParam = (group && benefitKey.startsWith('custom_')) ? '&title=' + encodeURIComponent((group.querySelector('h4')?.textContent || '')) : '';
        const url = '/admin/benefit-detail.html?bank=' + encodeURIComponent(name) + '&benefit=' + encodeURIComponent(benefitKey) + titleParam;
        window.open(url, 'benefit_' + benefitKey + '_' + encodeURIComponent(name), 'width=480,height=320,scrollbars=yes');
      });
      row.appendChild(link);
      listJeonse.appendChild(row);
    });
  }
}

function getBankPillsFromContainer(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll('.bank-pill')).map((p) => p.dataset.name || p.textContent).filter(Boolean);
}

async function showAddBankToBenefitModal(benefit) {
  const pillsEl = document.querySelector(`.bank-pills[data-benefit="${benefit}"]`);
  if (!pillsEl) return;
  const alreadyAdded = getBankPillsFromContainer(pillsEl);
  let banks = [];
  try {
    const data = await apiCall('/api/admin/banks');
    banks = Array.isArray(data.banks) ? data.banks : (data && data.banks) ? data.banks : [];
  } catch (_) {}
  const list = banks.filter((b) => b && (b.name || b.code)).map((b) => ({ code: b.code, name: b.name || b.code }));
  const available = list.filter((b) => !alreadyAdded.includes(b.name));
  if (available.length === 0) {
    alert('추가할 수 있는 금융사가 없습니다.\n(금융기관 관리에서 금융사를 등록하거나, 이미 모두 추가된 상태입니다.)');
    return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'benefit-bank-modal-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;z-index:9999;';
  const modal = document.createElement('div');
  modal.className = 'benefit-bank-modal';
  modal.style.cssText = 'background:#fff;padding:1.5rem;border-radius:8px;min-width:280px;box-shadow:0 4px 20px rgba(0,0,0,0.15);';
  modal.innerHTML = '<h3 style="margin:0 0 1rem 0;font-size:1rem;">금융사 선택</h3><select id="benefitBankSelect" style="width:100%;padding:8px 12px;margin-bottom:1rem;font-size:14px;"></select><div style="display:flex;gap:0.5rem;justify-content:flex-end;"><button type="button" class="secondary benefit-bank-modal-cancel">취소</button><button type="button" class="primary benefit-bank-modal-add">추가</button></div>';
  const select = modal.querySelector('#benefitBankSelect');
  available.forEach((b) => {
    const opt = document.createElement('option');
    opt.value = b.name;
    opt.textContent = b.name;
    select.appendChild(opt);
  });
  const close = () => { overlay.remove(); };
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  modal.querySelector('.benefit-bank-modal-add').addEventListener('click', () => {
    const name = select.value;
    if (!name) return;
    const list = getBankPillsFromContainer(pillsEl);
    if (list.includes(name)) { close(); return; }
    list.push(name);
    renderBankPills(pillsEl, list);
    close();
  });
  modal.querySelector('.benefit-bank-modal-cancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
}

function getStoredRate(benefit, bankName, type) {
  try {
    const key = 'benefit_rate_' + benefit + '_' + encodeURIComponent(bankName) + '_' + type;
    const v = localStorage.getItem(key);
    return v !== null && v !== '' ? v : '0.1';
  } catch (_) {
    return '0.1';
  }
}

function escapeHtml(s) {
  const t = String(s);
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function loadMortgageBenefitSettings() {
  try {
    const response = await apiCall('/api/admin/mortgage-benefits');
    const data = (response && response.success && response.data != null) ? response.data : mortgageBenefitDefaults();
    const banks = (data && data.banks && typeof data.banks === 'object') ? data.banks : mortgageBenefitBanksDefaults();
    const benefitTitles = (data && data.benefitTitles && typeof data.benefitTitles === 'object') ? data.benefitTitles : {};
    const hiddenBenefits = Array.isArray(data.hiddenBenefits) ? data.hiddenBenefits : [];
    const benefitRateEl = (id) => document.getElementById(id);
    if (benefitRateEl('benefitRateSalary50w')) benefitRateEl('benefitRateSalary50w').value = data.salary50w ?? 0.1;
    if (benefitRateEl('benefitRateAutoTransfer3')) benefitRateEl('benefitRateAutoTransfer3').value = data.autoTransfer3 ?? 0.1;
    if (benefitRateEl('benefitRateSavings10w')) benefitRateEl('benefitRateSavings10w').value = data.savings10w ?? 0.1;
    MORTGAGE_BENEFIT_KEYS.forEach((key) => {
      const el = document.querySelector(`.bank-pills[data-benefit="${key}"]`);
      renderBankPills(el, banks[key] ?? MORTGAGE_BENEFIT_BANKS_DEFAULT[key] ?? []);
    });
    const savedOrder = Array.isArray(data.benefitOrder) ? data.benefitOrder : [];
    const bankKeys = Object.keys(banks || {});
    const dataCustomKeys = Object.keys(data).filter((k) => typeof k === 'string' && k.startsWith('custom_'));
    const allCustom = [...new Set([...bankKeys, ...dataCustomKeys])].filter((k) => k.startsWith('custom_'));
    const orderCustom = savedOrder.filter((k) => k.startsWith('custom_'));
    const seen = new Set(orderCustom);
    const customKeys = [...orderCustom, ...allCustom.filter((k) => !seen.has(k))];
    const container = document.getElementById('mortgage-benefit-groups');
    let insertAfter = container ? [...container.querySelectorAll('.setting-group[data-benefit]')].filter((g) => MORTGAGE_BENEFIT_KEYS.includes(g.dataset.benefit)).pop() : null;
    for (let i = 0; i < customKeys.length; i++) {
      const key = customKeys[i];
      const title = benefitTitles[key] || key;
      const rate = Number(data[key]) || 0.1;
      const node = createBenefitGroup(key, title, rate, (banks && banks[key]) || [], insertAfter);
      if (node) insertAfter = node;
    }
    if (container) {
      hiddenBenefits.forEach((key) => {
        const group = container.querySelector('.setting-group[data-benefit="' + key + '"]');
        if (group) group.remove();
      });
    }
  } catch (error) {
    console.error('담보대출 우대 설정 로드 실패:', error);
    const defaults = mortgageBenefitDefaults();
    const bankDefaults = mortgageBenefitBanksDefaults();
    const benefitRateEl = (id) => document.getElementById(id);
    if (benefitRateEl('benefitRateSalary50w')) benefitRateEl('benefitRateSalary50w').value = defaults.salary50w;
    if (benefitRateEl('benefitRateAutoTransfer3')) benefitRateEl('benefitRateAutoTransfer3').value = defaults.autoTransfer3;
    if (benefitRateEl('benefitRateSavings10w')) benefitRateEl('benefitRateSavings10w').value = defaults.savings10w;
    MORTGAGE_BENEFIT_KEYS.forEach((key) => {
      const el = document.querySelector(`.bank-pills[data-benefit="${key}"]`);
      renderBankPills(el, bankDefaults[key] ?? []);
    });
  }
}

async function saveMortgageBenefitSettings(removeKeys) {
  try {
    const keys = getAllBenefitKeys();
    const payload = {};
    const banks = {};
    const benefitTitles = {};
    const container = document.getElementById('mortgage-benefit-groups');
    for (const key of keys) {
      const group = container ? container.querySelector('.setting-group[data-benefit="' + key + '"]') : null;
      if (!group) continue;
      const input = group.querySelector('input[type="hidden"]');
      const rate = input ? parseFloat(input.value) : 0.1;
      if (Number.isNaN(rate) || rate < 0 || rate > 1) {
        alert('우대금리는 0 ~ 1 사이의 값으로 입력해주세요. (항목: ' + key + ')');
        return;
      }
      payload[key] = rate;
      const pillsEl = group.querySelector('.bank-pills[data-benefit="' + key + '"]');
      banks[key] = pillsEl ? getBankPillsFromContainer(pillsEl) : [];
      if (key.startsWith('custom_')) {
        const h4 = group.querySelector('h4');
        if (h4) benefitTitles[key] = h4.textContent || key;
      }
    }
    payload.banks = banks;
    payload.benefitTitles = typeof benefitTitles === 'object' ? benefitTitles : {};
    payload.benefitOrder = keys;
    const containerForHidden = document.getElementById('mortgage-benefit-groups');
    payload.hiddenBenefits = containerForHidden
      ? MORTGAGE_BENEFIT_KEYS.filter((k) => !containerForHidden.querySelector('.setting-group[data-benefit="' + k + '"]'))
      : [];
    if (Array.isArray(removeKeys) && removeKeys.length > 0) {
      payload.removeKeys = removeKeys.filter((k) => typeof k === 'string' && k.trim());
    }

    const saveUrl = (typeof window !== 'undefined' && window.location && window.location.origin)
      ? window.location.origin + '/api/admin/mortgage-benefits'
      : '/api/admin/mortgage-benefits';
    const result = await apiCall(saveUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (result.success) {
      const status = $('#mortgageBenefitStatus');
      status.textContent = '설정이 저장되었습니다.';
      status.className = 'status-message success';
      setTimeout(() => {
        status.textContent = '';
        status.className = 'status-message';
      }, 3000);
    }
  } catch (error) {
    console.error('담보대출 우대 설정 저장 실패:', error);
    const status = $('#mortgageBenefitStatus');
    status.textContent = '설정 저장에 실패했습니다.';
    status.className = 'status-message error';
  }
}

function addMortgageBenefitCondition() {
  const title = prompt('추가할 우대 항목 이름을 입력하세요', '');
  if (!title || !title.trim()) return;
  const key = 'custom_' + Date.now();
  createBenefitGroup(key, title.trim(), 0.1, []);
}

function removeMortgageBenefitCondition() {
  const container = document.getElementById('mortgage-benefit-groups');
  if (!container) return;
  const hiddenDefaults = MORTGAGE_BENEFIT_KEYS.filter((k) => !container.querySelector('.setting-group[data-benefit="' + k + '"]'));
  const items = [];
  hiddenDefaults.forEach((key) => {
    items.push({ key, title: MORTGAGE_BENEFIT_TITLES[key] || key, disabled: true });
  });
  const groups = container.querySelectorAll('.setting-group[data-benefit]');
  groups.forEach((g) => {
    const key = g.dataset.benefit;
    if (!key) return;
    const h4 = g.querySelector('h4');
    const title = (h4 && h4.textContent) ? h4.textContent.trim() : (MORTGAGE_BENEFIT_TITLES[key] || key);
    items.push({ key, title, disabled: false });
  });
  if (items.length === 0) {
    alert('삭제할 우대 항목이 없습니다.');
    return;
  }
  try {
    sessionStorage.setItem('benefit_remove_items', JSON.stringify(items));
  } catch (_) {}
  window.open('/admin/benefit-remove.html', 'benefit_remove', 'width=520,height=480,scrollbars=yes');
}

const MORTGAGE_BENEFIT_TITLES = {
  salary50w: '급여 (50만원이상/월)',
  autoTransfer3: '자동이체 (3건/월)',
  savings10w: '적금 (10만원이상/월)'
};

function restoreBenefitGroup(key) {
  if (!MORTGAGE_BENEFIT_KEYS.includes(key)) return;
  const title = MORTGAGE_BENEFIT_TITLES[key] || key;
  createBenefitGroup(key, title, 0.1, MORTGAGE_BENEFIT_BANKS_DEFAULT[key] || []);
}

function createBenefitGroup(key, title, rate, banks, insertAfterNode) {
  const container = document.getElementById('mortgage-benefit-groups');
  const first = document.getElementById('benefit-group-template') || container?.querySelector('.setting-group[data-benefit]');
  if (!container || !first) return null;
  const clone = first.cloneNode(true);
  clone.removeAttribute('data-benefit-template');
  clone.removeAttribute('aria-hidden');
  clone.style.display = '';
  clone.dataset.benefit = key;
  const h4 = clone.querySelector('h4');
  if (h4) h4.textContent = title;
  const hiddenInput = clone.querySelector('input[type="hidden"]');
  if (hiddenInput) {
    hiddenInput.id = 'benefitRate' + key.replace(/[^a-zA-Z0-9_]/g, '_');
    hiddenInput.value = rate;
  }
  clone.querySelectorAll('[data-benefit]').forEach((el) => { el.dataset.benefit = key; });
  const pillsEl = clone.querySelector('.bank-pills');
  if (pillsEl) pillsEl.innerHTML = '';
  const wrap = clone.querySelector('.benefit-rates-wrap');
  if (wrap) wrap.querySelectorAll('.bank-rate-list').forEach((list) => { list.innerHTML = ''; });
  if ((key || '').startsWith('custom_')) {
    if (insertAfterNode && insertAfterNode.parentNode === container) {
      insertAfterNode.after(clone);
    } else {
      const actionsEl = container.querySelector('.setting-actions');
      if (actionsEl) container.insertBefore(clone, actionsEl);
      else container.appendChild(clone);
    }
  } else {
    const groups = container.querySelectorAll('.setting-group[data-benefit]');
    let lastDefault = null;
    groups.forEach((g) => {
      if (MORTGAGE_BENEFIT_KEYS.includes(g.dataset.benefit)) lastDefault = g;
    });
    if (lastDefault) lastDefault.after(clone);
    else container.insertBefore(clone, container.firstChild);
  }
  if (pillsEl) renderBankPills(pillsEl, Array.isArray(banks) ? banks : []);
  return clone;
}

function getAllBenefitKeys() {
  const container = document.getElementById('mortgage-benefit-groups');
  if (!container) return [];
  return Array.from(container.querySelectorAll('.setting-group[data-benefit]')).map((g) => g.dataset.benefit).filter(Boolean);
}

async function resetMortgageBenefitSettings() {
  if (!confirm('추가한 항목이 모두 삭제 되고, 기본항목만 남게 됩니다.')) return;
  const container = document.getElementById('mortgage-benefit-groups');
  if (!container) return;
  container.querySelectorAll('.setting-group[data-benefit]').forEach((g) => {
    if ((g.dataset.benefit || '').startsWith('custom_')) g.remove();
  });
  MORTGAGE_BENEFIT_KEYS.forEach((key) => {
    if (!container.querySelector('.setting-group[data-benefit="' + key + '"]')) restoreBenefitGroup(key);
  });
  const defaults = mortgageBenefitDefaults();
  const bankDefaults = mortgageBenefitBanksDefaults();
  const benefitRateEl = (id) => document.getElementById(id);
  if (benefitRateEl('benefitRateSalary50w')) benefitRateEl('benefitRateSalary50w').value = defaults.salary50w;
  if (benefitRateEl('benefitRateAutoTransfer3')) benefitRateEl('benefitRateAutoTransfer3').value = defaults.autoTransfer3;
  if (benefitRateEl('benefitRateSavings10w')) benefitRateEl('benefitRateSavings10w').value = defaults.savings10w;
  MORTGAGE_BENEFIT_KEYS.forEach((key) => {
    const el = document.querySelector(`.bank-pills[data-benefit="${key}"]`);
    renderBankPills(el, bankDefaults[key] ?? []);
  });
  await saveMortgageBenefitSettings();
}

async function loadMortgageProducts() {
  const editor = $('#mortgageProductsEditor');
  if (editor) editor.placeholder = 'YAML 내용을 불러오는 중입니다...';
  try {
    const response = await apiCall('/api/admin/mortgage-products');
    if (response && response.success) {
      if (editor) editor.value = response.raw || '';
      const status = $('#mortgageProductsStatus');
      if (status) {
        status.textContent = '불러오기 완료';
        status.className = 'status-message success';
        setTimeout(() => {
          status.textContent = '';
          status.className = 'status-message';
        }, 2000);
      }
    }
  } catch (error) {
    console.error('주담대 상품 설정 로드 실패:', error);
    const status = $('#mortgageProductsStatus');
    if (status) {
      status.textContent = '불러오기에 실패했습니다.';
      status.className = 'status-message error';
    }
  }
}

async function saveMortgageProducts() {
  const editor = $('#mortgageProductsEditor');
  const content = editor ? editor.value : '';
  if (!content.trim()) {
    alert('저장할 YAML 내용을 입력해주세요.');
    return;
  }
  try {
    const response = await apiCall('/api/admin/mortgage-products', {
      method: 'POST',
      body: JSON.stringify({ raw: content })
    });
    const status = $('#mortgageProductsStatus');
    if (response && response.success) {
      if (status) {
        status.textContent = '설정이 저장되었습니다.';
        status.className = 'status-message success';
        setTimeout(() => {
          status.textContent = '';
          status.className = 'status-message';
        }, 3000);
      }
    } else if (status) {
      status.textContent = response?.error || '설정 저장에 실패했습니다.';
      status.className = 'status-message error';
    }
  } catch (error) {
    console.error('주담대 상품 설정 저장 실패:', error);
    const status = $('#mortgageProductsStatus');
    if (status) {
      status.textContent = '설정 저장에 실패했습니다.';
      status.className = 'status-message error';
    }
  }
}

function updateJeonsePreview() {
  const hfRate = $('#hfDebtRate').value || '27';
  const hugRate = $('#hugDebtRate').value || '5.5';
  const sgiRate = $('#sgiDebtRate').value || '5.5';
  
  $('#hfDebtRateDisplay').textContent = hfRate;
  $('#hugDebtRateDisplay').textContent = hugRate;
  $('#sgiDebtRateDisplay').textContent = sgiRate;
}

async function loadJeonseLimitSettings() {
  try {
    const response = await apiCall('/api/admin/jeonse-limit');
    if (response.success && response.data) {
      $('#hfDebtRate').value = response.data.hfDebtRate ?? 27;
      $('#hugDebtRate').value = response.data.hugDebtRate ?? 5.5;
      $('#sgiDebtRate').value = response.data.sgiDebtRate ?? 5.5;
      $('#hfJeonseRatio').value = response.data.hfJeonseRatio ?? 0;
      $('#hugJeonseRatio').value = response.data.hugJeonseRatio ?? 0;
      updateJeonsePreview();
    }
  } catch (error) {
    console.error('전세대출 한도 설정 로드 실패:', error);
    // 기본값 사용
    $('#hfDebtRate').value = 27;
    $('#hugDebtRate').value = 5.5;
    $('#sgiDebtRate').value = 5.5;
    $('#hfJeonseRatio').value = 0;
    $('#hugJeonseRatio').value = 0;
    updateJeonsePreview();
  }
}

async function loadDtiDsrSettings() {
  try {
    const [rulesData, banksResp, regionsResp] = await Promise.all([
      apiCall('/api/admin/rules').catch(() => ({})),
      apiCall('/api/admin/banks').catch(() => ({ banks: [] })),
      apiCall('/api/admin/regions').catch(() => ({ regions: {}, templates: {} }))
    ]);

    renderBankDsrTable(rulesData, banksResp.banks || []);
    dtiLtvRegionalRules = (rulesData && rulesData.regional_dti_ltv && typeof rulesData.regional_dti_ltv === 'object')
      ? rulesData.regional_dti_ltv
      : {};
    dtiRegionsData = regionsResp || { regions: {}, templates: {} };
    renderRegionDtiLtvTable();
  } catch (error) {
    console.error('DTI/DSR 설정 로드 실패:', error);
  }
}

function renderBankDsrTable(rulesData, banks) {
  const container = document.getElementById('bankDsrTable');
  if (!container) return;
  const dsrByBank = (rulesData && rulesData.dsr_by_bank && typeof rulesData.dsr_by_bank === 'object') ? rulesData.dsr_by_bank : {};
  const list = Array.isArray(banks) ? banks : [];
  if (!list.length) {
    container.innerHTML = '<div class="dti-dsr-row"><div class="col-name">등록된 금융기관이 없습니다.</div></div>';
    return;
  }
  const rows = [];
  rows.push(
    '<div class="dti-dsr-row header">' +
      '<div class="col-name">금융기관</div>' +
      '<div class="col-dti">DSR (%)</div>' +
      '<div></div>' +
    '</div>'
  );
  list.forEach((bank) => {
    const code = bank.code;
    const name = bank.name || code;
    const value = typeof dsrByBank[code] === 'number' ? Math.round(dsrByBank[code] * 100) : '';
    rows.push(
      '<div class="dti-dsr-row" data-bank-code="' + code + '">' +
        '<div class="col-name">' + name + '</div>' +
        '<div>' +
          '<select data-field="dsr">' +
            '<option value="">-</option>' +
            [30, 40, 50, 60, 70].map((v) => '<option value="' + v + '"' + (value === v ? ' selected' : '') + '>' + v + '</option>').join('') +
          '</select>' +
        '</div>' +
        '<div></div>' +
      '</div>'
    );
  });
  container.innerHTML = rows.join('');
}

function renderRegionDtiLtvTable() {
  const container = document.getElementById('regionDtiLtvTable');
  if (!container) return;
  const regionsRoot = dtiRegionsData && dtiRegionsData.regions ? dtiRegionsData.regions : {};
  const regionalRules = dtiLtvRegionalRules || {};
  const regionEntries = Object.entries(regionsRoot);
  if (!regionEntries.length) {
    container.innerHTML = '<div class="dti-dsr-row"><div class="col-name">등록된 지역이 없습니다.</div></div>';
    return;
  }
  const rows = [];
  rows.push(
    '<div class="dti-dsr-row header">' +
      '<div class="col-name">지역</div>' +
      '<div class="col-dti">DTI (%)</div>' +
      '<div class="col-ltv">LTV (%)</div>' +
    '</div>'
  );

  const buildSelect = (current) => {
    const v = typeof current === 'number' ? Math.round(current * 100) : '';
    return (
      '<select data-field="value">' +
        '<option value="">-</option>' +
        [30, 40, 50, 60, 70].map((n) => '<option value="' + n + '"' + (v === n ? ' selected' : '') + '>' + n + '</option>').join('') +
      '</select>'
    );
  };

  regionEntries.forEach(([regionCode, region]) => {
    const regionRule = regionalRules[regionCode] || {};
    const regionDti = regionRule.dti;
    const regionLtv = regionRule.ltv;
    const regionDtiAll = !!regionRule._dtiAll;
    const regionLtvAll = !!regionRule._ltvAll;
    rows.push(
      '<div class="dti-dsr-row region-level" data-level="region" data-region="' + regionCode + '">' +
        '<div class="col-name region-click" data-region="' + regionCode + '">' + (region.name || regionCode) + '</div>' +
        '<div>' +
          buildSelect(regionDti).replace('data-field="value"', 'data-field="dti"') +
          '<label class="apply-all"><input type="checkbox" data-apply="dti-all"' + (regionDtiAll ? ' checked' : '') + '> 전체</label>' +
        '</div>' +
        '<div>' +
          buildSelect(regionLtv).replace('data-field="value"', 'data-field="ltv"') +
          '<label class="apply-all"><input type="checkbox" data-apply="ltv-all"' + (regionLtvAll ? ' checked' : '') + '> 전체</label>' +
        '</div>' +
      '</div>'
    );
  });

  container.innerHTML = rows.join('');

  // 지역명 클릭 시 상세 구/동 설정 모달 열기
  container.querySelectorAll('.region-click').forEach((el) => {
    el.style.cursor = 'pointer';
    el.addEventListener('click', () => {
      const regionCode = el.dataset.region;
      openRegionDtiLtvModal(regionCode);
    });
  });

  // 지역 레벨 DTI/LTV 변경 시 상태 업데이트
  container.querySelectorAll('.dti-dsr-row.region-level select[data-field="dti"]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const row = sel.closest('.dti-dsr-row');
      if (!row) return;
      const regionCode = row.dataset.region;
      if (!regionCode) return;
      if (!dtiLtvRegionalRules[regionCode]) dtiLtvRegionalRules[regionCode] = {};
      const v = sel.value ? Number(sel.value) / 100 : null;
      if (v !== null && Number.isFinite(v)) dtiLtvRegionalRules[regionCode].dti = v;
      else delete dtiLtvRegionalRules[regionCode].dti;
    });
  });

  container.querySelectorAll('.dti-dsr-row.region-level select[data-field="ltv"]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const row = sel.closest('.dti-dsr-row');
      if (!row) return;
      const regionCode = row.dataset.region;
      if (!regionCode) return;
      if (!dtiLtvRegionalRules[regionCode]) dtiLtvRegionalRules[regionCode] = {};
      const v = sel.value ? Number(sel.value) / 100 : null;
      if (v !== null && Number.isFinite(v)) dtiLtvRegionalRules[regionCode].ltv = v;
      else delete dtiLtvRegionalRules[regionCode].ltv;
    });
  });

  // 전체 적용 (시 단위로 하위 구/동에 일괄 적용)
  container.querySelectorAll('.dti-dsr-row.region-level input[data-apply="dti-all"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (!cb.checked) return;
      const row = cb.closest('.dti-dsr-row');
      if (!row) return;
      const regionCode = row.dataset.region;
      const select = row.querySelector('select[data-field="dti"]');
      if (!regionCode || !select || !select.value) {
        return;
      }
      applyRegionAllDti(regionCode, Number(select.value));
    });
  });

  container.querySelectorAll('.dti-dsr-row.region-level input[data-apply="ltv-all"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (!cb.checked) return;
      const row = cb.closest('.dti-dsr-row');
      if (!row) return;
      const regionCode = row.dataset.region;
      const select = row.querySelector('select[data-field="ltv"]');
      if (!regionCode || !select || !select.value) {
        return;
      }
      applyRegionAllLtv(regionCode, Number(select.value));
    });
  });
}

let currentDtiLtvRegion = null;

function openRegionDtiLtvModal(regionCode) {
  if (!dtiRegionsData || !dtiRegionsData.regions || !dtiRegionsData.regions[regionCode]) return;
  currentDtiLtvRegion = regionCode;
  const region = dtiRegionsData.regions[regionCode];
  const regionNameEl = document.getElementById('regionDtiLtvRegionName');
  if (regionNameEl) regionNameEl.textContent = region.name || regionCode;
  const titleEl = document.getElementById('regionDtiLtvModalTitle');
  if (titleEl) titleEl.textContent = (region.name || regionCode) + ' DTI/LTV 설정';

  const container = document.getElementById('regionDtiLtvModalList');
  if (!container) return;

  const regionalRules = dtiLtvRegionalRules || {};
  const regionRule = regionalRules[regionCode] || {};

  const rows = [];
  rows.push(
    '<div class="dti-dsr-row header">' +
      '<div class="col-name">구/동</div>' +
      '<div class="col-dti">DTI (%)</div>' +
      '<div class="col-ltv">LTV (%)</div>' +
    '</div>'
  );

  const buildSelect = (current) => {
    const v = typeof current === 'number' ? Math.round(current * 100) : '';
    return (
      '<select data-field="value">' +
        '<option value="">-</option>' +
        [30, 40, 50, 60, 70].map((n) => '<option value="' + n + '"' + (v === n ? ' selected' : '') + '>' + n + '</option>').join('') +
      '</select>'
    );
  };

  const districts = region.districts || {};
  Object.entries(districts).forEach(([districtCode, district]) => {
    const districtRule = (regionRule.districts && regionRule.districts[districtCode]) || {};
    const districtDti = districtRule.dti;
    const districtLtv = districtRule.ltv;
    const districtDtiAll = !!districtRule._dtiAll;
    const districtLtvAll = !!districtRule._ltvAll;
    rows.push(
      '<div class="dti-dsr-row district-level" data-level="district" data-region="' + regionCode + '" data-district="' + districtCode + '">' +
        '<div class="col-name">' + (district.name || districtCode) + '</div>' +
        '<div>' +
          buildSelect(districtDti).replace('data-field="value"', 'data-field="dti"') +
          '<label class="apply-all"><input type="checkbox" data-apply="dti-all"' + (districtDtiAll ? ' checked' : '') + '> 전체</label>' +
        '</div>' +
        '<div>' +
          buildSelect(districtLtv).replace('data-field="value"', 'data-field="ltv"') +
          '<label class="apply-all"><input type="checkbox" data-apply="ltv-all"' + (districtLtvAll ? ' checked' : '') + '> 전체</label>' +
        '</div>' +
      '</div>'
    );

    const dongs = Array.isArray(district.dongs) ? district.dongs : [];
    dongs.forEach((dongName) => {
      const dongRule = (districtRule.dongs && districtRule.dongs[dongName]) || {};
      const dongDti = dongRule.dti;
      const dongLtv = dongRule.ltv;
      rows.push(
        '<div class="dti-dsr-row dong-level" data-level="dong" data-region="' + regionCode + '" data-district="' + districtCode + '" data-dong="' + dongName + '">' +
          '<div class="col-name">' + dongName + '</div>' +
          '<div>' +
            buildSelect(dongDti).replace('data-field="value"', 'data-field="dti"') +
          '</div>' +
          '<div>' +
            buildSelect(dongLtv).replace('data-field="value"', 'data-field="ltv"') +
          '</div>' +
        '</div>'
      );
    });
  });

  container.innerHTML = rows.join('');

  // 구 레벨 전체 적용 (해당 구의 동들에 일괄 적용)
  container.querySelectorAll('.dti-dsr-row.district-level input[data-apply="dti-all"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (!cb.checked) return;
      const row = cb.closest('.dti-dsr-row');
      if (!row) return;
      const districtCode = row.dataset.district;
      const select = row.querySelector('select[data-field="dti"]');
      if (!districtCode || !select || !select.value) {
        return;
      }
      const v = Number(select.value);
      const dtiVal = v / 100;
      if (!dtiLtvRegionalRules[regionCode]) dtiLtvRegionalRules[regionCode] = {};
      const regionRuleMut = dtiLtvRegionalRules[regionCode];
      if (!regionRuleMut.districts) regionRuleMut.districts = {};
      if (!regionRuleMut.districts[districtCode]) regionRuleMut.districts[districtCode] = {};
      const distRule = regionRuleMut.districts[districtCode];
      distRule.dti = dtiVal;
      distRule._dtiAll = true;
      const dongs = Array.isArray(districts[districtCode].dongs) ? districts[districtCode].dongs : [];
      if (dongs.length) {
        if (!distRule.dongs) distRule.dongs = {};
        dongs.forEach((dongName) => {
          if (!distRule.dongs[dongName]) distRule.dongs[dongName] = {};
          distRule.dongs[dongName].dti = dtiVal;
        });
      }
      // UI에도 반영
      container.querySelectorAll('.dti-dsr-row.dong-level[data-district="' + districtCode + '"] select[data-field="dti"]').forEach((s) => {
        s.value = String(v);
      });
    });
  });

  container.querySelectorAll('.dti-dsr-row.district-level input[data-apply="ltv-all"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (!cb.checked) return;
      const row = cb.closest('.dti-dsr-row');
      if (!row) return;
      const districtCode = row.dataset.district;
      const select = row.querySelector('select[data-field="ltv"]');
      if (!districtCode || !select || !select.value) {
        return;
      }
      const v = Number(select.value);
      const ltvVal = v / 100;
      if (!dtiLtvRegionalRules[regionCode]) dtiLtvRegionalRules[regionCode] = {};
      const regionRuleMut = dtiLtvRegionalRules[regionCode];
      if (!regionRuleMut.districts) regionRuleMut.districts = {};
      if (!regionRuleMut.districts[districtCode]) regionRuleMut.districts[districtCode] = {};
      const distRule = regionRuleMut.districts[districtCode];
      distRule.ltv = ltvVal;
      distRule._ltvAll = true;
      const dongs = Array.isArray(districts[districtCode].dongs) ? districts[districtCode].dongs : [];
      if (dongs.length) {
        if (!distRule.dongs) distRule.dongs = {};
        dongs.forEach((dongName) => {
          if (!distRule.dongs[dongName]) distRule.dongs[dongName] = {};
          distRule.dongs[dongName].ltv = ltvVal;
        });
      }
      container.querySelectorAll('.dti-dsr-row.dong-level[data-district="' + districtCode + '"] select[data-field="ltv"]').forEach((s) => {
        s.value = String(v);
      });
    });
  });

  const modal = document.getElementById('regionDtiLtvModal');
  if (modal) modal.classList.remove('hidden');

  // 동 레벨 값 변경 시 상위 전체 체크 해제 (DTI)
  container.querySelectorAll('.dti-dsr-row.dong-level select[data-field="dti"]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const row = sel.closest('.dti-dsr-row');
      if (!row) return;
      const districtCode = row.dataset.district;
      if (!districtCode) return;
      if (!dtiLtvRegionalRules[regionCode]) dtiLtvRegionalRules[regionCode] = {};
      const regionRuleMut = dtiLtvRegionalRules[regionCode];
      if (!regionRuleMut.districts) regionRuleMut.districts = {};
      if (!regionRuleMut.districts[districtCode]) regionRuleMut.districts[districtCode] = {};
      const distRule = regionRuleMut.districts[districtCode];
      distRule._dtiAll = false;
      regionRuleMut._dtiAll = false;
      const distCb = container.querySelector('.dti-dsr-row.district-level[data-district="' + districtCode + '"] input[data-apply="dti-all"]');
      if (distCb) distCb.checked = false;
      const regionCb = document.querySelector('#regionDtiLtvTable .dti-dsr-row.region-level[data-region="' + regionCode + '"] input[data-apply="dti-all"]');
      if (regionCb) regionCb.checked = false;
    });
  });

  // 동 레벨 값 변경 시 상위 전체 체크 해제 (LTV)
  container.querySelectorAll('.dti-dsr-row.dong-level select[data-field="ltv"]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const row = sel.closest('.dti-dsr-row');
      if (!row) return;
      const districtCode = row.dataset.district;
      if (!districtCode) return;
      if (!dtiLtvRegionalRules[regionCode]) dtiLtvRegionalRules[regionCode] = {};
      const regionRuleMut = dtiLtvRegionalRules[regionCode];
      if (!regionRuleMut.districts) regionRuleMut.districts = {};
      if (!regionRuleMut.districts[districtCode]) regionRuleMut.districts[districtCode] = {};
      const distRule = regionRuleMut.districts[districtCode];
      distRule._ltvAll = false;
      regionRuleMut._ltvAll = false;
      const distCb = container.querySelector('.dti-dsr-row.district-level[data-district="' + districtCode + '"] input[data-apply="ltv-all"]');
      if (distCb) distCb.checked = false;
      const regionCb = document.querySelector('#regionDtiLtvTable .dti-dsr-row.region-level[data-region="' + regionCode + '"] input[data-apply="ltv-all"]');
      if (regionCb) regionCb.checked = false;
    });
  });
}

function closeRegionDtiLtvModal() {
  const modal = document.getElementById('regionDtiLtvModal');
  if (modal) modal.classList.add('hidden');
  currentDtiLtvRegion = null;
}

function saveRegionDtiLtv() {
  const regionCode = currentDtiLtvRegion;
  if (!regionCode) {
    closeRegionDtiLtvModal();
    return;
  }
  const container = document.getElementById('regionDtiLtvModalList');
  if (!container) {
    closeRegionDtiLtvModal();
    return;
  }
  const rows = container.querySelectorAll('.dti-dsr-row[data-level]');
  const nextRule = dtiLtvRegionalRules[regionCode] ? { ...dtiLtvRegionalRules[regionCode] } : {};
  nextRule.districts = nextRule.districts || {};

  rows.forEach((row) => {
    const level = row.dataset.level;
    const districtCode = row.dataset.district;
    const dongName = row.dataset.dong;
    const dtiSel = row.querySelector('select[data-field="dti"]');
    const ltvSel = row.querySelector('select[data-field="ltv"]');
    const dtiVal = dtiSel && dtiSel.value ? Number(dtiSel.value) : null;
    const ltvVal = ltvSel && ltvSel.value ? Number(ltvSel.value) : null;

    if (level === 'district') {
      if (!districtCode) return;
      if (!nextRule.districts[districtCode]) nextRule.districts[districtCode] = {};
      const dist = nextRule.districts[districtCode];
      if (Number.isFinite(dtiVal)) dist.dti = dtiVal / 100;
      else delete dist.dti;
      if (Number.isFinite(ltvVal)) dist.ltv = ltvVal / 100;
      else delete dist.ltv;
    } else if (level === 'dong') {
      if (!districtCode || !dongName) return;
      if (!nextRule.districts[districtCode]) nextRule.districts[districtCode] = {};
      const dist = nextRule.districts[districtCode];
      if (!dist.dongs) dist.dongs = {};
      if (!dist.dongs[dongName]) dist.dongs[dongName] = {};
      const dong = dist.dongs[dongName];
      if (Number.isFinite(dtiVal)) dong.dti = dtiVal / 100;
      else delete dong.dti;
      if (Number.isFinite(ltvVal)) dong.ltv = ltvVal / 100;
      else delete dong.ltv;
    }
  });

  dtiLtvRegionalRules[regionCode] = nextRule;
  closeRegionDtiLtvModal();
  renderRegionDtiLtvTable();
}
async function saveJeonseLimitSettings() {
  try {
    const hfDebtRate = parseFloat($('#hfDebtRate').value);
    const hugDebtRate = parseFloat($('#hugDebtRate').value);
    const sgiDebtRate = parseFloat($('#sgiDebtRate').value);
    const hfJeonseRatioInput = $('#hfJeonseRatio').value;
    const hugJeonseRatioInput = $('#hugJeonseRatio').value;
    const hfJeonseRatioParsed = parseFloat(hfJeonseRatioInput);
    const hugJeonseRatioParsed = parseFloat(hugJeonseRatioInput);
    // 전월세 환산율도 부채추정률과 동일하게 “값이 없으면 0”으로 저장해 필드가 항상 남도록 처리
    const hfJeonseRatio = isNaN(hfJeonseRatioParsed) ? 0 : hfJeonseRatioParsed;
    const hugJeonseRatio = isNaN(hugJeonseRatioParsed) ? 0 : hugJeonseRatioParsed;
    
    if (isNaN(hfDebtRate) || isNaN(hugDebtRate) || isNaN(sgiDebtRate)) {
      alert('모든 값을 올바르게 입력해주세요.');
      return;
    }
    
    if (hfDebtRate < 0 || hfDebtRate > 100 || hugDebtRate < 0 || hugDebtRate > 100 || sgiDebtRate < 0 || sgiDebtRate > 100) {
      alert('비율은 0~100 사이의 값이어야 합니다.');
      return;
    }
    
    if ((hfJeonseRatio < 0 || hfJeonseRatio > 100) ||
        (hugJeonseRatio < 0 || hugJeonseRatio > 100)) {
      alert('전월세 환산율은 0~100 사이의 값이어야 합니다.');
      return;
    }
    
    const payload = { hfDebtRate, hugDebtRate, sgiDebtRate, hfJeonseRatio, hugJeonseRatio };
    
    const response = await apiCall('/api/admin/jeonse-limit', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    
    if (response.success) {
      const statusDiv = $('#jeonseLimitStatus');
      statusDiv.textContent = '설정이 저장되었습니다.';
      statusDiv.className = 'status-message success';
      setTimeout(() => {
        statusDiv.textContent = '';
        statusDiv.className = 'status-message';
      }, 3000);
    }
  } catch (error) {
    console.error('전세대출 한도 설정 저장 실패:', error);
    const statusDiv = $('#jeonseLimitStatus');
    statusDiv.textContent = '설정 저장에 실패했습니다.';
    statusDiv.className = 'status-message error';
  }
}

function resetJeonseLimitSettings() {
  if (confirm('기본값으로 복원하시겠습니까?')) {
    $('#hfDebtRate').value = 27;
    $('#hugDebtRate').value = 5.5;
    $('#sgiDebtRate').value = 5.5;
    $('#hfJeonseRatio').value = 0;
    $('#hugJeonseRatio').value = 0;
    updateJeonsePreview();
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
    regionsData = data || {};
    renderRegions();
    loadRegionSettings();
    bindEditButtons();
  } catch (error) {
    console.error('지역 데이터 로드 실패:', error);
  }
}

function renderRegions() {
  const container = $('#regionsList');
  if (!container) return;

  const regions = Object.entries(regionsData?.regions || {});
  if (regions.length === 0) {
    container.innerHTML = '<p>등록된 지역이 없습니다.</p>';
    return;
  }

  container.innerHTML = regions.map(([key, region]) => {
    const template = regionsData?.templates?.[region.template] || {};
    const regulated = region.regulated ?? template.regulated ?? false;
    const landPermit = region.land_permit ?? template.land_permit ?? false;
    return `
      <div class="region-card">
        <h3>${region.name || template.name || key}</h3>
        <div class="region-meta">
          <button class="secondary edit-districts-btn" data-region="${key}">구/동 편집</button>
          <label class="region-flag">
            <input type="checkbox" data-region="${key}" data-type="regulated" ${regulated ? 'checked' : ''}>
            규제지역
          </label>
          <label class="region-flag">
            <input type="checkbox" data-region="${key}" data-type="land_permit" ${landPermit ? 'checked' : ''}>
            토지거래허가구역
          </label>
        </div>
      </div>
    `;
  }).join('');
}

function loadRegionSettings() {
  const regions = regionsData.regions || {};
  const templates = regionsData.templates || {};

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
  document.querySelectorAll('input[data-region][data-type]').forEach(input => {
    const clone = input.cloneNode(true);
    input.parentNode.replaceChild(clone, input);
  });

  document.querySelectorAll('input[data-region][data-type]').forEach(input => {
    input.addEventListener('change', function() {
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

  const regionNameEl = $('#districtRegionName');
  if (regionNameEl) regionNameEl.textContent = region.name;

  let modalTitleSuffix = '구/군/동 설정';
  if (regionCode === 'gyeonggi') {
    modalTitleSuffix = '시/군/구/동 설정';
  } else if (regionCode === 'sejong') {
    modalTitleSuffix = '시/군/동 설정';
  }
  const modalTitleEl = $('#districtModalTitle');
  if (modalTitleEl) modalTitleEl.textContent = `${region.name} ${modalTitleSuffix}`;

  const templateRegulatedEl = $('#districtTemplateRegulated');
  const templateLandPermitEl = $('#districtTemplateLandPermit');
  if (templateRegulatedEl) templateRegulatedEl.checked = region.regulated || false;
  if (templateLandPermitEl) templateLandPermitEl.checked = region.land_permit || false;

  loadDistrictList(regionCode);
  const districtModalEl = $('#districtModal');
  if (districtModalEl) districtModalEl.classList.remove('hidden');
  bindRegionHeaderCheckboxes(regionCode);
}

function loadDistrictList(regionCode) {
  const region = regionsData.regions[regionCode];
  const container = $('#districtList');
  if (!container) return;
  container.innerHTML = '';
  if (!region.districts) {
    container.innerHTML = '<p class="muted">구/군 정보가 없습니다.</p>';
    return;
  }

  const templates = regionsData.templates || {};
  const template = templates[region.template];
  const regionRegulated = region.regulated !== undefined ? region.regulated : (template?.regulated || false);
  const regionLandPermit = region.land_permit !== undefined ? region.land_permit : (template?.land_permit || false);

  Object.entries(region.districts).forEach(([districtCode, districtData]) => {
    const item = document.createElement('div');
    item.className = 'district-item';

    const districtRegulated = districtData.regulated !== undefined ? districtData.regulated : regionRegulated;
    const districtLandPermit = districtData.land_permit !== undefined ? districtData.land_permit : regionLandPermit;

    const hasDongs = districtData.dongs && Array.isArray(districtData.dongs) && districtData.dongs.length > 0;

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
        district.dongs.forEach((_, index) => {
          const dongCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-dong="${index}"][data-type="${field}"]`);
          if (dongCheckbox) dongCheckbox.checked = isChecked;
        });
      }

      syncRegionCheckbox(regionCode, field);
    });
  });

  document.querySelectorAll(`input[data-district][data-dong][data-type]`).forEach(checkbox => {
    checkbox.addEventListener('change', function() {
      const districtCode = this.dataset.district;
      const field = this.dataset.type;
      const isChecked = this.checked;

      const district = region.districts[districtCode];
      if (district && district.dongs) {
        if (isChecked) {
          const allChecked = district.dongs.every((_, idx) => {
            const cb = document.querySelector(`input[data-district="${districtCode}"][data-dong="${idx}"][data-type="${field}"]`);
            return cb ? cb.checked : false;
          });
          if (allChecked) {
            const districtCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-type="${field}"]:not([data-dong])`);
            if (districtCheckbox) districtCheckbox.checked = true;
            region.districts[districtCode][field] = true;
          }
        } else {
          const districtCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-type="${field}"]:not([data-dong])`);
          if (districtCheckbox) districtCheckbox.checked = false;
          region.districts[districtCode][field] = false;
        }
      }
      syncRegionCheckbox(regionCode, field);
    });
  });
}

function bindRegionHeaderCheckboxes(regionCode) {
  const region = regionsData.regions[regionCode];
  const headerRegulated = $('#districtTemplateRegulated');
  const headerLandPermit = $('#districtTemplateLandPermit');

  if (headerRegulated) headerRegulated.replaceWith(headerRegulated.cloneNode(true));
  if (headerLandPermit) headerLandPermit.replaceWith(headerLandPermit.cloneNode(true));

  const regEl = $('#districtTemplateRegulated');
  const landEl = $('#districtTemplateLandPermit');

  if (regEl) {
    regEl.addEventListener('change', () => {
      const isChecked = regEl.checked;
      region.regulated = isChecked;
      applyRegionCheckboxToAll(regionCode, 'regulated', isChecked);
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
    region.districts[districtCode][field] = isChecked;

    const districtCb = document.querySelector(`input[data-district="${districtCode}"][data-type="${field}"]:not([data-dong])`);
    if (districtCb) districtCb.checked = isChecked;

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
    const qDate = $('#rate-date')?.value || '';
    const endpoint = qDate ? `/api/admin/rates?date=${encodeURIComponent(qDate)}` : '/api/admin/rates';
    const data = await apiCall(endpoint);
    
    // 금융채 금리 설정
    const bonds = data.today?.bonds || {};
    $('#bond-nice-5y').value = bonds.nice?.y5 || '';
    $('#bond-korea-5y').value = bonds.korea?.y5 || '';
    $('#bond-kis-5y').value = bonds.kis?.y5 || '';
    $('#bond-fnp-5y').value = bonds.fnp?.y5 || '';
    
    // 코픽스 설정
    const cofix = data.today?.cofix || {};
    $('#rate-cofix-new-balance').value = cofix.new_balance || '';
    $('#rate-cofix-new').value = cofix.new || '';
    $('#rate-cofix-balance').value = cofix.balance || '';
    
    showSuccess('금리 규칙이 로드되었습니다.');
  } catch (error) {
    console.error('금리 규칙 로드 실패:', error);
    showError('금리 규칙 로드에 실패했습니다.');
  }
}

// 금리 규칙 저장
async function saveRates() {
  try {
    const rateData = {
      date: $('#rate-date').value || new Date().toISOString().slice(0, 10),
      bonds: {
        nice: {
          y5: $('#bond-nice-5y').value,
          y2: $('#bond-nice-2y').value,
          y1: $('#bond-nice-1y').value,
          m6: $('#bond-nice-6m').value
        },
        korea: {
          y5: $('#bond-korea-5y').value,
          y2: $('#bond-korea-2y').value,
          y1: $('#bond-korea-1y').value,
          m6: $('#bond-korea-6m').value
        },
        kis: {
          y5: $('#bond-kis-5y').value,
          y2: $('#bond-kis-2y').value,
          y1: $('#bond-kis-1y').value,
          m6: $('#bond-kis-6m').value
        },
        fnp: {
          y5: $('#bond-fnp-5y').value,
          y2: $('#bond-fnp-2y').value,
          y1: $('#bond-fnp-1y').value,
          m6: $('#bond-fnp-6m').value
        }
      },
      cofix: {
        date: $('#cofix-date').value,
        new_balance: $('#rate-cofix-new-balance').value,
        new: $('#rate-cofix-new').value,
        balance: $('#rate-cofix-balance').value
      }
    };

    await apiCall('/api/admin/rates', {
      method: 'POST',
      body: JSON.stringify(rateData)
    });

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

async function saveDtiDsrSettings() {
  try {
    const rulesPayload = {};

    // 금융사별 DSR
    const bankRows = document.querySelectorAll('#bankDsrTable .dti-dsr-row[data-bank-code]');
    const dsrByBank = {};
    bankRows.forEach((row) => {
      const code = row.dataset.bankCode;
      const select = row.querySelector('select[data-field="dsr"]');
      if (!code || !select || !select.value) return;
      const v = Number(select.value);
      if (!Number.isFinite(v) || v <= 0 || v > 100) return;
      dsrByBank[code] = v / 100;
    });
    rulesPayload.dsr_by_bank = dsrByBank;

    // 지역별 DTI/LTV
    const regionRows = document.querySelectorAll('#regionDtiLtvTable .dti-dsr-row[data-level]');
    const regional = {};
    regionRows.forEach((row) => {
      const level = row.dataset.level;
      const regionCode = row.dataset.region;
      const districtCode = row.dataset.district;
      const dongName = row.dataset.dong;
      if (!regionCode) return;
      const dtiSel = row.querySelector('select[data-field="dti"]');
      const ltvSel = row.querySelector('select[data-field="ltv"]');
      const dtiVal = dtiSel && dtiSel.value ? Number(dtiSel.value) : null;
      const ltvVal = ltvSel && ltvSel.value ? Number(ltvSel.value) : null;
      if (!regional[regionCode]) regional[regionCode] = {};
      const regionObj = regional[regionCode];

      if (level === 'region') {
        if (Number.isFinite(dtiVal)) regionObj.dti = dtiVal / 100;
        if (Number.isFinite(ltvVal)) regionObj.ltv = ltvVal / 100;
      } else if (level === 'district') {
        if (!regionObj.districts) regionObj.districts = {};
        if (!regionObj.districts[districtCode]) regionObj.districts[districtCode] = {};
        const districtObj = regionObj.districts[districtCode];
        if (Number.isFinite(dtiVal)) districtObj.dti = dtiVal / 100;
        if (Number.isFinite(ltvVal)) districtObj.ltv = ltvVal / 100;
      } else if (level === 'dong') {
        if (!districtCode || !dongName) return;
        if (!regionObj.districts) regionObj.districts = {};
        if (!regionObj.districts[districtCode]) regionObj.districts[districtCode] = {};
        const districtObj = regionObj.districts[districtCode];
        if (!districtObj.dongs) districtObj.dongs = {};
        if (!districtObj.dongs[dongName]) districtObj.dongs[dongName] = {};
        const dongObj = districtObj.dongs[dongName];
        if (Number.isFinite(dtiVal)) dongObj.dti = dtiVal / 100;
        if (Number.isFinite(ltvVal)) dongObj.ltv = ltvVal / 100;
      }
    });
    rulesPayload.regional_dti_ltv = regional;

    const response = await apiCall('/api/admin/rules', {
      method: 'POST',
      body: JSON.stringify(rulesPayload)
    });
    const status = document.getElementById('dtiDsrStatus');
    if (response && response.success) {
      if (status) {
        status.textContent = 'DTI/DSR/LTV 설정이 저장되었습니다.';
        status.className = 'status-message success';
        setTimeout(() => {
          status.textContent = '';
          status.className = 'status-message';
        }, 3000);
      }
    } else if (status) {
      status.textContent = (response && response.error) || 'DTI/DSR/LTV 설정 저장에 실패했습니다.';
      status.className = 'status-message error';
    }
  } catch (error) {
    console.error('DTI/DSR/LTV 설정 저장 실패:', error);
    const status = document.getElementById('dtiDsrStatus');
    if (status) {
      status.textContent = 'DTI/DSR/LTV 설정 저장에 실패했습니다.';
      status.className = 'status-message error';
    }
  }
}

function resetDtiDsrSettings() {
  if (!confirm('DTI/DSR/LTV 설정을 기본값(미설정)으로 초기화하시겠습니까?')) return;
  const bankRows = document.querySelectorAll('#bankDsrTable select[data-field="dsr"]');
  bankRows.forEach((sel) => { sel.value = ''; });
  const regionSelects = document.querySelectorAll('#regionDtiLtvTable select[data-field="dti"], #regionDtiLtvTable select[data-field="ltv"]');
  regionSelects.forEach((sel) => { sel.value = ''; });
  // 서버에도 초기화 반영
  saveDtiDsrSettings();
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