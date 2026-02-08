// 관리자 페이지 JavaScript
console.log('Admin.js loaded successfully');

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
  bindClick('#goDtiDsr', () => showPage('dti-dsr'));
  bindClick('#goRegions', () => showPage('regions'));
  bindClick('#goToCustomerPortal', () => {
    window.open('/customer-portal/', '_blank');
  });
  
  bindClick('#goBackToDashboard', () => {
    showPage('dashboard');
  });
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
  bindClick('#addNewBank', () => showPage('banks'));
  bindClick('#updateRules', () => showPage('rules'));
  bindClick('#exportSettings', exportSettings);
  bindClick('#importSettings', importSettings);

  // 금융기관 관리
  bindClick('#addBank', openBankModal);
  bindClick('#refreshBanks', loadBanks);
  bindClick('#exportBanks', exportBanksData);
  bindClick('#bankCategoryFilter', filterBanks);
  bindClick('#areaRegulationFilter', filterBanks);
  bindClick('#bankSearch', filterBanks);
  
  // 금융기관 수정 페이지 이벤트
  bindClick('#backToBanks', () => showPage('banks'));
  bindClick('#saveBankSettings', saveBankSettings);
  bindClick('#resetBankSettings', resetBankSettings);
  bindClick('#bankSearch', filterBanks);

  // 대출규칙 관리
  bindClick('#saveRules', saveRules);
  bindClick('#resetRules', resetRules);
  bindClick('#previewRules', previewRules);

  // 금리 규칙
  bindClick('#saveRates', saveRates);
  bindClick('#reloadRates', loadRates);
  bindClick('#addBankRateRule', addBankRateRule);
  bindClick('#recordExecution', recordExecutionRate);

  // 탭 전환
  $$('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      console.log('Tab clicked:', e.target.dataset.tab);
      const tab = e.target.dataset.tab;
      switchTab(tab);
    });
  });

  // 구/군 설정 버튼 이벤트 바인딩
  $$('.edit-districts-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const regionCode = e.target.dataset.region;
      const region = regionsData.regions[regionCode];
      
      // 서울, 경기, 인천은 구/군 설정, 나머지는 시/군 설정
      if (['seoul', 'gyeonggi', 'incheon'].includes(regionCode)) {
        openDistrictModal(regionCode);
      } else {
        openCityModal(regionCode);
      }
    });
  });

  // 구/군 설정 모달 내 이벤트 바인딩 (이벤트 위임 사용)
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-district][data-type="regulated"]:not([data-dong])')) {
      handleDistrictRegulatedChange(e.target);
    } else if (e.target.matches('[data-district][data-dong][data-type="regulated"]')) {
      handleDongRegulatedChange(e.target);
    } else if (e.target.matches('[data-district][data-type="land_permit"]:not([data-dong])')) {
      handleDistrictLandPermitChange(e.target);
    } else if (e.target.matches('[data-district][data-dong][data-type="land_permit"]')) {
      handleDongLandPermitChange(e.target);
    }
  });

  // 데이터 관리
  bindClick('#uploadKbCsv', uploadKbCsv);
  bindClick('#uploadUnitCsv', uploadUnitCsv);

  // 지역 관리
  bindClick('#saveRegions', saveRegions);
  bindClick('#resetRegions', resetRegions);
  bindClick('#importRegions', importRegions);
  bindClick('#previewRegions', previewRegions);
  bindClick('#addException', addException);

  // 구/군 설정 모달
  bindClick('#closeDistrictModal', closeDistrictModal);
  bindClick('#saveDistricts', saveDistricts);
  bindClick('#cancelDistricts', closeDistrictModal);
  bindClick('#closeCityModal', closeCityModal);
  bindClick('#saveCities', saveCities);
  bindClick('#cancelCities', closeCityModal);

  // 모달
  bindClick('#closeModal', closeModal);
  bindClick('#saveBank', saveBank);
  bindClick('#cancelBank', closeModal);
  bindClick('#bankModal', (e) => {
    if (e.target.id === 'bankModal') closeModal();
  });

  // 금융기관 세부 정보 모달
  bindClick('#closeBankDetailModal', closeBankDetailModal);
  bindClick('#closeBankDetail', closeBankDetailModal);
  bindClick('#editBankFromDetail', editBankFromDetail);
  bindClick('#bankDetailModal', (e) => {
    if (e.target.id === 'bankDetailModal') closeBankDetailModal();
  });

  // 고객 관리 이벤트
  bindClick('#addCustomer', () => showCustomerModal());
  
  // 사용자 현황 이벤트
  bindClick('#refreshUsers', loadUsersData);
  bindClick('#exportUsers', exportUsersData);
  
  // DTI/DSR 설정 이벤트
  bindClick('#saveDtiDsr', saveDtiDsrSettings);
  bindClick('#resetDtiDsr', resetDtiDsrSettings);
  bindClick('#previewDtiDsr', previewDtiDsrSettings);
  bindClick('#addCustomBank', showAddBankModal);
  bindClick('#refreshBankList', refreshCustomBanksList);
  
  // 금융기관 추가 모달 이벤트
  bindClick('#closeAddBankModal', hideAddBankModal);
  bindClick('#cancelAddBank', hideAddBankModal);
  bindClick('#confirmAddBank', confirmAddBank);
  bindClick('#newBankCategory', updateBankCategorySettings);
  bindClick('#customerSearch', searchCustomers);
  bindClick('#customerFilter', searchCustomers);
  
  // 고객 모달 이벤트
  bindClick('#closeCustomerModal', () => $('#customerModal').classList.add('hidden'));
  bindClick('#saveCustomer', saveCustomer);
  bindClick('#cancelCustomer', () => $('#customerModal').classList.add('hidden'));
  bindClick('#customerModal', (e) => {
    if (e.target.id === 'customerModal') $('#customerModal').classList.add('hidden');
  });

  // 고객 상세 모달 이벤트
  bindClick('#closeCustomerDetailModal', () => $('#customerDetailModal').classList.add('hidden'));
  bindClick('#editCustomerFromDetail', editCustomerFromDetail);
  bindClick('#printCustomerInfo', printCustomerInfo);
  bindClick('#closeCustomerDetail', () => $('#customerDetailModal').classList.add('hidden'));
  bindClick('#customerDetailModal', (e) => {
    if (e.target.id === 'customerDetailModal') $('#customerDetailModal').classList.add('hidden');
  });

         // 고객 카드 클릭 이벤트 (이벤트 위임) - 중복 방지
         if (!window.customerEventBound) {
           document.addEventListener('click', (e) => {
             if (e.target.matches('.customer-name-link')) {
               e.preventDefault();
               const customerId = e.target.dataset.customerId;
               loadCustomerDetail(customerId);
             } else if (e.target.matches('.edit-customer-btn')) {
               const customerId = e.target.dataset.customerId;
               const customer = customersData.find(c => c.id === customerId);
               if (customer) {
                 showCustomerModal(customer);
               }
             }
           });
           window.customerEventBound = true;
         }
}

function bindClick(selector, handler) {
  const el = document.querySelector(selector);
  if (el) el.onclick = handler;
}

function bindKeyPress(selector, handler) {
  const el = document.querySelector(selector);
  if (el) el.addEventListener('keypress', handler);
}

function showLoginForm() {
  $('#admin-login').classList.remove('hidden');
  $('#admin-dashboard').classList.add('hidden');
  $('#admin-banks').classList.add('hidden');
  $('#admin-rules').classList.add('hidden');
  $('#admin-data').classList.add('hidden');
}

function showAdminInterface() {
  $('#admin-login').classList.add('hidden');
  showPage('dashboard');
}

function showPage(page) {
  // 모든 페이지 숨기기
  $$('.card').forEach(card => {
    if (card.id.startsWith('admin-')) {
      card.classList.add('hidden');
    }
  });

  // 네비게이션 버튼 상태 업데이트
  $$('.nav-btn').forEach(btn => btn.classList.remove('active'));
  
  // 페이지 이름 변환 로직
  let pageId = page;
  if (page === 'dti-dsr') {
    pageId = 'DtiDsr';
  } else if (page === 'bank-edit') {
    pageId = 'BankEdit';
  } else {
    pageId = page.charAt(0).toUpperCase() + page.slice(1);
  }
  
  const navButton = $(`#go${pageId}`);
  console.log(`네비게이션 버튼 찾기: #go${pageId}, 존재:`, !!navButton);
  if (navButton) {
    navButton.classList.add('active');
  }

  // 해당 페이지 보이기
  const targetElement = $(`#admin-${page}`);
  console.log(`페이지 전환: ${page}, 요소 존재:`, !!targetElement);
  if (targetElement) {
    targetElement.classList.remove('hidden');
    console.log(`페이지 ${page} 표시됨`);
  } else {
    console.error(`페이지 요소 #admin-${page}를 찾을 수 없습니다.`);
  }
  
  // 페이지별 초기화 작업
  if (page === 'customers') {
    loadCustomers();
  }
  currentPage = page;

  // 페이지별 초기화
  switch(page) {
    case 'dashboard':
      updateDashboard();
      break;
    case 'users':
      loadUsersData();
      break;
    case 'banks':
      loadBanks();
      break;
    case 'dti-dsr':
      console.log('DTI/DSR 페이지 로드 시작');
      loadDtiDsrSettings();
      break;
    case 'rules':
      loadRules();
      break;
    case 'regions':
      loadRegions();
      break;
    case 'data':
      updateDataStatus();
      break;
    case 'rates':
      loadRates();
      break;
  }
}

async function handleLogin() {
  console.log('Login attempt started');
  const code = $('#adminCode').value.trim();
  console.log('Code entered:', code);
  
  if (!code) {
    showError('관리자 코드를 입력해주세요.');
    return;
  }

  // 로딩 상태 표시
  const loginBtn = $('#adminLogin');
  const originalText = loginBtn.textContent;
  loginBtn.textContent = '로그인 중...';
  loginBtn.disabled = true;
  
  // 에러 메시지 숨기기
  hideError();

  try {
    console.log('Sending login request...');
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ code })
    });

    console.log('Response status:', response.status);
    const data = await response.json();
    console.log('Response data:', data);
    
    if (data.success) {
      console.log('Login successful');
      currentAdmin = {
        isAdmin: true,
        loginTime: Date.now(),
        code: code,
        token: data.token
      };

      adminSession.set(currentAdmin);
      showAdminInterface();
      $('#adminCode').value = '';
      showSuccess('로그인에 성공했습니다!');
    } else {
      console.log('Login failed:', data.error);
      showError(data.error || '로그인에 실패했습니다.');
    }
  } catch (error) {
    console.error('Login error:', error);
    showError('서버 연결에 실패했습니다: ' + error.message);
  } finally {
    // 로딩 상태 해제
    loginBtn.textContent = originalText;
    loginBtn.disabled = false;
  }
}

function logout() {
  adminSession.clear();
  currentAdmin = null;
  showLoginForm();
}

function hideError() {
  const errorEl = $('#loginError');
  if (errorEl) {
    errorEl.classList.add('hidden');
    errorEl.textContent = '';
  }
}

function showSuccess(message) {
  const errorEl = $('#loginError');
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.classList.remove('hidden');
    errorEl.style.color = '#28a745';
    setTimeout(() => {
      errorEl.classList.add('hidden');
      errorEl.style.color = '';
    }, 3000);
  }
}

// 대시보드 업데이트
function updateDashboard() {
  $('#bankCount').textContent = banksData.length;
  $('#productCount').textContent = banksData.reduce((count, bank) => {
    return count + Object.keys(bank.product_rules || {}).length;
  }, 0);
  $('#lastUpdate').textContent = new Date().toLocaleString('ko-KR');
  // 사용자 입력 로드
  loadUserSubmissions();
  // 사용자 수 로드
  loadUsersCount();
}

// 금융기관 관리
async function loadBanks() {
  try {
    const response = await apiCall('/api/admin/banks');
    const data = await response.json();
    banksData = data.banks || [];
    
    renderBanksList();
  } catch (error) {
    console.error('금융기관 로드 실패:', error);
    showError('금융기관 데이터를 불러오는데 실패했습니다.');
  }
}

// 금융기관 목록 렌더링
function renderBanksList() {
  const container = $('#banksList');
  container.innerHTML = '';
  
  if (banksData.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="icon">🏦</div>
        <p>등록된 금융기관이 없습니다.</p>
        <p>'+ 새 금융기관 추가' 버튼을 클릭하여 금융기관을 추가하세요.</p>
      </div>
    `;
    return;
  }
  
  // 금융기관을 카테고리별로 그룹화
  const groupedBanks = groupBanksByCategory(banksData);
  
  Object.entries(groupedBanks).forEach(([category, banks]) => {
    const categoryGroup = document.createElement('div');
    categoryGroup.className = 'bank-category-group';
    
    const categoryTitle = document.createElement('h3');
    categoryTitle.className = 'bank-category-title';
    categoryTitle.textContent = getCategoryTitle(category);
    categoryGroup.appendChild(categoryTitle);
    
    banks.forEach(bank => {
      const bankItem = document.createElement('div');
      bankItem.className = 'bank-item clickable';
      bankItem.onclick = () => editBank(bank.code);
      
      const category = getBankCategory(bank.code);
      const categoryText = getCategoryDisplayText(category);
      
      bankItem.innerHTML = `
        <div class="bank-info">
          <div class="bank-name">${bank.name}</div>
          <div class="bank-details">
            <div class="bank-detail-item">
              <span>코드:</span>
              <span>${bank.code}</span>
            </div>
            <div class="bank-detail-item">
              <span>유형:</span>
              <span>${categoryText}</span>
            </div>
            <div class="bank-detail-item">
              <span>DTI:</span>
              <span>${bank.dti_applies ? (bank.dti_cap * 100).toFixed(1) + '%' : '미적용'}</span>
            </div>
            <div class="bank-detail-item">
              <span>DSR:</span>
              <span>${(bank.dsr_cap * 100).toFixed(1)}%</span>
            </div>
            <div class="bank-detail-item">
              <span>LTV:</span>
              <span>${(bank.ltv_cap * 100).toFixed(1)}%</span>
            </div>
          </div>
        </div>
        <div class="bank-actions">
          <span class="bank-status ${bank.active !== false ? 'active' : 'inactive'}">
            ${bank.active !== false ? '활성' : '비활성'}
          </span>
        </div>
      `;
      
      categoryGroup.appendChild(bankItem);
    });
    
    container.appendChild(categoryGroup);
  });
}

// 금융기관을 카테고리별로 그룹화
function groupBanksByCategory(banks) {
  const groups = {
    bank: [],
    mutual: [],
    securities: [],
    nonBank: []
  };
  
  banks.forEach(bank => {
    const category = getBankCategory(bank.code);
    if (groups[category]) {
      groups[category].push(bank);
    } else {
      groups.nonBank.push(bank);
    }
  });
  
  return groups;
}

// 카테고리 제목 반환
function getCategoryTitle(category) {
  const titles = {
    bank: '🏦 은행권',
    mutual: '🏛️ 상호금융',
    securities: '📈 증권사',
    nonBank: '🏢 비은행권'
  };
  return titles[category] || '기타';
}

// 카테고리 표시 텍스트 반환
function getCategoryDisplayText(category) {
  const texts = {
    bank: '은행',
    mutual: '상호금융',
    securities: '증권사',
    nonBank: '비은행권'
  };
  return texts[category] || '기타';
}

// 금융기관 카테고리 판별 (개선된 버전)
function getBankCategory(code) {
  const bankCodes = ['kb', 'nh', 'sh', 'wr', 'hn', 'ct', 'sc', 'mg', 'kj', 'jb'];
  const mutualCodes = ['mg', 'sanghwal', 'credit'];
  const securitiesCodes = ['samsung', 'hanwha', 'db', 'kyobo', 'meritz'];
  
  if (bankCodes.includes(code.toLowerCase())) {
    return 'bank';
  } else if (mutualCodes.includes(code.toLowerCase())) {
    return 'mutual';
  } else if (securitiesCodes.includes(code.toLowerCase())) {
    return 'securities';
  } else {
    return 'nonBank';
  }
}

// 금융기관 필터링
function filterBanks() {
  const categoryFilter = $('#bankCategoryFilter').value;
  const areaFilter = $('#areaRegulationFilter').value;
  const searchTerm = $('#bankSearch').value.toLowerCase();
  
  const filteredBanks = banksData.filter(bank => {
    const category = getBankCategory(bank.code);
    const matchesCategory = categoryFilter === 'all' || category === categoryFilter;
    const matchesSearch = !searchTerm || 
      bank.name.toLowerCase().includes(searchTerm) || 
      bank.code.toLowerCase().includes(searchTerm);
    
    return matchesCategory && matchesSearch;
  });
  
  // 필터링된 결과로 목록 다시 렌더링
  const originalBanks = banksData;
  banksData = filteredBanks;
  renderBanksList();
  banksData = originalBanks;
}

// 금융기관 수정 페이지로 이동
function editBank(bankCode) {
  const bank = banksData.find(b => b.code === bankCode);
  if (!bank) return;
  
  // 현재 편집 중인 금융기관 저장
  currentEditingBank = bank;
  
  // 기본 정보 설정
  $('#editBankName').value = bank.name;
  $('#editBankCode').value = bank.code;
  $('#editBankCategory').value = getCategoryDisplayText(getBankCategory(bank.code));
  
  // 규제지역 설정
  $('#editRegulatedDtiApplies').value = bank.regulatedArea?.dti_applies !== undefined ? 
    (bank.regulatedArea.dti_applies ? 'true' : 'false') : 'true';
  $('#editRegulatedDtiCap').value = (bank.regulatedArea?.dti_cap || 0.4) * 100;
  $('#editRegulatedDsrCap').value = (bank.regulatedArea?.dsr_cap || 0.4) * 100;
  $('#editRegulatedLtvPurchase').value = (bank.regulatedArea?.ltv_purchase || 0.4) * 100;
  $('#editRegulatedLtvLiving').value = (bank.regulatedArea?.ltv_living || 0.7) * 100;
  
  // 비규제지역 설정
  $('#editNonRegulatedDtiApplies').value = bank.nonRegulatedArea?.dti_applies !== undefined ? 
    (bank.nonRegulatedArea.dti_applies ? 'true' : 'false') : 'true';
  $('#editNonRegulatedDtiCap').value = (bank.nonRegulatedArea?.dti_cap || 0.4) * 100;
  $('#editNonRegulatedDsrCap').value = (bank.nonRegulatedArea?.dsr_cap || 0.5) * 100;
  $('#editNonRegulatedLtvPurchase').value = (bank.nonRegulatedArea?.ltv_purchase || 0.7) * 100;
  $('#editNonRegulatedLtvLiving').value = (bank.nonRegulatedArea?.ltv_living || 0.7) * 100;
  
  // 상품별 규칙
  $('#editMortgageSpread').value = bank.product_rules?.mortgage?.spread_bps || 0;
  $('#editJeonseSupport').value = bank.product_rules?.jeonse_hug?.supports ? 'true' : 'false';
  $('#editRefinanceSupport').value = bank.product_rules?.refinance?.supports ? 'true' : 'false';
  
  // 페이지 전환
  showPage('bank-edit');
}

// 금융기관 설정 저장
async function saveBankSettings() {
  if (!currentEditingBank) return;
  
  try {
    const bankCode = currentEditingBank.code;
    
    const updatedBank = {
      ...currentEditingBank,
      regulatedArea: {
        dti_applies: $('#editRegulatedDtiApplies').value === 'true',
        dti_cap: parseFloat($('#editRegulatedDtiCap').value) / 100,
        dsr_cap: parseFloat($('#editRegulatedDsrCap').value) / 100,
        ltv_purchase: parseFloat($('#editRegulatedLtvPurchase').value) / 100,
        ltv_living: parseFloat($('#editRegulatedLtvLiving').value) / 100
      },
      nonRegulatedArea: {
        dti_applies: $('#editNonRegulatedDtiApplies').value === 'true',
        dti_cap: parseFloat($('#editNonRegulatedDtiCap').value) / 100,
        dsr_cap: parseFloat($('#editNonRegulatedDsrCap').value) / 100,
        ltv_purchase: parseFloat($('#editNonRegulatedLtvPurchase').value) / 100,
        ltv_living: parseFloat($('#editNonRegulatedLtvLiving').value) / 100
      },
      product_rules: {
        mortgage: {
          spread_bps: parseInt($('#editMortgageSpread').value) || 0
        },
        jeonse_hug: {
          supports: $('#editJeonseSupport').value === 'true'
        },
        refinance: {
          supports: $('#editRefinanceSupport').value === 'true'
        }
      },
      updated_at: new Date().toISOString().split('T')[0]
    };
    
    // 서버에 저장
    await apiCall('/api/admin/banks', {
      method: 'POST',
      body: JSON.stringify({ banks: banksData.map(b => b.code === bankCode ? updatedBank : b) })
    });
    
    // 로컬 데이터 업데이트
    const index = banksData.findIndex(b => b.code === bankCode);
    if (index !== -1) {
      banksData[index] = updatedBank;
    }
    
    showSuccess(`${currentEditingBank.name} 설정이 저장되었습니다.`);
    
    // 목록으로 돌아가기
    showPage('banks');
    
  } catch (error) {
    console.error('금융기관 설정 저장 실패:', error);
    showError('금융기관 설정 저장에 실패했습니다.');
  }
}

// 금융기관 설정 초기화
function resetBankSettings() {
  if (!currentEditingBank) return;
  
  if (confirm(`${currentEditingBank.name}의 설정을 기본값으로 초기화하시겠습니까?`)) {
    const category = getBankCategory(currentEditingBank.code);
    
    // 기본값 설정
    $('#editRegulatedDtiApplies').value = 'true';
    $('#editRegulatedDtiCap').value = 40;
    $('#editRegulatedDsrCap').value = category === 'bank' ? 40 : 50;
    $('#editRegulatedLtvPurchase').value = 40;
    $('#editRegulatedLtvLiving').value = 70;
    
    $('#editNonRegulatedDtiApplies').value = 'true';
    $('#editNonRegulatedDtiCap').value = 40;
    $('#editNonRegulatedDsrCap').value = 50;
    $('#editNonRegulatedLtvPurchase').value = 70;
    $('#editNonRegulatedLtvLiving').value = 70;
    
    $('#editMortgageSpread').value = 0;
    $('#editJeonseSupport').value = 'true';
    $('#editRefinanceSupport').value = 'true';
    
    showSuccess('설정이 기본값으로 초기화되었습니다.');
  }
}

// 금융기관 데이터 내보내기
function exportBanksData() {
  alert('금융기관 데이터 내보내기 기능은 추후 구현 예정입니다.');
}

function openBankModal(bankCode = null) {
  const modal = $('#bankModal');
  const isEdit = bankCode !== null;
  
  $('#modalTitle').textContent = isEdit ? '금융기관 편집' : '새 금융기관 추가';
  
  if (isEdit) {
    const bank = banksData.find(b => b.code === bankCode);
    if (bank) {
      $('#bankCode').value = bank.code;
      $('#bankName').value = bank.name;
      $('#bankDtiApplies').value = bank.dti_applies.toString();
      $('#bankDtiCap').value = bank.dti_cap || 0.40;
      $('#bankDsrCap').value = bank.dsr_cap || 0.40;
      $('#mortgageSpread').value = bank.product_rules?.mortgage?.spread_bps || 80;
      $('#jeonseSupports').value = bank.product_rules?.jeonse_hug?.supports ? 'true' : 'false';
    }
  } else {
    // 폼 초기화
    $('#bankForm')[0].reset();
    $('#bankDtiCap').value = 0.40;
    $('#bankDsrCap').value = 0.40;
    $('#mortgageSpread').value = 80;
  }
  
  modal.classList.remove('hidden');
}

function closeModal() {
  $('#bankModal').classList.add('hidden');
}

async function saveBank() {
  const formData = {
    code: $('#bankCode').value.trim(),
    name: $('#bankName').value.trim(),
    dti_applies: $('#bankDtiApplies').value === 'true',
    dti_cap: parseFloat($('#bankDtiCap').value),
    dsr_cap: parseFloat($('#bankDsrCap').value),
    product_rules: {
      mortgage: {
        spread_bps: parseInt($('#mortgageSpread').value)
      },
      jeonse_hug: {
        supports: $('#jeonseSupports').value === 'true'
      }
    }
  };

  // 유효성 검사
  if (!formData.code || !formData.name) {
    alert('필수 항목을 입력해주세요.');
    return;
  }

  // 중복 체크 (편집이 아닌 경우)
  const existingIndex = banksData.findIndex(b => b.code === formData.code);
  if (existingIndex >= 0 && $('#bankCode').value !== formData.code) {
    alert('이미 존재하는 금융기관 코드입니다.');
    return;
  }

  try {
    // 서버에 저장
    const updatedBanks = [...banksData];
    if (existingIndex >= 0) {
      updatedBanks[existingIndex] = formData;
    } else {
      updatedBanks.push(formData);
    }

    await apiCall('/api/admin/banks', {
      method: 'POST',
      body: JSON.stringify({ banks: updatedBanks })
    });

    banksData = updatedBanks;
    renderBanks();
    closeModal();
    updateDashboard();
    
    // 변경 이력 추가
    await addChangeLog(`${formData.name} 정보 ${existingIndex >= 0 ? '수정' : '추가'}`);
    
    alert('저장되었습니다.');
  } catch (error) {
    console.error('Failed to save bank:', error);
    alert('저장 중 오류가 발생했습니다.');
  }
}

function editBank(code) {
  openBankModal(code);
}

async function deleteBank(code) {
  if (!confirm('정말로 이 금융기관을 삭제하시겠습니까?')) return;
  
  const bankIndex = banksData.findIndex(b => b.code === code);
  if (bankIndex >= 0) {
    const bankName = banksData[bankIndex].name;
    
    try {
      const updatedBanks = banksData.filter(b => b.code !== code);
      await apiCall('/api/admin/banks', {
        method: 'POST',
        body: JSON.stringify({ banks: updatedBanks })
      });
      
      banksData = updatedBanks;
      renderBanks();
      updateDashboard();
      await addChangeLog(`${bankName} 삭제`);
      alert('삭제되었습니다.');
    } catch (error) {
      console.error('Failed to delete bank:', error);
      alert('삭제 중 오류가 발생했습니다.');
    }
  }
}

function filterBanks() {
  const searchTerm = $('#bankSearch').value.toLowerCase();
  const cards = $$('.bank-card');
  
  cards.forEach(card => {
    const text = card.textContent.toLowerCase();
    card.style.display = text.includes(searchTerm) ? 'block' : 'none';
  });
}

// 금융기관 세부 정보 모달 관련 함수들
let currentDetailBank = null;

function showBankDetail(bankCode) {
  const bank = banksData.find(b => b.code === bankCode);
  if (!bank) {
    alert('금융기관 정보를 찾을 수 없습니다.');
    return;
  }

  currentDetailBank = bank;
  populateBankDetail(bank);
  $('#bankDetailModal').classList.remove('hidden');
}

function populateBankDetail(bank) {
  // 기본 정보
  $('#bankDetailTitle').textContent = `${bank.name} 세부 정보`;
  $('#detailBankName').textContent = bank.name;
  $('#detailBankCode').textContent = bank.code;
  $('#detailDtiApplies').textContent = bank.dti_applies ? '예' : '아니오';
  $('#detailDtiCap').textContent = bank.dti_cap ? `${(bank.dti_cap * 100).toFixed(1)}%` : '-';
  $('#detailDsrCap').textContent = bank.dsr_cap ? `${(bank.dsr_cap * 100).toFixed(1)}%` : '-';

  // 부수거래 정보
  const productRules = bank.product_rules || {};
  $('#detailMortgageSpread').textContent = productRules.mortgage?.spread_bps ? `${productRules.mortgage.spread_bps}bps` : '-';
  $('#detailJeonseSupport').textContent = productRules.jeonse_hug?.supports ? '지원' : '미지원';
  $('#detailRefinanceSupport').textContent = productRules.refinance?.supports ? '지원' : '미지원';
  $('#detailMinReduction').textContent = productRules.refinance?.min_reduction_bps ? `${productRules.refinance.min_reduction_bps}bps` : '-';

  // 기준금리 정보 (실제 데이터가 없으므로 예시 값 사용)
  $('#detailFinancialBond5Y').textContent = '3.25%';
  $('#detailFinancialBond1Y').textContent = '3.15%';
  $('#detailNewCofix').textContent = '3.20%';
  $('#detailNewBalanceCofix').textContent = '3.18%';
  $('#detailMediumTermBond').textContent = '3.30%';

  // 우대금리 세부항목 (실제 데이터가 없으므로 예시 값 사용)
  $('#detailNewCustomerDiscount').textContent = '-0.2%';
  $('#detailEmployeeDiscount').textContent = '-0.1%';
  $('#detailAssetDiscount').textContent = '-0.3%';
  $('#detailRegionDiscount').textContent = '-0.1%';
  $('#detailOnlineDiscount').textContent = '-0.1%';
  $('#detailAutoTransferDiscount').textContent = '-0.1%';

  // 상품별 규칙
  renderProductRulesDetail(productRules);
}

function renderProductRulesDetail(productRules) {
  const container = $('#detailProductRules');
  container.innerHTML = '';

  if (!productRules || Object.keys(productRules).length === 0) {
    container.innerHTML = '<p class="muted">등록된 상품 규칙이 없습니다.</p>';
    return;
  }

  Object.entries(productRules).forEach(([productType, rules]) => {
    const productItem = document.createElement('div');
    productItem.className = 'product-rule-item';
    
    const productName = getProductName(productType);
    let rulesHtml = '';
    
    Object.entries(rules).forEach(([key, value]) => {
      const label = getRuleLabel(key);
      const displayValue = formatRuleValue(key, value);
      rulesHtml += `
        <div class="rule-detail">
          <label>${label}</label>
          <span>${displayValue}</span>
        </div>
      `;
    });

    productItem.innerHTML = `
      <h5>${productName}</h5>
      <div class="rule-details">
        ${rulesHtml}
      </div>
    `;
    
    container.appendChild(productItem);
  });
}

function getProductName(productType) {
  const productNames = {
    'mortgage': '담보대출',
    'jeonse_hug': '전세대출 (HUG)',
    'jeonse_hf': '전세대출 (HF)',
    'jeonse_sgi': '전세대출 (SGI)',
    'refinance': '대환대출',
    'credit': '신용대출'
  };
  return productNames[productType] || productType;
}

function getRuleLabel(key) {
  const labels = {
    'spread_bps': '가산금리',
    'supports': '지원여부',
    'min_reduction_bps': '최소감액',
    'max_amount': '최대금액',
    'min_amount': '최소금액',
    'max_term': '최대기간',
    'min_term': '최소기간',
    'interest_rate': '금리',
    'ltv_ratio': 'LTV 비율'
  };
  return labels[key] || key;
}

function formatRuleValue(key, value) {
  if (typeof value === 'boolean') {
    return value ? '예' : '아니오';
  }
  if (key.includes('bps')) {
    return `${value}bps`;
  }
  if (key.includes('amount')) {
    return `${value.toLocaleString()}원`;
  }
  if (key.includes('term')) {
    return `${value}년`;
  }
  if (key.includes('rate') || key.includes('ratio')) {
    return `${(value * 100).toFixed(2)}%`;
  }
  return value.toString();
}

function closeBankDetailModal() {
  $('#bankDetailModal').classList.add('hidden');
  currentDetailBank = null;
}

function editBankFromDetail() {
  if (currentDetailBank) {
    closeBankDetailModal();
    editBank(currentDetailBank.code);
  }
}

// 대출규칙 관리
async function loadRules() {
  try {
    rulesData = await apiCall('/api/admin/rules');
  } catch (error) {
    console.error('Failed to load rules:', error);
    // 폴백 데이터 사용
    rulesData = {
      ltv: {
        regulated: {
          purchase: { one_home: 0.50, two_plus: 0.30 },
          living: 0.40
        },
        non_regulated: {
          purchase: { one_home: 0.70, two_plus: 0.60 },
          living: 0.60
        }
      },
      caps: {
        dti: 0.40,
        dsr: 0.40
      },
      exceptions: {
        small_complex: "appraisal_value * 0.8 - jeonse_deposit"
      }
    };
  }

  // 폼에 데이터 로드
  $('#ltv-regulated-purchase-one').value = rulesData.ltv?.regulated?.purchase?.one_home || 0.50;
  $('#ltv-regulated-purchase-multi').value = rulesData.ltv?.regulated?.purchase?.two_plus || 0.30;
  $('#ltv-regulated-living').value = rulesData.ltv?.regulated?.living || 0.40;
  $('#ltv-non-regulated-purchase-one').value = rulesData.ltv?.non_regulated?.purchase?.one_home || 0.70;
  $('#ltv-non-regulated-purchase-multi').value = rulesData.ltv?.non_regulated?.purchase?.two_plus || 0.60;
  $('#ltv-non-regulated-living').value = rulesData.ltv?.non_regulated?.living || 0.60;
  $('#dti-cap').value = rulesData.caps?.dti || 0.40;
  $('#dsr-cap').value = rulesData.caps?.dsr || 0.40;
  $('#small-complex-rule').value = rulesData.exceptions?.small_complex || "appraisal_value * 0.8 - jeonse_deposit";
}

function switchTab(tabName) {
  console.log('Switching to tab:', tabName);
  
  // 탭 버튼 상태 업데이트
  $$('.tab-btn').forEach(btn => btn.classList.remove('active'));
  $(`.tab-btn[data-tab="${tabName}"]`).classList.add('active');

  // 탭 패널 상태 업데이트
  $$('.tab-panel').forEach(panel => panel.classList.remove('active'));
  $(`#${tabName}-tab`).classList.add('active');
}

async function saveRules() {
  const newRules = {
    ltv: {
      regulated: {
        purchase: {
          one_home: parseFloat($('#ltv-regulated-purchase-one').value),
          two_plus: parseFloat($('#ltv-regulated-purchase-multi').value)
        },
        living: parseFloat($('#ltv-regulated-living').value)
      },
      non_regulated: {
        purchase: {
          one_home: parseFloat($('#ltv-non-regulated-purchase-one').value),
          two_plus: parseFloat($('#ltv-non-regulated-purchase-multi').value)
        },
        living: parseFloat($('#ltv-non-regulated-living').value)
      }
    },
    caps: {
      dti: parseFloat($('#dti-cap').value),
      dsr: parseFloat($('#dsr-cap').value)
    },
    exceptions: {
      small_complex: $('#small-complex-rule').value
    }
  };

  try {
    await apiCall('/api/admin/rules', {
      method: 'POST',
      body: JSON.stringify(newRules)
    });
    
    rulesData = newRules;
    alert('대출규칙이 저장되었습니다.');
    await addChangeLog('대출규칙 업데이트');
  } catch (error) {
    console.error('Failed to save rules:', error);
    alert('저장 중 오류가 발생했습니다.');
  }
}

function resetRules() {
  if (!confirm('모든 규칙을 초기값으로 되돌리시겠습니까?')) return;
  loadRules();
}

function previewRules() {
  const preview = {
    ltv: {
      regulated: {
        purchase: {
          one_home: parseFloat($('#ltv-regulated-purchase-one').value),
          two_plus: parseFloat($('#ltv-regulated-purchase-multi').value)
        },
        living: parseFloat($('#ltv-regulated-living').value)
      },
      non_regulated: {
        purchase: {
          one_home: parseFloat($('#ltv-non-regulated-purchase-one').value),
          two_plus: parseFloat($('#ltv-non-regulated-purchase-multi').value)
        },
        living: parseFloat($('#ltv-non-regulated-living').value)
      }
    },
    caps: {
      dti: parseFloat($('#dti-cap').value),
      dsr: parseFloat($('#dsr-cap').value)
    }
  };

  alert(`미리보기:\n\n규제지역 1주택 구매 LTV: ${(preview.ltv.regulated.purchase.one_home * 100).toFixed(1)}%\n비규제지역 1주택 구매 LTV: ${(preview.ltv.non_regulated.purchase.one_home * 100).toFixed(1)}%\nDTI 상한: ${(preview.caps.dti * 100).toFixed(1)}%\nDSR 상한: ${(preview.caps.dsr * 100).toFixed(1)}%`);
}

// 데이터 관리
async function updateDataStatus() {
  try {
    const status = await apiCall('/api/admin/data-status');
    
    $('#currentKbFile').textContent = status.kb.filename || '없음';
    $('#kbLastUpdate').textContent = status.kb.lastModified ? 
      new Date(status.kb.lastModified).toLocaleString('ko-KR') : '없음';
    $('#currentUnitFile').textContent = status.units.filename || '없음';
    $('#unitLastUpdate').textContent = status.units.lastModified ? 
      new Date(status.units.lastModified).toLocaleString('ko-KR') : '없음';
  } catch (error) {
    console.error('Failed to get data status:', error);
    $('#currentKbFile').textContent = '오류';
    $('#kbLastUpdate').textContent = '오류';
    $('#currentUnitFile').textContent = '오류';
    $('#unitLastUpdate').textContent = '오류';
  }
}

async function uploadKbCsv() {
  const fileInput = $('#kbCsvUpload');
  const file = fileInput.files[0];
  
  if (!file) {
    alert('파일을 선택해주세요.');
    return;
  }

  if (!file.name.endsWith('.csv')) {
    alert('CSV 파일만 업로드 가능합니다.');
    return;
  }

  const statusEl = $('#kbUploadStatus');
  statusEl.textContent = '업로드 중...';
  statusEl.className = 'status';

  try {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch('/api/admin/upload/kb', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${ADMIN_TOKEN}`
      },
      body: formData
    });

    if (!response.ok) {
      throw new Error(`Upload failed: ${response.status}`);
    }

    const result = await response.json();
    statusEl.textContent = '업로드 완료';
    statusEl.className = 'status success';
    $('#currentKbFile').textContent = result.filename;
    $('#kbLastUpdate').textContent = new Date(result.uploadTime).toLocaleString('ko-KR');
    await addChangeLog(`KB 시세 데이터 업데이트: ${result.filename}`);
  } catch (error) {
    console.error('Upload error:', error);
    statusEl.textContent = '업로드 실패';
    statusEl.className = 'status error';
  }
}

async function uploadUnitCsv() {
  const fileInput = $('#unitCsvUpload');
  const file = fileInput.files[0];
  
  if (!file) {
    alert('파일을 선택해주세요.');
    return;
  }

  if (!file.name.endsWith('.csv')) {
    alert('CSV 파일만 업로드 가능합니다.');
    return;
  }

  const statusEl = $('#unitUploadStatus');
  statusEl.textContent = '업로드 중...';
  statusEl.className = 'status';

  try {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch('/api/admin/upload/units', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${ADMIN_TOKEN}`
      },
      body: formData
    });

    if (!response.ok) {
      throw new Error(`Upload failed: ${response.status}`);
    }

    const result = await response.json();
    statusEl.textContent = '업로드 완료';
    statusEl.className = 'status success';
    $('#currentUnitFile').textContent = result.filename;
    $('#unitLastUpdate').textContent = new Date(result.uploadTime).toLocaleString('ko-KR');
    await addChangeLog(`단지 정보 데이터 업데이트: ${result.filename}`);
  } catch (error) {
    console.error('Upload error:', error);
    statusEl.textContent = '업로드 실패';
    statusEl.className = 'status error';
  }
}

// 유틸리티 함수
async function addChangeLog(action) {
  try {
    await apiCall('/api/admin/changelog', {
      method: 'POST',
      body: JSON.stringify({ action })
    });
    
    // 로컬 UI에도 추가
    const logContainer = $('#changeLog');
    const newItem = document.createElement('div');
    newItem.className = 'change-item';
    newItem.innerHTML = `
      <span class="change-time">${new Date().toLocaleString('ko-KR')}</span>
      <span class="change-action">${action}</span>
    `;
    logContainer.insertBefore(newItem, logContainer.firstChild);
  } catch (error) {
    console.error('Failed to add changelog:', error);
  }
}

function exportSettings() {
  const settings = {
    banks: banksData,
    rules: rulesData,
    exportTime: new Date().toISOString()
  };
  
  const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `smilebank-settings-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importSettings() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const settings = JSON.parse(e.target.result);
        if (settings.banks && settings.rules) {
          banksData = settings.banks;
          rulesData = settings.rules;
          renderBanks();
          loadRules();
          updateDashboard();
          alert('설정이 성공적으로 가져와졌습니다.');
          addChangeLog('설정 파일 가져오기');
        } else {
          alert('올바르지 않은 설정 파일입니다.');
        }
      } catch (error) {
        alert('파일을 읽는 중 오류가 발생했습니다.');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

// 지역 관리
async function loadRegions() {
  try {
    console.log('Loading regions data...');
    regionsData = await apiCall('/api/admin/regions');
    console.log('Regions data received:', regionsData);
    console.log('Regions data structure:', JSON.stringify(regionsData, null, 2));
  } catch (error) {
    console.error('Failed to load regions:', error);
    // 폴백 데이터 사용
    regionsData = {
      templates: {
        metropolitan: { name: "수도권", regulated: true, land_permit: true, ltv_multiplier: 0.5 },
        metropolitan_city: { name: "광역시", regulated: true, land_permit: false, ltv_multiplier: 0.6 },
        general: { name: "일반시/군", regulated: false, land_permit: false, ltv_multiplier: 0.7 }
      },
      regions: {},
      exceptions: []
    };
  }

  // 폼에 데이터 로드
  loadRegionTemplates();
  loadRegionSettings();
  loadExceptions();
  
  // 탭 초기화 (첫 번째 탭 활성화)
  switchTab('templates');
}

function loadRegionTemplates() {
  const templates = regionsData.templates || {};
  
  // 수도권 템플릿
  $('#template-metropolitan-regulated').checked = templates.metropolitan?.regulated || true;
  $('#template-metropolitan-land-permit').checked = templates.metropolitan?.land_permit || true;
  $('#template-metropolitan-ltv').value = templates.metropolitan?.ltv_multiplier || 0.5;
  
  // 광역시 템플릿
  $('#template-metropolitan-city-regulated').checked = templates.metropolitan_city?.regulated || true;
  $('#template-metropolitan-city-land-permit').checked = templates.metropolitan_city?.land_permit || false;
  $('#template-metropolitan-city-ltv').value = templates.metropolitan_city?.ltv_multiplier || 0.6;
  
  // 일반시/군 템플릿
  $('#template-general-regulated').checked = templates.general?.regulated || false;
  $('#template-general-land-permit').checked = templates.general?.land_permit || false;
  $('#template-general-ltv').value = templates.general?.ltv_multiplier || 0.7;
}

function loadRegionSettings() {
  const regions = regionsData.regions || {};
  const templates = regionsData.templates || {};
  
  // 각 지역의 체크박스 상태 설정 (템플릿과 지역 설정을 조합)
  Object.entries(regions).forEach(([regionCode, regionData]) => {
    const template = templates[regionData.template];
    
    // 템플릿 값과 지역 값을 조합 (지역 값이 우선)
    const regulatedValue = regionData.regulated !== undefined ? regionData.regulated : (template?.regulated || false);
    const landPermitValue = regionData.land_permit !== undefined ? regionData.land_permit : (template?.land_permit || false);
    
    const regulatedCheckbox = document.querySelector(`input[data-region="${regionCode}"][data-type="regulated"]`);
    const landPermitCheckbox = document.querySelector(`input[data-region="${regionCode}"][data-type="land_permit"]`);
    
    console.log(`Setting checkbox for ${regionCode}:`, regulatedCheckbox, landPermitCheckbox);
    if (regulatedCheckbox) regulatedCheckbox.checked = regulatedValue;
    if (landPermitCheckbox) landPermitCheckbox.checked = landPermitValue;
  });
  
  // 지역 레벨 체크박스 이벤트 바인딩
  console.log('Binding region checkbox events...');
  bindRegionCheckboxEvents();
}

// 지역 레벨 체크박스 이벤트 바인딩
function bindRegionCheckboxEvents() {
  const checkboxes = document.querySelectorAll('input[data-region][data-type]');
  console.log('Found region checkboxes:', checkboxes.length);
  
  checkboxes.forEach(checkbox => {
    console.log('Binding event to checkbox:', checkbox.dataset.region, checkbox.dataset.type);
    checkbox.addEventListener('change', function() {
      const regionCode = this.dataset.region;
      const field = this.dataset.type;
      const isChecked = this.checked;
      
      console.log(`Region ${regionCode} ${field} changed to ${isChecked}`);
      
      // 시 레벨 데이터 즉시 갱신
      if (regionsData.regions[regionCode]) {
        regionsData.regions[regionCode][field] = isChecked;
        console.log(`Updated region ${regionCode} ${field} to ${isChecked}`);
      }
      
      // 해당 지역의 모든 구/군에 동일한 설정 적용
      if (regionsData.regions[regionCode] && regionsData.regions[regionCode].districts) {
        Object.keys(regionsData.regions[regionCode].districts).forEach(districtCode => {
          const district = regionsData.regions[regionCode].districts[districtCode];
          if (district) {
            district[field] = isChecked;
            console.log(`Updated district ${districtCode} ${field} to ${isChecked}`);
          }
        });
      }
      
      // 현재 열려있는 모달이 있다면 업데이트하고 체크박스 상태도 동기화
      const districtModal = document.getElementById('districtModal');
      if (districtModal.style.display === 'block') {
        const currentRegion = document.querySelector('#districtModal [data-region]')?.dataset.region;
        if (currentRegion === regionCode) {
          // 모달 내의 템플릿 체크박스도 동기화
          const templateRegulatedCheckbox = document.querySelector('#districtTemplateRegulated');
          const templateLandPermitCheckbox = document.querySelector('#districtTemplateLandPermit');
          
          if (field === 'regulated' && templateRegulatedCheckbox) {
            templateRegulatedCheckbox.checked = isChecked;
            console.log(`Synced template regulated checkbox to ${isChecked}`);
          }
          if (field === 'land_permit' && templateLandPermitCheckbox) {
            templateLandPermitCheckbox.checked = isChecked;
            console.log(`Synced template land_permit checkbox to ${isChecked}`);
          }
          
          loadDistrictList(currentRegion);
          
          // 모달 내의 구/군 레벨 체크박스들도 동기화
          setTimeout(() => {
            document.querySelectorAll(`input[data-district][data-type="${field}"]:not([data-dong])`).forEach(districtCheckbox => {
              districtCheckbox.checked = isChecked;
              console.log(`Synced district checkbox ${districtCheckbox.dataset.district} ${field} to ${isChecked}`);
            });
            
            // 모달 내의 동 레벨 체크박스들도 동기화 (시-동 직접 연결)
            document.querySelectorAll(`input[data-district][data-dong][data-type="${field}"]`).forEach(dongCheckbox => {
              dongCheckbox.checked = isChecked;
              console.log(`Synced dong checkbox ${dongCheckbox.dataset.district}[${dongCheckbox.dataset.dong}] ${field} to ${isChecked}`);
            });
          }, 100);
        }
      }
    });
  });
}

function loadExceptions() {
  const exceptions = regionsData.exceptions || [];
  const container = $('#exceptionsList');
  container.innerHTML = '';
  
  exceptions.forEach((exception, index) => {
    const item = document.createElement('div');
    item.className = 'exception-item';
    item.innerHTML = `
      <div class="exception-info">
        <h5>${exception.region} - ${exception.district}</h5>
        <p>${exception.notes || '예외 설정'}</p>
      </div>
      <div class="exception-controls">
        <button class="edit-btn" onclick="editException(${index})">편집</button>
        <button class="delete-btn" onclick="deleteException(${index})">삭제</button>
      </div>
    `;
    container.appendChild(item);
  });
}

async function saveRegions() {
  const regionSettings = {
    templates: {
      metropolitan: {
        regulated: $('#template-metropolitan-regulated').checked,
        land_permit: $('#template-metropolitan-land-permit').checked,
        ltv_multiplier: parseFloat($('#template-metropolitan-ltv').value)
      },
      metropolitan_city: {
        regulated: $('#template-metropolitan-city-regulated').checked,
        land_permit: $('#template-metropolitan-city-land-permit').checked,
        ltv_multiplier: parseFloat($('#template-metropolitan-city-ltv').value)
      },
      general: {
        regulated: $('#template-general-regulated').checked,
        land_permit: $('#template-general-land-permit').checked,
        ltv_multiplier: parseFloat($('#template-general-ltv').value)
      }
    },
    regions: {},
    exceptions: regionsData.exceptions || []
  };

  // 지역별 설정 수집
  $$('input[data-region][data-type]').forEach(input => {
    const regionCode = input.dataset.region;
    const type = input.dataset.type;
    
    if (!regionSettings.regions[regionCode]) {
      regionSettings.regions[regionCode] = {};
    }
    regionSettings.regions[regionCode][type] = input.checked;
  });

  try {
    await apiCall('/api/admin/regions', {
      method: 'POST',
      body: JSON.stringify(regionSettings)
    });
    
    regionsData = regionSettings;
    alert('지역 설정이 저장되었습니다.');
    await addChangeLog('지역 규제 설정 업데이트');
  } catch (error) {
    console.error('Failed to save regions:', error);
    alert('저장 중 오류가 발생했습니다.');
  }
}

function resetRegions() {
  if (!confirm('모든 지역 설정을 초기값으로 되돌리시겠습니까?')) return;
  loadRegions();
}

function importRegions() {
  alert('정부 데이터 가져오기 기능은 추후 구현 예정입니다.');
}

function previewRegions() {
  const templates = regionsData.templates || {};
  const preview = `
미리보기:

수도권 템플릿:
- 규제지역: ${$('#template-metropolitan-regulated').checked ? '예' : '아니오'}
- 토지거래허가구역: ${$('#template-metropolitan-land-permit').checked ? '예' : '아니오'}
- LTV 배수: ${$('#template-metropolitan-ltv').value}

광역시 템플릿:
- 규제지역: ${$('#template-metropolitan-city-regulated').checked ? '예' : '아니오'}
- 토지거래허가구역: ${$('#template-metropolitan-city-land-permit').checked ? '예' : '아니오'}
- LTV 배수: ${$('#template-metropolitan-city-ltv').value}

일반시/군 템플릿:
- 규제지역: ${$('#template-general-regulated').checked ? '예' : '아니오'}
- 토지거래허가구역: ${$('#template-general-land-permit').checked ? '예' : '아니오'}
- LTV 배수: ${$('#template-general-ltv').value}
  `;
  
  alert(preview);
}

function addException() {
  const region = prompt('지역을 입력하세요 (예: gyeonggi):');
  const district = prompt('구/군을 입력하세요 (예: suwon):');
  const notes = prompt('설명을 입력하세요:');
  
  if (region && district) {
    const exception = {
      region: region,
      district: district,
      overrides: {},
      notes: notes || ''
    };
    
    if (!regionsData.exceptions) {
      regionsData.exceptions = [];
    }
    
    regionsData.exceptions.push(exception);
    loadExceptions();
  }
}

function editException(index) {
  const exception = regionsData.exceptions[index];
  if (!exception) return;
  
  const newNotes = prompt('설명을 수정하세요:', exception.notes);
  if (newNotes !== null) {
    exception.notes = newNotes;
    loadExceptions();
  }
}

function deleteException(index) {
  if (!confirm('이 예외 지역을 삭제하시겠습니까?')) return;
  
  regionsData.exceptions.splice(index, 1);
  loadExceptions();
}

// 구/군 설정 모달 관련 함수들
let currentEditingRegion = null;

function openDistrictModal(regionCode) {
  currentEditingRegion = regionCode;
  const region = regionsData.regions[regionCode];
  
  if (!region) {
    alert('지역 정보를 찾을 수 없습니다.');
    return;
  }
  
  $('#districtRegionName').textContent = region.name;
  $('#districtModalTitle').textContent = `${region.name} 구/군 설정`;
  
  // 전체 템플릿 설정
  $('#districtTemplateRegulated').checked = region.regulated || false;
  $('#districtTemplateLandPermit').checked = region.land_permit || false;
  
  // 템플릿 체크박스 이벤트 바인딩
  bindTemplateCheckboxEvents(regionCode);
  
  // 구/군 목록 생성
  loadDistrictList(regionCode);
  
  $('#districtModal').classList.remove('hidden');
}

// 모달 내 템플릿 체크박스 이벤트 바인딩
function bindTemplateCheckboxEvents(regionCode) {
  const templateRegulatedCheckbox = document.querySelector('#districtTemplateRegulated');
  const templateLandPermitCheckbox = document.querySelector('#districtTemplateLandPermit');
  
  if (templateRegulatedCheckbox) {
    templateRegulatedCheckbox.addEventListener('change', function() {
      const isChecked = this.checked;
      console.log(`Template regulated changed to ${isChecked}`);
      
      // 지역설정 탭의 체크박스와 동기화
      const regionCheckbox = document.querySelector(`input[data-region="${regionCode}"][data-type="regulated"]`);
      if (regionCheckbox) {
        regionCheckbox.checked = isChecked;
        console.log(`Synced region checkbox to ${isChecked}`);
      }
      
      // 데이터 갱신
      if (regionsData.regions[regionCode]) {
        regionsData.regions[regionCode].regulated = isChecked;
        console.log(`Updated region data regulated to ${isChecked}`);
      }
      
      // 모든 구/군에 적용
      if (regionsData.regions[regionCode] && regionsData.regions[regionCode].districts) {
        Object.keys(regionsData.regions[regionCode].districts).forEach(districtCode => {
          const district = regionsData.regions[regionCode].districts[districtCode];
          if (district) {
            district.regulated = isChecked;
            console.log(`Updated district ${districtCode} regulated to ${isChecked}`);
          }
        });
      }
      
      // 모달 내 구/군 체크박스들도 동기화
      setTimeout(() => {
        document.querySelectorAll(`input[data-district][data-type="regulated"]:not([data-dong])`).forEach(districtCheckbox => {
          districtCheckbox.checked = isChecked;
          console.log(`Synced district checkbox ${districtCheckbox.dataset.district} regulated to ${isChecked}`);
        });
        
        // 모달 내의 동 레벨 체크박스들도 동기화 (템플릿-동 직접 연결)
        document.querySelectorAll(`input[data-district][data-dong][data-type="regulated"]`).forEach(dongCheckbox => {
          dongCheckbox.checked = isChecked;
          console.log(`Synced dong checkbox ${dongCheckbox.dataset.district}[${dongCheckbox.dataset.dong}] regulated to ${isChecked}`);
        });
      }, 100);
    });
  }
  
  if (templateLandPermitCheckbox) {
    templateLandPermitCheckbox.addEventListener('change', function() {
      const isChecked = this.checked;
      console.log(`Template land_permit changed to ${isChecked}`);
      
      // 지역설정 탭의 체크박스와 동기화
      const regionCheckbox = document.querySelector(`input[data-region="${regionCode}"][data-type="land_permit"]`);
      if (regionCheckbox) {
        regionCheckbox.checked = isChecked;
        console.log(`Synced region checkbox to ${isChecked}`);
      }
      
      // 데이터 갱신
      if (regionsData.regions[regionCode]) {
        regionsData.regions[regionCode].land_permit = isChecked;
        console.log(`Updated region data land_permit to ${isChecked}`);
      }
      
      // 모든 구/군에 적용
      if (regionsData.regions[regionCode] && regionsData.regions[regionCode].districts) {
        Object.keys(regionsData.regions[regionCode].districts).forEach(districtCode => {
          const district = regionsData.regions[regionCode].districts[districtCode];
          if (district) {
            district.land_permit = isChecked;
            console.log(`Updated district ${districtCode} land_permit to ${isChecked}`);
          }
        });
      }
      
      // 모달 내 구/군 체크박스들도 동기화
      setTimeout(() => {
        document.querySelectorAll(`input[data-district][data-type="land_permit"]:not([data-dong])`).forEach(districtCheckbox => {
          districtCheckbox.checked = isChecked;
          console.log(`Synced district checkbox ${districtCheckbox.dataset.district} land_permit to ${isChecked}`);
        });
        
        // 모달 내의 동 레벨 체크박스들도 동기화 (템플릿-동 직접 연결)
        document.querySelectorAll(`input[data-district][data-dong][data-type="land_permit"]`).forEach(dongCheckbox => {
          dongCheckbox.checked = isChecked;
          console.log(`Synced dong checkbox ${dongCheckbox.dataset.district}[${dongCheckbox.dataset.dong}] land_permit to ${isChecked}`);
        });
      }, 100);
    });
  }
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
                  <label>
                    LTV: <input type="number" step="0.1" min="0" max="1" data-district="${districtCode}" data-dong="${index}" data-type="ltv_multiplier" value="${districtData.ltv_multiplier || 0.5}" />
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
          <label>
            LTV 배수: <input type="number" step="0.1" min="0" max="1" data-district="${districtCode}" data-type="ltv_multiplier" value="${districtData.ltv_multiplier || 0.5}" />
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

// 구/군과 동 레벨 체크박스 이벤트 바인딩
function bindDistrictCheckboxEvents(regionCode) {
  const region = regionsData.regions[regionCode];
  
  // 기존 이벤트 리스너 제거 (중복 방지)
  document.querySelectorAll(`input[data-district][data-type]:not([data-dong])`).forEach(checkbox => {
    checkbox.replaceWith(checkbox.cloneNode(true));
  });
  document.querySelectorAll(`input[data-district][data-dong][data-type]`).forEach(checkbox => {
    checkbox.replaceWith(checkbox.cloneNode(true));
  });
  
  // 구/군 레벨 체크박스 이벤트
  document.querySelectorAll(`input[data-district][data-type]:not([data-dong])`).forEach(checkbox => {
    checkbox.addEventListener('change', function() {
      const districtCode = this.dataset.district;
      const field = this.dataset.type;
      const isChecked = this.checked;
      
      console.log(`District ${districtCode} ${field} changed to ${isChecked}`);
      
      // 구/군 데이터 즉시 갱신
      if (region && region.districts && region.districts[districtCode]) {
        region.districts[districtCode][field] = isChecked;
        console.log(`Updated district data ${districtCode} ${field} to ${isChecked}`);
      }
      
      // 해당 구/군의 모든 동에 동일한 설정 적용
      const district = region.districts[districtCode];
      if (district && district.dongs) {
        district.dongs.forEach((dongName, index) => {
          const dongCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-dong="${index}"][data-type="${field}"]`);
          if (dongCheckbox) {
            dongCheckbox.checked = isChecked;
            console.log(`Updated dong ${dongName} ${field} to ${isChecked}`);
          }
        });
      }
      
      // 시 레벨 체크박스와 동기화
      syncRegionCheckbox(regionCode, field);
    });
  });
  
  // 동 레벨 체크박스 이벤트
  document.querySelectorAll(`input[data-district][data-dong][data-type]`).forEach(checkbox => {
    checkbox.addEventListener('change', function() {
      const districtCode = this.dataset.district;
      const dongIndex = this.dataset.dong;
      const field = this.dataset.type;
      const isChecked = this.checked;
      
      console.log(`Dong ${districtCode}[${dongIndex}] ${field} changed to ${isChecked}`);
      
      // 동이 해제되면 해당 구/군의 해당 항목도 해제
      if (!isChecked) {
        const districtCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-type="${field}"]:not([data-dong])`);
        if (districtCheckbox) {
          districtCheckbox.checked = false;
        }
        // 구/군 데이터도 해제로 반영
        if (region && region.districts && region.districts[districtCode]) {
          region.districts[districtCode][field] = false;
        }
        console.log(`Unchecked district ${districtCode} ${field} due to dong change`);
      } else {
        // 동이 체크되면 해당 구/군의 모든 동이 체크되었는지 확인
        const district = region.districts[districtCode];
        if (district && district.dongs) {
          const allDongsChecked = district.dongs.every((dongName, index) => {
            const dongCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-dong="${index}"][data-type="${field}"]`);
            return dongCheckbox ? dongCheckbox.checked : false;
          });
          
          if (allDongsChecked) {
            const districtCheckbox = document.querySelector(`input[data-district="${districtCode}"][data-type="${field}"]:not([data-dong])`);
            if (districtCheckbox) {
              districtCheckbox.checked = true;
            }
            // 구/군 데이터도 체크로 반영
            if (region && region.districts && region.districts[districtCode]) {
              region.districts[districtCode][field] = true;
            }
            console.log(`Checked district ${districtCode} ${field} - all dongs checked`);
          }
        }
      }
      
      // 시 레벨 체크박스와 동기화 (동 변경에 대해서도 시 상태 갱신)
      syncRegionCheckbox(regionCode, field);
    });
  });
}

// 시 레벨 체크박스와 구/군 레벨 체크박스 동기화
function syncRegionCheckbox(regionCode, field) {
  const region = regionsData.regions[regionCode];
  if (!region || !region.districts) return;
  
  // 모든 구/군의 해당 필드 상태 확인
  const districtValues = Object.values(region.districts).map(district => {
    return district[field] !== undefined ? district[field] : false;
  });
  
  // 모든 구/군이 체크되어 있으면 시 레벨도 체크, 하나라도 해제되어 있으면 시 레벨도 해제
  const allChecked = districtValues.every(value => value === true);
  const regionCheckbox = document.querySelector(`input[data-region="${regionCode}"][data-type="${field}"]`);
  
  if (regionCheckbox && regionCheckbox.checked !== allChecked) {
    regionCheckbox.checked = allChecked;
    console.log(`Synced region ${regionCode} ${field} to ${allChecked} based on districts`);
  }
}

function saveDistricts() {
  if (!currentEditingRegion) return;
  
  const region = regionsData.regions[currentEditingRegion];
  if (!region) return;
  
  // 전체 템플릿 적용
  const templateRegulated = $('#districtTemplateRegulated').checked;
  const templateLandPermit = $('#districtTemplateLandPermit').checked;
  
  // 각 구/군 설정 수집
  $$(`[data-district]`).forEach(input => {
    const districtCode = input.dataset.district;
    const dongCode = input.dataset.dong;
    const type = input.dataset.type;
    
    if (!region.districts[districtCode]) {
      region.districts[districtCode] = {};
    }
    
    // 동 단위 설정인 경우
    if (dongCode) {
      if (!region.districts[districtCode].dongs) {
        region.districts[districtCode].dongs = {};
      }
      if (!region.districts[districtCode].dongs[dongCode]) {
        region.districts[districtCode].dongs[dongCode] = {};
      }
      
      if (type === 'regulated' || type === 'land_permit') {
        region.districts[districtCode].dongs[dongCode][type] = input.checked;
      } else if (type === 'ltv_multiplier') {
        region.districts[districtCode].dongs[dongCode][type] = parseFloat(input.value);
      } else if (type === 'notes') {
        region.districts[districtCode].dongs[dongCode][type] = input.value;
      }
    } else {
      // 구/군 단위 설정인 경우
      if (type === 'regulated' || type === 'land_permit') {
        region.districts[districtCode][type] = input.checked;
      } else if (type === 'ltv_multiplier') {
        region.districts[districtCode][type] = parseFloat(input.value);
      } else if (type === 'notes') {
        region.districts[districtCode][type] = input.value;
      }
    }
  });
  
  // 전체 템플릿이 체크된 경우 모든 구/군에 적용
  if (templateRegulated || templateLandPermit) {
    Object.keys(region.districts).forEach(districtCode => {
      if (templateRegulated) {
        region.districts[districtCode].regulated = true;
      }
      if (templateLandPermit) {
        region.districts[districtCode].land_permit = true;
      }
    });
  }
  
  closeDistrictModal();
  alert('구/군 설정이 저장되었습니다.');
}

function closeDistrictModal() {
  $('#districtModal').classList.add('hidden');
  currentEditingRegion = null;
}

// 시/군 설정 모달 관련 함수들 (구/군과 유사)
function openCityModal(regionCode) {
  currentEditingRegion = regionCode;
  const region = regionsData.regions[regionCode];
  
  if (!region) {
    alert('지역 정보를 찾을 수 없습니다.');
    return;
  }
  
  $('#cityRegionName').textContent = region.name;
  $('#cityModalTitle').textContent = `${region.name} 시/군 설정`;
  
  // 전체 템플릿 설정
  $('#cityTemplateRegulated').checked = region.regulated || false;
  $('#cityTemplateLandPermit').checked = region.land_permit || false;
  
  // 시/군 목록 생성
  loadCityList(regionCode);
  
  $('#cityModal').classList.remove('hidden');
}

function loadCityList(regionCode) {
  const region = regionsData.regions[regionCode];
  const container = $('#cityList');
  container.innerHTML = '';
  
  if (!region.districts) {
    container.innerHTML = '<p class="muted">시/군 정보가 없습니다.</p>';
    return;
  }
  
  Object.entries(region.districts).forEach(([cityCode, cityData]) => {
    const item = document.createElement('div');
    item.className = 'city-item';
    item.innerHTML = `
      <h5>${cityData.name}</h5>
      <div class="city-controls">
        <label>
          <input type="checkbox" data-city="${cityCode}" data-type="regulated" ${cityData.regulated ? 'checked' : ''} />
          규제지역
        </label>
        <label>
          <input type="checkbox" data-city="${cityCode}" data-type="land_permit" ${cityData.land_permit ? 'checked' : ''} />
          토지거래허가구역
        </label>
        <label>
          LTV 배수: <input type="number" step="0.1" min="0" max="1" data-city="${cityCode}" data-type="ltv_multiplier" value="${cityData.ltv_multiplier || 0.5}" />
        </label>
      </div>
      <div class="city-notes">
        <textarea data-city="${cityCode}" data-type="notes" placeholder="특이사항 입력...">${cityData.notes || ''}</textarea>
      </div>
    `;
    container.appendChild(item);
  });
}

function saveCities() {
  if (!currentEditingRegion) return;
  
  const region = regionsData.regions[currentEditingRegion];
  if (!region) return;
  
  // 전체 템플릿 적용
  const templateRegulated = $('#cityTemplateRegulated').checked;
  const templateLandPermit = $('#cityTemplateLandPermit').checked;
  
  // 각 시/군 설정 수집
  $$(`[data-city]`).forEach(input => {
    const cityCode = input.dataset.city;
    const type = input.dataset.type;
    
    if (!region.districts[cityCode]) {
      region.districts[cityCode] = {};
    }
    
    if (type === 'regulated' || type === 'land_permit') {
      region.districts[cityCode][type] = input.checked;
    } else if (type === 'ltv_multiplier') {
      region.districts[cityCode][type] = parseFloat(input.value);
    } else if (type === 'notes') {
      region.districts[cityCode][type] = input.value;
    }
  });
  
  // 전체 템플릿이 체크된 경우 모든 시/군에 적용
  if (templateRegulated || templateLandPermit) {
    Object.keys(region.districts).forEach(cityCode => {
      if (templateRegulated) {
        region.districts[cityCode].regulated = true;
      }
      if (templateLandPermit) {
        region.districts[cityCode].land_permit = true;
      }
    });
  }
  
  closeCityModal();
  alert('시/군 설정이 저장되었습니다.');
}

function closeCityModal() {
  $('#cityModal').classList.add('hidden');
  currentEditingRegion = null;
}

// 구 설정 변경 시 모든 동에 적용
function handleDistrictRegulatedChange(districtCheckbox) {
  const districtCode = districtCheckbox.dataset.district;
  const isChecked = districtCheckbox.checked;
  
  // 해당 구의 모든 동에 동일한 설정 적용
  $$(`[data-district="${districtCode}"][data-dong][data-type="regulated"]`).forEach(dongCheckbox => {
    dongCheckbox.checked = isChecked;
  });
}

// 동 설정 변경 시 구 설정도 함께 해제
function handleDongRegulatedChange(dongCheckbox) {
  const districtCode = dongCheckbox.dataset.district;
  const isChecked = dongCheckbox.checked;
  
  // 동을 체크 해제하면 구 설정도 해제
  if (!isChecked) {
    const districtCheckbox = $(`[data-district="${districtCode}"][data-type="regulated"]:not([data-dong])`);
    if (districtCheckbox) {
      districtCheckbox.checked = false;
    }
  }
}

// 구 토지거래허가구역 설정 변경 시 모든 동에 적용
function handleDistrictLandPermitChange(districtCheckbox) {
  const districtCode = districtCheckbox.dataset.district;
  const isChecked = districtCheckbox.checked;
  
  // 해당 구의 모든 동에 동일한 설정 적용
  $$(`[data-district="${districtCode}"][data-dong][data-type="land_permit"]`).forEach(dongCheckbox => {
    dongCheckbox.checked = isChecked;
  });
}

// 동 토지거래허가구역 설정 변경 시 구 설정도 함께 해제
function handleDongLandPermitChange(dongCheckbox) {
  const districtCode = dongCheckbox.dataset.district;
  const isChecked = dongCheckbox.checked;
  
  // 동을 체크 해제하면 구 설정도 해제
  if (!isChecked) {
    const districtCheckbox = $(`[data-district="${districtCode}"][data-type="land_permit"]:not([data-dong])`);
    if (districtCheckbox) {
      districtCheckbox.checked = false;
    }
  }
}

function loadInitialData() {
  loadBanks();
  loadRules();
  loadRegions();
}

// 금리 규칙 로드/저장/추가/실행
async function loadRates(){
  try {
    const qDate = $('#rate-date')?.value || '';
    const endpoint = qDate ? `/api/admin/rates?date=${encodeURIComponent(qDate)}` : '/api/admin/rates';
    const data = await apiCall(endpoint);
    const today = data.today || {};
    if ($('#rate-date') && !$('#rate-date').value) {
      // 기본값: 오늘 날짜
      $('#rate-date').value = (today.date || new Date().toISOString().slice(0,10));
    }
    // 평가기관별 금융채
    const bonds = today.bonds || {};
    $('#bond-nice-5y').value = bonds.nice?.y5 ?? '';
    $('#bond-korea-5y').value = bonds.korea?.y5 ?? '';
    $('#bond-kis-5y').value = bonds.kis?.y5 ?? '';
    $('#bond-fnp-5y').value = bonds.fnp?.y5 ?? '';
    $('#bond-nice-2y').value = bonds.nice?.y2 ?? '';
    $('#bond-korea-2y').value = bonds.korea?.y2 ?? '';
    $('#bond-kis-2y').value = bonds.kis?.y2 ?? '';
    $('#bond-fnp-2y').value = bonds.fnp?.y2 ?? '';
    $('#bond-nice-1y').value = bonds.nice?.y1 ?? '';
    $('#bond-korea-1y').value = bonds.korea?.y1 ?? '';
    $('#bond-kis-1y').value = bonds.kis?.y1 ?? '';
    $('#bond-fnp-1y').value = bonds.fnp?.y1 ?? '';
    $('#bond-nice-6m').value = bonds.nice?.m6 ?? '';
    $('#bond-korea-6m').value = bonds.korea?.m6 ?? '';
    $('#bond-kis-6m').value = bonds.kis?.m6 ?? '';
    $('#bond-fnp-6m').value = bonds.fnp?.m6 ?? '';

    // 코픽스(월별)
    const cofix = today.cofix || {};
    if ($('#cofix-date') && !$('#cofix-date').value) {
      $('#cofix-date').value = cofix.date || today.date || new Date().toISOString().slice(0,10);
    }
    $('#rate-cofix-new-balance').value = cofix.new_balance ?? '';
    $('#rate-cofix-new').value = cofix.new ?? '';
    $('#rate-cofix-balance').value = cofix.balance ?? '';

    const rules = data.bank_rules || [];
    renderBankRateRules(rules);
  } catch (e) {
    console.error('loadRates failed', e);
  }
}

function renderBankRateRules(rules){
  const container = $('#bankRateRules');
  if (!container) return;
  container.innerHTML = '';
  (rules||[]).forEach((r, idx) => {
    const div = document.createElement('div');
    div.className = 'rule-item';
    div.innerHTML = `
      <label style="min-width:90px;">${r.bank_code || '은행'}</label>
      <select data-idx="${idx}" class="rate-rule-method">
        <option value="prev_day" ${r.method==='prev_day'?'selected':''}>전일 금리 적용</option>
        <option value="avg_3biz" ${r.method==='avg_3biz'?'selected':''}>3영업일 평균</option>
        <option value="avg_5biz" ${r.method==='avg_5biz'?'selected':''}>5영업일 평균</option>
        <option value="posted" ${r.method==='posted'?'selected':''}>고시금리(수동)</option>
      </select>
      <input type="text" placeholder="은행코드" class="rate-rule-bank" value="${r.bank_code||''}" />
    `;
    container.appendChild(div);
  });
}

function collectBankRateRules(){
  const rules = [];
  const nodes = document.querySelectorAll('#bankRateRules .rule-item');
  nodes.forEach(node => {
    const bank = node.querySelector('.rate-rule-bank')?.value.trim() || '';
    const method = node.querySelector('.rate-rule-method')?.value || 'prev_day';
    if (bank) rules.push({ bank_code: bank, method });
  });
  return rules;
}

function addBankRateRule(){
  const cur = collectBankRateRules();
  cur.push({ bank_code: '', method: 'prev_day' });
  renderBankRateRules(cur);
}

async function saveRates(){
  const payload = {
    today: {
      date: $('#rate-date').value || new Date().toISOString().slice(0,10),
      bonds: {
        nice: {
          y5: num($('#bond-nice-5y').value), y2: num($('#bond-nice-2y').value), y1: num($('#bond-nice-1y').value), m6: num($('#bond-nice-6m').value)
        },
        korea: {
          y5: num($('#bond-korea-5y').value), y2: num($('#bond-korea-2y').value), y1: num($('#bond-korea-1y').value), m6: num($('#bond-korea-6m').value)
        },
        kis: {
          y5: num($('#bond-kis-5y').value), y2: num($('#bond-kis-2y').value), y1: num($('#bond-kis-1y').value), m6: num($('#bond-kis-6m').value)
        },
        fnp: {
          y5: num($('#bond-fnp-5y').value), y2: num($('#bond-fnp-2y').value), y1: num($('#bond-fnp-1y').value), m6: num($('#bond-fnp-6m').value)
        }
      },
      cofix: {
        date: $('#cofix-date').value || (new Date().toISOString().slice(0,10)),
        new_balance: num($('#rate-cofix-new-balance').value),
        new: num($('#rate-cofix-new').value),
        balance: num($('#rate-cofix-balance').value)
      }
    },
    bank_rules: collectBankRateRules()
  };
  try {
    await apiCall('/api/admin/rates', { method: 'POST', body: JSON.stringify(payload) });
    alert('금리/규칙이 저장되었습니다.');
  } catch (e) {
    alert('저장 실패');
  }
}

function num(v){ const n = parseFloat(v); return Number.isFinite(n) ? n : null; }

async function recordExecutionRate(){
  const bank_code = $('#exec-bank-code').value.trim();
  const product = $('#exec-product').value.trim();
  const rate = parseFloat($('#exec-rate').value);
  if (!bank_code || !product || !Number.isFinite(rate)) return alert('필수 항목을 확인하세요');
  try {
    await apiCall('/api/admin/rates/execute', { method: 'POST', body: JSON.stringify({ bank_code, product, rate }) });
    alert('오늘 실행 금리를 저장했습니다');
  } catch (e) {
    alert('저장 실패');
  }
}

// 사용자 입력 조회 및 렌더링
async function loadUserSubmissions(){
  try {
    const data = await apiCall('/api/admin/user-submissions');
    const items = data.items || [];
    $('#submissionCount').textContent = items.length;
    const container = $('#userSubmissions');
    if (!container) return;
    container.innerHTML = '';
    items.slice(0, 20).forEach(rec => {
      const div = document.createElement('div');
      div.className = 'change-item';
      const ts = new Date(rec.timestamp||Date.now()).toLocaleString('ko-KR');
      const payload = JSON.stringify(rec.payload||{}, null, 0).slice(0, 200);
      div.innerHTML = `<span class="change-time">${ts}</span><span class="change-action">${payload}</span>`;
      container.appendChild(div);
    });
  } catch (e) {
    console.error('Failed to load user submissions', e);
  }
}

// DOM 로드 완료 확인
document.addEventListener('DOMContentLoaded', function() {
  console.log('DOM loaded, initializing admin interface');
  initializeAdmin();
});

function initializeAdmin() {
  console.log('Initializing admin interface...');
  
  // 현재 관리자 상태 확인
  const savedAdmin = adminSession.get();
  if (savedAdmin && savedAdmin.isAdmin) {
    console.log('Found saved admin session');
    currentAdmin = savedAdmin;
    showAdminInterface();
  } else {
    console.log('No saved admin session, showing login form');
    showLoginForm();
  }
  
  bindEvents();
}

// 고객 관리 기능
let customersData = [];

// 고객 목록 로드
async function loadCustomers() {
  try {
    const data = await apiCall('/api/admin/customers');
    customersData = data.customers || [];
    renderCustomers();
    updateCustomerStats();
  } catch (error) {
    console.error('Failed to load customers:', error);
    alert('고객 목록을 불러오는데 실패했습니다.');
  }
}

// 고객 목록 렌더링
function renderCustomers() {
  const tbody = $('#customersTableBody');
  if (!tbody) return;
  
  tbody.innerHTML = '';
  
  customersData.forEach(customer => {
    const row = createCustomerRow(customer);
    tbody.appendChild(row);
  });
}

// 고객 테이블 행 생성
function createCustomerRow(customer) {
  const row = document.createElement('tr');
  
  const statusClass = customer.status || 'pending';
  const statusText = getStatusText(statusClass);
  
  row.innerHTML = `
    <td><a href="#" class="customer-name-link" data-customer-id="${customer.id}">${customer.name || '이름 없음'}</a></td>
    <td>${customer.phone || '-'}</td>
    <td><span class="customer-status ${statusClass}">${statusText}</span></td>
    <td>${formatAmount(customer.loanAmount)}</td>
    <td>${customer.loanDate || customer.applicationDate || '-'}</td>
    <td>${customer.loanRate ? customer.loanRate + '%' : '-'}</td>
    <td>${customer.loanPeriod ? customer.loanPeriod + '년' : '-'}</td>
    <td>${getProductText(customer.loanProduct)}</td>
    <td>
      <button class="edit-customer-btn" data-customer-id="${customer.id}">편집</button>
    </td>
  `;
  
  return row;
}

// 상태 텍스트 변환
function getStatusText(status) {
  const statusMap = {
    'active': '활성',
    'pending': '심사중',
    'completed': '완료',
    'rejected': '거절'
  };
  return statusMap[status] || '알 수 없음';
}

// 상품 텍스트 변환
function getProductText(product) {
  const productMap = {
    'mortgage': '주택담보대출',
    'jeonse': '전세대출',
    'refinance': '대환대출',
    'business': '사업자대출'
  };
  return productMap[product] || product || '-';
}

// 금액 포맷팅
function formatAmount(amount) {
  if (!amount) return '-';
  const num = parseInt(amount);
  if (num >= 10000) {
    return Math.floor(num / 10000) + '억 ' + (num % 10000) + '만원';
  }
  return num + '만원';
}

// 고객 통계 업데이트
function updateCustomerStats() {
  const totalCustomers = customersData.length;
  const activeLoans = customersData.filter(c => c.status === 'active').length;
  const pendingLoans = customersData.filter(c => c.status === 'pending').length;
  const totalLoanAmount = customersData.reduce((sum, c) => sum + (parseInt(c.loanAmount) || 0), 0);
  
  $('#totalCustomers').textContent = totalCustomers;
  $('#activeLoans').textContent = activeLoans;
  $('#pendingLoans').textContent = pendingLoans;
  $('#totalLoanAmount').textContent = formatAmount(totalLoanAmount);
}

// 고객 상세 정보 로드 (새 창으로 열기)
async function loadCustomerDetail(customerId) {
  try {
    const customer = await apiCall(`/api/admin/customers/${customerId}`);
    openCustomerDetailWindow(customer);
  } catch (error) {
    console.error('Failed to load customer detail:', error);
    alert('고객 정보를 불러오는데 실패했습니다.');
  }
}

// 고객 상세 정보를 새 창으로 열기
function openCustomerDetailWindow(customer) {
  const detailWindow = window.open('', '_blank', 'width=1000,height=800,scrollbars=yes,resizable=yes');
  
  if (!detailWindow) {
    alert('팝업이 차단되었습니다. 팝업 차단을 해제하고 다시 시도해주세요.');
    return;
  }
  
  detailWindow.document.write(`
    <!DOCTYPE html>
    <html lang="ko">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>고객 상세 정보 - ${customer.name || '이름 없음'}</title>
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          margin: 0;
          padding: 20px;
          background: #f8f9fa;
          line-height: 1.6;
        }
        .container {
          max-width: 900px;
          margin: 0 auto;
          background: white;
          border-radius: 8px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
          overflow: hidden;
        }
        .header {
          background: #007bff;
          color: white;
          padding: 20px;
          text-align: center;
        }
        .header h1 {
          margin: 0;
          font-size: 1.5rem;
        }
        .content {
          padding: 30px;
        }
        .detail-section {
          margin-bottom: 30px;
          padding-bottom: 20px;
          border-bottom: 1px solid #eee;
        }
        .detail-section:last-child {
          border-bottom: none;
        }
        .detail-section h3 {
          color: #007bff;
          margin: 0 0 15px 0;
          padding-bottom: 8px;
          border-bottom: 2px solid #007bff;
        }
        .detail-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
          gap: 15px;
        }
        .detail-item {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .detail-item label {
          font-weight: 600;
          color: #666;
          font-size: 0.9rem;
        }
        .detail-item span {
          color: #333;
          font-size: 1rem;
        }
        .status-badge {
          padding: 4px 12px;
          border-radius: 12px;
          font-size: 0.8rem;
          font-weight: 500;
          display: inline-block;
        }
        .status-active { background: #d4edda; color: #155724; }
        .status-pending { background: #fff3cd; color: #856404; }
        .status-completed { background: #d1ecf1; color: #0c5460; }
        .status-rejected { background: #f8d7da; color: #721c24; }
        .actions {
          text-align: center;
          margin-top: 30px;
          padding-top: 20px;
          border-top: 1px solid #eee;
        }
        .btn {
          padding: 10px 20px;
          margin: 0 5px;
          border: none;
          border-radius: 4px;
          cursor: pointer;
          font-size: 0.9rem;
          text-decoration: none;
          display: inline-block;
        }
        .btn-primary { background: #007bff; color: white; }
        .btn-secondary { background: #6c757d; color: white; }
        .btn:hover { opacity: 0.9; }
        .memo-content {
          background: #f8f9fa;
          padding: 15px;
          border-radius: 4px;
          border-left: 4px solid #007bff;
        }
        .memo-content p {
          margin: 0;
          color: #666;
        }
        @media print {
          body { background: white; }
          .container { box-shadow: none; }
          .actions { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>고객 상세 정보</h1>
        </div>
        <div class="content">
          <div class="detail-section">
            <h3>기본 정보</h3>
            <div class="detail-grid">
              <div class="detail-item">
                <label>고객명</label>
                <span>${customer.name || '-'}</span>
              </div>
              <div class="detail-item">
                <label>연락처</label>
                <span>${customer.phone || '-'}</span>
              </div>
              <div class="detail-item">
                <label>이메일</label>
                <span>${customer.email || '-'}</span>
              </div>
              <div class="detail-item">
                <label>주민등록번호</label>
                <span>${customer.ssn || '-'}</span>
              </div>
              <div class="detail-item">
                <label>주소</label>
                <span>${customer.address || '-'}</span>
              </div>
              <div class="detail-item">
                <label>직업</label>
                <span>${customer.job || '-'}</span>
              </div>
              <div class="detail-item">
                <label>소득</label>
                <span>${customer.income ? customer.income + '만원' : '-'}</span>
              </div>
              <div class="detail-item">
                <label>가입일</label>
                <span>${formatDate(customer.created_at)}</span>
              </div>
            </div>
          </div>

          <div class="detail-section">
            <h3>대출 정보</h3>
            <div class="detail-grid">
              <div class="detail-item">
                <label>대출금액</label>
                <span>${formatAmount(customer.loanAmount)}</span>
              </div>
              <div class="detail-item">
                <label>집행일</label>
                <span>${formatDate(customer.loanDate)}</span>
              </div>
              <div class="detail-item">
                <label>금리</label>
                <span>${customer.loanRate ? customer.loanRate + '%' : '-'}</span>
              </div>
              <div class="detail-item">
                <label>대출기간</label>
                <span>${customer.loanPeriod ? customer.loanPeriod + '년' : '-'}</span>
              </div>
              <div class="detail-item">
                <label>상환방식</label>
                <span>${getRepaymentText(customer.repaymentType)}</span>
              </div>
              <div class="detail-item">
                <label>월상환액</label>
                <span>${customer.monthlyPayment ? customer.monthlyPayment + '원' : '-'}</span>
              </div>
              <div class="detail-item">
                <label>대출상품</label>
                <span>${getProductText(customer.loanProduct)}</span>
              </div>
              <div class="detail-item">
                <label>담보물</label>
                <span>${customer.collateral || '-'}</span>
              </div>
            </div>
          </div>

          <div class="detail-section">
            <h3>심사 정보</h3>
            <div class="detail-grid">
              <div class="detail-item">
                <label>신청일</label>
                <span>${formatDate(customer.applicationDate)}</span>
              </div>
              <div class="detail-item">
                <label>심사상태</label>
                <span class="status-badge status-${customer.status || 'pending'}">${getStatusText(customer.status)}</span>
              </div>
              <div class="detail-item">
                <label>심사자</label>
                <span>${customer.reviewer || '-'}</span>
              </div>
              <div class="detail-item">
                <label>승인일</label>
                <span>${formatDate(customer.approvalDate)}</span>
              </div>
              <div class="detail-item">
                <label>DTI 비율</label>
                <span>${customer.dtiRatio ? customer.dtiRatio + '%' : '-'}</span>
              </div>
              <div class="detail-item">
                <label>DSR 비율</label>
                <span>${customer.dsrRatio ? customer.dsrRatio + '%' : '-'}</span>
              </div>
              <div class="detail-item">
                <label>신용등급</label>
                <span>${customer.creditRating || '-'}</span>
              </div>
              <div class="detail-item">
                <label>담보평가액</label>
                <span>${formatAmount(customer.collateralValue)}</span>
              </div>
            </div>
          </div>

          <div class="detail-section">
            <h3>메모</h3>
            <div class="memo-content">
              <p>${customer.memo || '메모가 없습니다.'}</p>
            </div>
          </div>

          <div class="actions">
            <button class="btn btn-primary" onclick="window.print()">인쇄</button>
            <button class="btn btn-secondary" onclick="window.close()">닫기</button>
          </div>
        </div>
      </div>
    </body>
    </html>
  `);
  
  detailWindow.document.close();
}

// 고객 상세 모달 표시
function showCustomerDetailModal(customer) {
  const modal = $('#customerDetailModal');
  if (!modal) return;
  
  // 기본 정보
  $('#detailCustomerName').textContent = customer.name || '-';
  $('#detailCustomerPhone').textContent = customer.phone || '-';
  $('#detailCustomerEmail').textContent = customer.email || '-';
  $('#detailCustomerSsn').textContent = customer.ssn || '-';
  $('#detailCustomerAddress').textContent = customer.address || '-';
  $('#detailCustomerJob').textContent = customer.job || '-';
  $('#detailCustomerIncome').textContent = customer.income ? customer.income + '만원' : '-';
  $('#detailCustomerJoinDate').textContent = formatDate(customer.created_at);
  
  // 대출 정보
  $('#detailLoanAmount').textContent = formatAmount(customer.loanAmount);
  $('#detailLoanDate').textContent = formatDate(customer.loanDate);
  $('#detailLoanRate').textContent = customer.loanRate ? customer.loanRate + '%' : '-';
  $('#detailLoanPeriod').textContent = customer.loanPeriod ? customer.loanPeriod + '년' : '-';
  $('#detailRepaymentType').textContent = getRepaymentText(customer.repaymentType);
  $('#detailMonthlyPayment').textContent = customer.monthlyPayment ? customer.monthlyPayment + '원' : '-';
  $('#detailLoanProduct').textContent = getProductText(customer.loanProduct);
  $('#detailCollateral').textContent = customer.collateral || '-';
  
  // 심사 정보
  $('#detailApplicationDate').textContent = formatDate(customer.applicationDate);
  $('#detailReviewStatus').textContent = getStatusText(customer.status);
  $('#detailReviewer').textContent = customer.reviewer || '-';
  $('#detailApprovalDate').textContent = formatDate(customer.approvalDate);
  $('#detailDtiRatio').textContent = customer.dtiRatio ? customer.dtiRatio + '%' : '-';
  $('#detailDsrRatio').textContent = customer.dsrRatio ? customer.dsrRatio + '%' : '-';
  $('#detailCreditRating').textContent = customer.creditRating || '-';
  $('#detailCollateralValue').textContent = formatAmount(customer.collateralValue);
  
  // 메모
  $('#customerMemo').innerHTML = customer.memo ? `<p>${customer.memo}</p>` : '<p>메모가 없습니다.</p>';
  
  modal.classList.remove('hidden');
}

// 상환방식 텍스트 변환
function getRepaymentText(type) {
  const typeMap = {
    'equal': '원리금균등',
    'principal': '원금균등',
    'interest': '원금만기일시'
  };
  return typeMap[type] || type || '-';
}

// 날짜 포맷팅
function formatDate(dateString) {
  if (!dateString) return '-';
  try {
    return new Date(dateString).toLocaleDateString('ko-KR');
  } catch {
    return dateString;
  }
}

// 고객 추가/편집 모달 표시
function showCustomerModal(customer = null) {
  const modal = $('#customerModal');
  const title = $('#customerModalTitle');
  const form = $('#customerForm');
  
  if (!modal) return;
  
  if (customer) {
    title.textContent = '고객 정보 편집';
    // 폼 필드 채우기
    $('#customerName').value = customer.name || '';
    $('#customerPhone').value = customer.phone || '';
    $('#customerEmail').value = customer.email || '';
    $('#customerSsn').value = customer.ssn || '';
    $('#customerAddress').value = customer.address || '';
    $('#customerJob').value = customer.job || '';
    $('#customerIncome').value = customer.income || '';
    $('#loanAmount').value = customer.loanAmount || '';
    $('#loanProduct').value = customer.loanProduct || '';
    $('#loanPeriod').value = customer.loanPeriod || '';
    $('#repaymentType').value = customer.repaymentType || '';
    
    // 고객 ID 저장
    form.dataset.customerId = customer.id;
  } else {
    title.textContent = '새 고객 추가';
    form.reset();
    delete form.dataset.customerId;
  }
  
  modal.classList.remove('hidden');
}

// 고객 저장
async function saveCustomer() {
  const form = $('#customerForm');
  const customerId = form.dataset.customerId;
  
  const customerData = {
    name: $('#customerName').value.trim(),
    phone: $('#customerPhone').value.trim(),
    email: $('#customerEmail').value.trim(),
    ssn: $('#customerSsn').value.trim(),
    address: $('#customerAddress').value.trim(),
    job: $('#customerJob').value.trim(),
    income: $('#customerIncome').value.trim(),
    loanAmount: $('#loanAmount').value.trim(),
    loanProduct: $('#loanProduct').value,
    loanPeriod: $('#loanPeriod').value,
    repaymentType: $('#repaymentType').value,
    status: 'pending'
  };
  
  if (!customerData.name || !customerData.phone) {
    alert('고객명과 연락처는 필수 항목입니다.');
    return;
  }
  
  if (customerId) {
    customerData.id = customerId;
  }
  
  try {
    await apiCall('/api/admin/customers', {
      method: 'POST',
      body: JSON.stringify(customerData)
    });
    
    alert('고객 정보가 저장되었습니다.');
    $('#customerModal').classList.add('hidden');
    loadCustomers();
  } catch (error) {
    console.error('Failed to save customer:', error);
    alert('고객 정보 저장에 실패했습니다.');
  }
}

// 고객 검색
function searchCustomers() {
  const searchTerm = $('#customerSearch').value.toLowerCase();
  const filterValue = $('#customerFilter').value;
  
  const filteredCustomers = customersData.filter(customer => {
    const matchesSearch = !searchTerm || 
      customer.name.toLowerCase().includes(searchTerm) ||
      customer.phone.includes(searchTerm);
    
    const matchesFilter = filterValue === 'all' || customer.status === filterValue;
    
    return matchesSearch && matchesFilter;
  });
  
  renderFilteredCustomers(filteredCustomers);
}

// 필터된 고객 목록 렌더링
function renderFilteredCustomers(customers) {
  const tbody = $('#customersTableBody');
  if (!tbody) return;
  
  tbody.innerHTML = '';
  
  customers.forEach(customer => {
    const row = createCustomerRow(customer);
    tbody.appendChild(row);
  });
}

// 고객 편집 (상세 모달에서)
function editCustomerFromDetail() {
  const modal = $('#customerDetailModal');
  if (!modal) return;
  
  // 현재 표시된 고객 정보를 가져와서 편집 모달 열기
  const customerName = $('#detailCustomerName').textContent;
  const customer = customersData.find(c => c.name === customerName);
  
  if (customer) {
    $('#customerDetailModal').classList.add('hidden');
    showCustomerModal(customer);
  }
}

// 고객 정보 인쇄
function printCustomerInfo() {
  window.print();
}

// 사용자 현황 데이터 로드
async function loadUsersData() {
  try {
    const response = await apiCall('/api/admin/all-users');
    const data = await response.json();
    
    if (data.users) {
      renderUsersTable(data.users);
      updateUsersSummary(data.users);
    }
  } catch (error) {
    console.error('사용자 데이터 로드 실패:', error);
    showError('사용자 데이터를 불러오는데 실패했습니다.');
  }
}

// 사용자 테이블 렌더링
function renderUsersTable(users) {
  const container = $('#usersTable');
  
  if (!users || users.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="icon">👥</div>
        <p>등록된 사용자가 없습니다.</p>
      </div>
    `;
    return;
  }
  
  const table = document.createElement('table');
  table.innerHTML = `
    <thead>
      <tr>
        <th>사용자 ID</th>
        <th>이름</th>
        <th>연락처</th>
        <th>이메일</th>
        <th>근무형태</th>
        <th>연소득</th>
        <th>부동산 수</th>
        <th>대출 수</th>
        <th>최근 업데이트</th>
        <th>작업</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  
  const tbody = table.querySelector('tbody');
  users.forEach(user => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${user.userId || ''}</td>
      <td>${user.name || '미입력'}</td>
      <td>${user.phone || '미입력'}</td>
      <td>${user.email || '미입력'}</td>
      <td>${getJobTypeText(user.profile?.jobType)}</td>
      <td>${user.profile?.income ? `${user.profile.income.toLocaleString()}원` : '미입력'}</td>
      <td>${user.properties?.length || 0}</td>
      <td>${user.loans?.length || 0}</td>
      <td>${user.lastUpdated ? new Date(user.lastUpdated).toLocaleDateString() : '-'}</td>
      <td>
        <button class="action-btn" onclick="viewUserDetail('${user.userId}')">상세보기</button>
      </td>
    `;
    tbody.appendChild(row);
  });
  
  container.innerHTML = '';
  container.appendChild(table);
}

// 사용자 요약 정보 업데이트
function updateUsersSummary(users) {
  const totalUsers = users.length;
  const usersWithProperties = users.filter(user => user.properties && user.properties.length > 0).length;
  const usersWithLoans = users.filter(user => user.loans && user.loans.length > 0).length;
  
  $('#totalUsers').textContent = totalUsers;
  $('#usersWithProperties').textContent = usersWithProperties;
  $('#usersWithLoans').textContent = usersWithLoans;
}

// 사용자 수만 로드 (대시보드용)
async function loadUsersCount() {
  try {
    const response = await apiCall('/api/admin/all-users');
    const data = await response.json();
    
    if (data.users) {
      $('#userCount').textContent = data.users.length;
    }
  } catch (error) {
    console.error('사용자 수 로드 실패:', error);
  }
}

// 사용자 상세보기
function viewUserDetail(userId) {
  // 사용자 상세 정보를 모달로 표시하는 기능
  alert(`사용자 ${userId}의 상세 정보를 표시합니다. (추후 구현)`);
}

// 사용자 데이터 내보내기
function exportUsersData() {
  alert('사용자 데이터 내보내기 기능은 추후 구현 예정입니다.');
}

// 근무형태 텍스트 변환
function getJobTypeText(jobType) {
  const types = {
    'employee': '근로자',
    'business': '사업자',
    'freelancer': '프리랜서'
  };
  return types[jobType] || '미입력';
}

// DTI/DSR 설정 로드
async function loadDtiDsrSettings() {
  console.log('loadDtiDsrSettings 함수 호출됨');
  
  // 즉시 기본값 설정 (API 호출 전에)
  console.log('기본값 즉시 설정 시작');
  
  const elements = {
    defaultDtiCap: $('#defaultDtiCap'),
    defaultDsrCap: $('#defaultDsrCap'),
    defaultLtvCap: $('#defaultLtvCap'),
    
    // 규제지역 은행권
    regulatedBankDtiApplies: $('#regulatedBankDtiApplies'),
    regulatedBankDtiCap: $('#regulatedBankDtiCap'),
    regulatedBankDsrCap: $('#regulatedBankDsrCap'),
    regulatedBankLtvPurchase: $('#regulatedBankLtvPurchase'),
    regulatedBankLtvLiving: $('#regulatedBankLtvLiving'),
    
    // 규제지역 비은행권
    regulatedNonBankDtiApplies: $('#regulatedNonBankDtiApplies'),
    regulatedNonBankDtiCap: $('#regulatedNonBankDtiCap'),
    regulatedNonBankDsrCap: $('#regulatedNonBankDsrCap'),
    regulatedNonBankLtvPurchase: $('#regulatedNonBankLtvPurchase'),
    regulatedNonBankLtvLiving: $('#regulatedNonBankLtvLiving'),
    
    // 비규제지역 은행권
    nonRegulatedBankDtiApplies: $('#nonRegulatedBankDtiApplies'),
    nonRegulatedBankDtiCap: $('#nonRegulatedBankDtiCap'),
    nonRegulatedBankDsrCap: $('#nonRegulatedBankDsrCap'),
    nonRegulatedBankLtvPurchase: $('#nonRegulatedBankLtvPurchase'),
    nonRegulatedBankLtvLiving: $('#nonRegulatedBankLtvLiving'),
    
    // 비규제지역 비은행권
    nonRegulatedNonBankDtiApplies: $('#nonRegulatedNonBankDtiApplies'),
    nonRegulatedNonBankDtiCap: $('#nonRegulatedNonBankDtiCap'),
    nonRegulatedNonBankDsrCap: $('#nonRegulatedNonBankDsrCap'),
    nonRegulatedNonBankLtvPurchase: $('#nonRegulatedNonBankLtvPurchase'),
    nonRegulatedNonBankLtvLiving: $('#nonRegulatedNonBankLtvLiving'),
    
    regulatedAreaApplies: $('#regulatedAreaApplies'),
    nonRegulatedAreaApplies: $('#nonRegulatedAreaApplies'),
    exceptionConditions: $('#exceptionConditions')
  };
  
  console.log('HTML 요소 존재 확인:', Object.keys(elements).reduce((acc, key) => {
    acc[key] = !!elements[key];
    return acc;
  }, {}));
  
  // 기본값 설정
  if (elements.defaultDtiCap) elements.defaultDtiCap.value = 40;
  if (elements.defaultDsrCap) elements.defaultDsrCap.value = 40;
  if (elements.defaultLtvCap) elements.defaultLtvCap.value = 50;
  
  // 규제지역 은행권 기본값
  if (elements.regulatedBankDtiApplies) elements.regulatedBankDtiApplies.value = 'true';
  if (elements.regulatedBankDtiCap) elements.regulatedBankDtiCap.value = 40;
  if (elements.regulatedBankDsrCap) elements.regulatedBankDsrCap.value = 40;
  if (elements.regulatedBankLtvPurchase) elements.regulatedBankLtvPurchase.value = 40;
  if (elements.regulatedBankLtvLiving) elements.regulatedBankLtvLiving.value = 70;
  
  // 규제지역 비은행권 기본값
  if (elements.regulatedNonBankDtiApplies) elements.regulatedNonBankDtiApplies.value = 'true';
  if (elements.regulatedNonBankDtiCap) elements.regulatedNonBankDtiCap.value = 40;
  if (elements.regulatedNonBankDsrCap) elements.regulatedNonBankDsrCap.value = 50;
  if (elements.regulatedNonBankLtvPurchase) elements.regulatedNonBankLtvPurchase.value = 40;
  if (elements.regulatedNonBankLtvLiving) elements.regulatedNonBankLtvLiving.value = 70;
  
  // 비규제지역 은행권 기본값
  if (elements.nonRegulatedBankDtiApplies) elements.nonRegulatedBankDtiApplies.value = 'true';
  if (elements.nonRegulatedBankDtiCap) elements.nonRegulatedBankDtiCap.value = 40;
  if (elements.nonRegulatedBankDsrCap) elements.nonRegulatedBankDsrCap.value = 50;
  if (elements.nonRegulatedBankLtvPurchase) elements.nonRegulatedBankLtvPurchase.value = 70;
  if (elements.nonRegulatedBankLtvLiving) elements.nonRegulatedBankLtvLiving.value = 70;
  
  // 비규제지역 비은행권 기본값
  if (elements.nonRegulatedNonBankDtiApplies) elements.nonRegulatedNonBankDtiApplies.value = 'true';
  if (elements.nonRegulatedNonBankDtiCap) elements.nonRegulatedNonBankDtiCap.value = 40;
  if (elements.nonRegulatedNonBankDsrCap) elements.nonRegulatedNonBankDsrCap.value = 50;
  if (elements.nonRegulatedNonBankLtvPurchase) elements.nonRegulatedNonBankLtvPurchase.value = 70;
  if (elements.nonRegulatedNonBankLtvLiving) elements.nonRegulatedNonBankLtvLiving.value = 70;
  
  if (elements.regulatedAreaApplies) elements.regulatedAreaApplies.value = 'true';
  if (elements.nonRegulatedAreaApplies) elements.nonRegulatedAreaApplies.value = 'true';
  if (elements.exceptionConditions) elements.exceptionConditions.value = '';
  
  console.log('기본값 설정 완료');
  
  try {
    // 기존 설정 로드 (선택사항)
    const response = await apiCall('/api/admin/rules');
    const data = await response.json();
    
    // 서버 데이터로 덮어쓰기 (있는 경우)
    if (data?.caps) {
      if (elements.defaultDtiCap) elements.defaultDtiCap.value = (data.caps.dti || 0.4) * 100;
      if (elements.defaultDsrCap) elements.defaultDsrCap.value = (data.caps.dsr || 0.4) * 100;
      if (elements.defaultLtvCap) elements.defaultLtvCap.value = (data.caps.ltv || 0.5) * 100;
    }
    
    if (data?.bankCategories?.bank) {
      if (elements.bankDtiApplies) elements.bankDtiApplies.value = data.bankCategories.bank.dti_applies ? 'true' : 'false';
      if (elements.bankDtiCap) elements.bankDtiCap.value = (data.bankCategories.bank.dti_cap || 0.4) * 100;
      if (elements.bankDsrCap) elements.bankDsrCap.value = (data.bankCategories.bank.dsr_cap || 0.4) * 100;
      if (elements.bankLtvCap) elements.bankLtvCap.value = (data.bankCategories.bank.ltv_cap || 0.5) * 100;
    }
    
    if (data?.bankCategories?.nonBank) {
      if (elements.nonBankDtiApplies) elements.nonBankDtiApplies.value = data.bankCategories.nonBank.dti_applies ? 'true' : 'false';
      if (elements.nonBankDtiCap) elements.nonBankDtiCap.value = (data.bankCategories.nonBank.dti_cap || 0.4) * 100;
      if (elements.nonBankDsrCap) elements.nonBankDsrCap.value = (data.bankCategories.nonBank.dsr_cap || 0.5) * 100;
      if (elements.nonBankLtvCap) elements.nonBankLtvCap.value = (data.bankCategories.nonBank.ltv_cap || 0.5) * 100;
    }
    
    if (data?.applicationScope) {
      if (elements.regulatedAreaApplies) elements.regulatedAreaApplies.value = data.applicationScope.regulated_area ? 'true' : 'false';
      if (elements.nonRegulatedAreaApplies) elements.nonRegulatedAreaApplies.value = data.applicationScope.non_regulated_area ? 'true' : 'false';
    }
    
    if (data?.exceptions && elements.exceptionConditions) {
      elements.exceptionConditions.value = data.exceptions;
    }
    
  } catch (error) {
    console.error('서버 데이터 로드 실패, 기본값 사용:', error);
  }
  
  // 개별 금융기관 목록 로드
  await refreshCustomBanksList();
  
  // 미리보기 업데이트
  previewDtiDsrSettings();
  
  console.log('DTI/DSR/LTV 설정 로드 완료');
}

// DTI/DSR 설정 저장
async function saveDtiDsrSettings() {
  try {
    const settings = {
      caps: {
        dti: parseFloat($('#defaultDtiCap').value) / 100,
        dsr: parseFloat($('#defaultDsrCap').value) / 100,
        ltv: parseFloat($('#defaultLtvCap').value) / 100
      },
      regulatedArea: {
        bank: {
          dti_applies: $('#regulatedBankDtiApplies').value === 'true',
          dti_cap: parseFloat($('#regulatedBankDtiCap').value) / 100,
          dsr_cap: parseFloat($('#regulatedBankDsrCap').value) / 100,
          ltv_purchase: parseFloat($('#regulatedBankLtvPurchase').value) / 100,
          ltv_living: parseFloat($('#regulatedBankLtvLiving').value) / 100
        },
        nonBank: {
          dti_applies: $('#regulatedNonBankDtiApplies').value === 'true',
          dti_cap: parseFloat($('#regulatedNonBankDtiCap').value) / 100,
          dsr_cap: parseFloat($('#regulatedNonBankDsrCap').value) / 100,
          ltv_purchase: parseFloat($('#regulatedNonBankLtvPurchase').value) / 100,
          ltv_living: parseFloat($('#regulatedNonBankLtvLiving').value) / 100
        }
      },
      nonRegulatedArea: {
        bank: {
          dti_applies: $('#nonRegulatedBankDtiApplies').value === 'true',
          dti_cap: parseFloat($('#nonRegulatedBankDtiCap').value) / 100,
          dsr_cap: parseFloat($('#nonRegulatedBankDsrCap').value) / 100,
          ltv_purchase: parseFloat($('#nonRegulatedBankLtvPurchase').value) / 100,
          ltv_living: parseFloat($('#nonRegulatedBankLtvLiving').value) / 100
        },
        nonBank: {
          dti_applies: $('#nonRegulatedNonBankDtiApplies').value === 'true',
          dti_cap: parseFloat($('#nonRegulatedNonBankDtiCap').value) / 100,
          dsr_cap: parseFloat($('#nonRegulatedNonBankDsrCap').value) / 100,
          ltv_purchase: parseFloat($('#nonRegulatedNonBankLtvPurchase').value) / 100,
          ltv_living: parseFloat($('#nonRegulatedNonBankLtvLiving').value) / 100
        }
      },
      applicationScope: {
        regulated_area: $('#regulatedAreaApplies').value === 'true',
        non_regulated_area: $('#nonRegulatedAreaApplies').value === 'true'
      },
      exceptions: $('#exceptionConditions').value,
      updated_at: new Date().toISOString().split('T')[0]
    };
    
    await apiCall('/api/admin/rules', {
      method: 'POST',
      body: JSON.stringify(settings)
    });
    
    showSuccess('DTI/DSR/LTV 설정이 저장되었습니다.');
    
    // 변경 이력 기록
    await apiCall('/api/admin/changelog', {
      method: 'POST',
      body: JSON.stringify({
        action: 'DTI/DSR/LTV 설정 업데이트'
      })
    });
    
  } catch (error) {
    console.error('DTI/DSR 설정 저장 실패:', error);
    showError('DTI/DSR 설정 저장에 실패했습니다.');
  }
}

// DTI/DSR 설정 초기화
function resetDtiDsrSettings() {
  if (confirm('DTI/DSR/LTV 설정을 기본값으로 초기화하시겠습니까?')) {
    // 전체 기본값
    $('#defaultDtiCap').value = 40;
    $('#defaultDsrCap').value = 40;
    $('#defaultLtvCap').value = 50;
    
    // 규제지역 은행권
    $('#regulatedBankDtiApplies').value = 'true';
    $('#regulatedBankDtiCap').value = 40;
    $('#regulatedBankDsrCap').value = 40;
    $('#regulatedBankLtvPurchase').value = 40;
    $('#regulatedBankLtvLiving').value = 70;
    
    // 규제지역 비은행권
    $('#regulatedNonBankDtiApplies').value = 'true';
    $('#regulatedNonBankDtiCap').value = 40;
    $('#regulatedNonBankDsrCap').value = 50;
    $('#regulatedNonBankLtvPurchase').value = 40;
    $('#regulatedNonBankLtvLiving').value = 70;
    
    // 비규제지역 은행권
    $('#nonRegulatedBankDtiApplies').value = 'true';
    $('#nonRegulatedBankDtiCap').value = 40;
    $('#nonRegulatedBankDsrCap').value = 50;
    $('#nonRegulatedBankLtvPurchase').value = 70;
    $('#nonRegulatedBankLtvLiving').value = 70;
    
    // 비규제지역 비은행권
    $('#nonRegulatedNonBankDtiApplies').value = 'true';
    $('#nonRegulatedNonBankDtiCap').value = 40;
    $('#nonRegulatedNonBankDsrCap').value = 50;
    $('#nonRegulatedNonBankLtvPurchase').value = 70;
    $('#nonRegulatedNonBankLtvLiving').value = 70;
    
    $('#regulatedAreaApplies').value = 'true';
    $('#nonRegulatedAreaApplies').value = 'true';
    $('#exceptionConditions').value = '';
    
    previewDtiDsrSettings();
    showSuccess('설정이 기본값으로 초기화되었습니다.');
  }
}

// DTI/DSR 설정 미리보기
function previewDtiDsrSettings() {
  const container = $('#dtiDsrPreview');
  
  const preview = `
    <div class="preview-item">
      <span class="preview-label">기본 DTI 상한</span>
      <span class="preview-value">${$('#defaultDtiCap').value}%</span>
    </div>
    <div class="preview-item">
      <span class="preview-label">기본 DSR 상한</span>
      <span class="preview-value">${$('#defaultDsrCap').value}%</span>
    </div>
    <div class="preview-item">
      <span class="preview-label">기본 LTV 상한</span>
      <span class="preview-value">${$('#defaultLtvCap').value}%</span>
    </div>
    
    <div class="preview-section">
      <h4>🏛️ 규제지역 설정</h4>
      <div class="preview-item">
        <span class="preview-label">규제지역 은행권 DTI</span>
        <span class="preview-value">${$('#regulatedBankDtiApplies').value === 'true' ? $('#regulatedBankDtiCap').value + '%' : '미적용'}</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">규제지역 은행권 DSR</span>
        <span class="preview-value">${$('#regulatedBankDsrCap').value}%</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">규제지역 은행권 LTV 매매</span>
        <span class="preview-value">${$('#regulatedBankLtvPurchase').value}%</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">규제지역 은행권 LTV 비매매</span>
        <span class="preview-value">${$('#regulatedBankLtvLiving').value}%</span>
      </div>
      
      <div class="preview-item">
        <span class="preview-label">규제지역 비은행권 DTI</span>
        <span class="preview-value">${$('#regulatedNonBankDtiApplies').value === 'true' ? $('#regulatedNonBankDtiCap').value + '%' : '미적용'}</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">규제지역 비은행권 DSR</span>
        <span class="preview-value">${$('#regulatedNonBankDsrCap').value}%</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">규제지역 비은행권 LTV 매매</span>
        <span class="preview-value">${$('#regulatedNonBankLtvPurchase').value}%</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">규제지역 비은행권 LTV 비매매</span>
        <span class="preview-value">${$('#regulatedNonBankLtvLiving').value}%</span>
      </div>
    </div>
    
    <div class="preview-section">
      <h4>🏘️ 비규제지역 설정</h4>
      <div class="preview-item">
        <span class="preview-label">비규제지역 은행권 DTI</span>
        <span class="preview-value">${$('#nonRegulatedBankDtiApplies').value === 'true' ? $('#nonRegulatedBankDtiCap').value + '%' : '미적용'}</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">비규제지역 은행권 DSR</span>
        <span class="preview-value">${$('#nonRegulatedBankDsrCap').value}%</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">비규제지역 은행권 LTV 매매</span>
        <span class="preview-value">${$('#nonRegulatedBankLtvPurchase').value}%</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">비규제지역 은행권 LTV 비매매</span>
        <span class="preview-value">${$('#nonRegulatedBankLtvLiving').value}%</span>
      </div>
      
      <div class="preview-item">
        <span class="preview-label">비규제지역 비은행권 DTI</span>
        <span class="preview-value">${$('#nonRegulatedNonBankDtiApplies').value === 'true' ? $('#nonRegulatedNonBankDtiCap').value + '%' : '미적용'}</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">비규제지역 비은행권 DSR</span>
        <span class="preview-value">${$('#nonRegulatedNonBankDsrCap').value}%</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">비규제지역 비은행권 LTV 매매</span>
        <span class="preview-value">${$('#nonRegulatedNonBankLtvPurchase').value}%</span>
      </div>
      <div class="preview-item">
        <span class="preview-label">비규제지역 비은행권 LTV 비매매</span>
        <span class="preview-value">${$('#nonRegulatedNonBankLtvLiving').value}%</span>
      </div>
    </div>
    
    <div class="preview-item">
      <span class="preview-label">규제지역 적용</span>
      <span class="preview-value">${$('#regulatedAreaApplies').value === 'true' ? '적용' : '미적용'}</span>
    </div>
    <div class="preview-item">
      <span class="preview-label">비규제지역 적용</span>
      <span class="preview-value">${$('#nonRegulatedAreaApplies').value === 'true' ? '적용' : '미적용'}</span>
    </div>
  `;
  
  container.innerHTML = preview;
}

// 금융기관 추가 모달 표시
function showAddBankModal() {
  $('#addBankModal').classList.remove('hidden');
  // 기본값 설정
  $('#newBankName').value = '';
  $('#newBankCode').value = '';
  $('#newBankCategory').value = 'bank';
  $('#newBankDtiApplies').value = 'true';
  $('#newBankDtiCap').value = '40';
  $('#newBankDsrCap').value = '40';
  $('#newBankLtvCap').value = '50';
}

// 금융기관 추가 모달 숨기기
function hideAddBankModal() {
  $('#addBankModal').classList.add('hidden');
}

// 금융기관 유형 변경 시 설정 업데이트
function updateBankCategorySettings() {
  const category = $('#newBankCategory').value;
  if (category === 'bank') {
    $('#newBankDsrCap').value = '40';
  } else {
    $('#newBankDsrCap').value = '50';
  }
}

// 금융기관 추가 확인
async function confirmAddBank() {
  const bankName = $('#newBankName').value.trim();
  const bankCode = $('#newBankCode').value.trim();
  const bankCategory = $('#newBankCategory').value;
  
  if (!bankName) {
    alert('금융기관명을 입력해주세요.');
    return;
  }
  
  if (!bankCode) {
    alert('금융기관 코드를 선택해주세요.');
    return;
  }
  
  // 중복 확인
  if (banksData.find(bank => bank.code === bankCode)) {
    alert('이미 존재하는 금융기관 코드입니다.');
    return;
  }
  
  const newBank = {
    code: bankCode,
    name: bankName,
    category: bankCategory,
    dti_applies: $('#newBankDtiApplies').value === 'true',
    dti_cap: parseFloat($('#newBankDtiCap').value) / 100,
    dsr_cap: parseFloat($('#newBankDsrCap').value) / 100,
    ltv_cap: parseFloat($('#newBankLtvCap').value) / 100,
    custom: true,
    active: true,
    created_at: new Date().toISOString().split('T')[0],
    product_rules: {
      mortgage: {
        spread_bps: 80,
        supports: true
      },
      jeonse_hug: {
        supports: true
      },
      refinance: {
        supports: true
      }
    }
  };
  
  try {
    // 서버에 금융기관 추가
    const updatedBanks = [...banksData, newBank];
    await apiCall('/api/admin/banks', {
      method: 'POST',
      body: JSON.stringify({ banks: updatedBanks })
    });
    
    // 로컬 데이터 업데이트
    banksData = updatedBanks;
    
    // UI 업데이트
    refreshCustomBanksList();
    hideAddBankModal();
    
    // 성공 메시지
    showSuccess(`${bankName}이(가) 성공적으로 추가되었습니다.`);
    
    // 변경 이력 기록
    await apiCall('/api/admin/changelog', {
      method: 'POST',
      body: JSON.stringify({
        action: `새 금융기관 추가: ${bankName} (${bankCode})`
      })
    });
    
    // 폼 초기화
    $('#newBankName').value = '';
    $('#newBankCode').value = '';
    $('#newBankCategory').value = 'bank';
    $('#newBankDtiApplies').value = 'true';
    $('#newBankDtiCap').value = '40';
    $('#newBankDsrCap').value = '40';
    $('#newBankLtvCap').value = '50';
    
  } catch (error) {
    console.error('금융기관 추가 실패:', error);
    showError('금융기관 추가에 실패했습니다: ' + error.message);
  }
}

// 개별 금융기관 추가 (기존 함수 - 호환성 유지)
function addCustomBank() {
  showAddBankModal();
}

// 개별 금융기관 목록 새로고침
async function refreshCustomBanksList() {
  try {
    // 서버에서 최신 데이터 로드
    await loadBanks();
    
    const container = $('#customBanksList');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (banksData.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="icon">🏦</div>
          <p>등록된 금융기관이 없습니다.</p>
          <p>'+ 새 금융기관 추가' 버튼을 클릭하여 금융기관을 추가하세요.</p>
        </div>
      `;
      return;
    }
    
    // 금융기관을 카테고리별로 그룹화
    const groupedBanks = groupBanksByCategory(banksData);
    
    Object.entries(groupedBanks).forEach(([category, banks]) => {
      const categoryGroup = document.createElement('div');
      categoryGroup.className = 'bank-category-group';
      
      const categoryTitle = document.createElement('h3');
      categoryTitle.className = 'bank-category-title';
      categoryTitle.textContent = getCategoryTitle(category);
      categoryGroup.appendChild(categoryTitle);
      
      banks.forEach(bank => {
        const bankItem = document.createElement('div');
        bankItem.className = 'custom-bank-item';
        
        const category = getBankCategory(bank.code);
        const categoryText = getCategoryDisplayText(category);
        
        bankItem.innerHTML = `
          <div class="bank-info">
            <div class="bank-name">${bank.name}</div>
            <div class="bank-details">
              <div class="bank-detail-item">
                <span>코드:</span>
                <span>${bank.code}</span>
              </div>
              <div class="bank-detail-item">
                <span>유형:</span>
                <span>${categoryText}</span>
              </div>
              <div class="bank-detail-item">
                <span>DTI:</span>
                <span>${bank.dti_applies ? (bank.dti_cap * 100).toFixed(1) + '%' : '미적용'}</span>
              </div>
              <div class="bank-detail-item">
                <span>DSR:</span>
                <span>${(bank.dsr_cap * 100).toFixed(1)}%</span>
              </div>
              <div class="bank-detail-item">
                <span>LTV:</span>
                <span>${(bank.ltv_cap * 100).toFixed(1)}%</span>
              </div>
              <div class="bank-detail-item">
                <span>상태:</span>
                <span class="bank-status ${bank.active !== false ? 'active' : 'inactive'}">
                  ${bank.active !== false ? '활성' : '비활성'}
                </span>
              </div>
              ${bank.created_at ? `
                <div class="bank-detail-item">
                  <span>등록일:</span>
                  <span>${bank.created_at}</span>
                </div>
              ` : ''}
            </div>
          </div>
          <div class="bank-actions">
            <button onclick="editCustomBank('${bank.code}')" class="edit-btn">편집</button>
            <button onclick="deleteCustomBank('${bank.code}')" class="delete-btn">삭제</button>
          </div>
        `;
        
        categoryGroup.appendChild(bankItem);
      });
      
      container.appendChild(categoryGroup);
    });
    
  } catch (error) {
    console.error('금융기관 목록 새로고침 실패:', error);
    showError('금융기관 목록을 불러오는데 실패했습니다.');
  }
}

// 금융기관 삭제
async function deleteCustomBank(bankCode) {
  const bank = banksData.find(b => b.code === bankCode);
  if (!bank) return;
  
  if (confirm(`${bank.name}을(를) 삭제하시겠습니까?\n\n이 작업은 되돌릴 수 없습니다.`)) {
    try {
      // 서버에서 금융기관 삭제
      const updatedBanks = banksData.filter(b => b.code !== bankCode);
      await apiCall('/api/admin/banks', {
        method: 'POST',
        body: JSON.stringify({ banks: updatedBanks })
      });
      
      // 로컬 데이터 업데이트
      banksData = updatedBanks;
      
      // UI 업데이트
      refreshCustomBanksList();
      
      // 성공 메시지
      showSuccess(`${bank.name}이(가) 삭제되었습니다.`);
      
      // 변경 이력 기록
      await apiCall('/api/admin/changelog', {
        method: 'POST',
        body: JSON.stringify({
          action: `금융기관 삭제: ${bank.name} (${bankCode})`
        })
      });
      
    } catch (error) {
      console.error('금융기관 삭제 실패:', error);
      showError('금융기관 삭제에 실패했습니다: ' + error.message);
    }
  }
}

// 금융기관 카테고리 판별
function getBankCategory(code) {
  const bankCodes = ['kb', 'nh', 'sh', 'wr', 'hn', 'ct', 'sc', 'mg', 'kj', 'jb'];
  return bankCodes.includes(code.toLowerCase()) ? 'bank' : 'nonBank';
}

// 개별 금융기관 수정
function editCustomBank(bankCode) {
  const bank = banksData.find(b => b.code === bankCode);
  if (!bank) return;
  
  // 현재 편집 중인 금융기관 저장
  currentEditingBank = bank;
  
  // 기본 정보 설정
  $('#editBankName').value = bank.name;
  $('#editBankCode').value = bank.code;
  $('#editBankCategory').value = getCategoryDisplayText(getBankCategory(bank.code));
  
  // 규제지역 설정
  $('#editRegulatedDtiApplies').value = bank.regulatedArea?.dti_applies !== undefined ? 
    (bank.regulatedArea.dti_applies ? 'true' : 'false') : 'true';
  $('#editRegulatedDtiCap').value = (bank.regulatedArea?.dti_cap || bank.dti_cap || 0.4) * 100;
  $('#editRegulatedDsrCap').value = (bank.regulatedArea?.dsr_cap || bank.dsr_cap || 0.4) * 100;
  $('#editRegulatedLtvPurchase').value = (bank.regulatedArea?.ltv_purchase || bank.ltv_cap || 0.4) * 100;
  $('#editRegulatedLtvLiving').value = (bank.regulatedArea?.ltv_living || bank.ltv_cap || 0.7) * 100;
  
  // 비규제지역 설정
  $('#editNonRegulatedDtiApplies').value = bank.nonRegulatedArea?.dti_applies !== undefined ? 
    (bank.nonRegulatedArea.dti_applies ? 'true' : 'false') : 'true';
  $('#editNonRegulatedDtiCap').value = (bank.nonRegulatedArea?.dti_cap || bank.dti_cap || 0.4) * 100;
  $('#editNonRegulatedDsrCap').value = (bank.nonRegulatedArea?.dsr_cap || bank.dsr_cap || 0.5) * 100;
  $('#editNonRegulatedLtvPurchase').value = (bank.nonRegulatedArea?.ltv_purchase || bank.ltv_cap || 0.7) * 100;
  $('#editNonRegulatedLtvLiving').value = (bank.nonRegulatedArea?.ltv_living || bank.ltv_cap || 0.7) * 100;
  
  // 상품별 규칙
  $('#editMortgageSpread').value = bank.product_rules?.mortgage?.spread_bps || 0;
  $('#editJeonseSupport').value = bank.product_rules?.jeonse_hug?.supports ? 'true' : 'false';
  $('#editRefinanceSupport').value = bank.product_rules?.refinance?.supports ? 'true' : 'false';
  
  // 페이지 전환
  showPage('bank-edit');
}

// 금융기관 데이터 내보내기
function exportBanksData() {
  alert('금융기관 데이터 내보내기 기능은 추후 구현 예정입니다.');
}