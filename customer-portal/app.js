// 고객관리 포털 전용 JavaScript

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// 유틸리티 함수
function bindClick(selector, handler) {
  const el = document.querySelector(selector);
  if (el) el.onclick = handler;
}

function bindInput(selector, handler) {
  const el = document.querySelector(selector);
  if (el) el.oninput = handler;
}

function bindChange(selector, handler) {
  const el = document.querySelector(selector);
  if (el) el.onchange = handler;
}

function show(id) {
  $$('section.card').forEach(s => s.classList.add('hidden'));
  $(id).classList.remove('hidden');
}

// API 호출 함수
async function apiCall(endpoint, options = {}) {
  const defaultOptions = {
    headers: {
      'Content-Type': 'application/json',
    },
  };
  
  const response = await fetch(endpoint, { ...defaultOptions, ...options });
  
  if (!response.ok) {
    throw new Error(`API Error: ${response.status} ${response.statusText}`);
  }
  
  return await response.json();
}

// 세션 관리
const session = {
  get() {
    try {
      return JSON.parse(localStorage.getItem('customerPortalSession') || 'null');
    } catch {
      return null;
    }
  },
  set(v) {
    localStorage.setItem('customerPortalSession', JSON.stringify(v));
  },
  clear() {
    localStorage.removeItem('customerPortalSession');
  }
};

// 페이지 로드 시 초기화
document.addEventListener('DOMContentLoaded', () => {
  const currentSession = session.get();
  if (currentSession && currentSession.loggedIn) {
    // URL 해시에 따라 페이지 결정
    const hash = window.location.hash.substring(1);
    if (hash === 'analysis') {
      show('#analysis');
      // 사이드바에서 분석도구 활성화
      setTimeout(() => {
        const analysisLink = document.querySelector('a[href="#analysis"]');
        if (analysisLink) {
          document.querySelectorAll('.sidebar-menu a').forEach(link => link.classList.remove('active'));
          analysisLink.classList.add('active');
        }
      }, 100);
    } else {
      show('#dashboard');
    }
    loadCustomers();
    loadDeletedCustomers();
    initSidebarNavigation();
  } else {
    show('#login');
  }
  
  // 이벤트 리스너 설정
  bindInput('#customerSearch', searchCustomers);
  bindChange('#customerFilter', searchCustomers);
  bindInput('#deletedCustomerSearch', searchDeletedCustomers);
  bindChange('#deletedCustomerFilter', searchDeletedCustomers);
  
  // 분석 도구
  bindClick('#analyzeRisk', analyzeRisk);
  bindClick('#generateRecommendations', generateRecommendations);
  bindClick('#exportReport', exportReport);
});

// 전역 변수
let customersData = [];
let filteredCustomers = [];
let deletedCustomersData = [];
let filteredDeletedCustomers = [];
let currentCustomer = null;
let isLoggedIn = false;

// 로그인 처리
bindClick('#loginBtn', () => {
  const adminCode = $('#adminCode').value.trim();
  
  if (adminCode === 'customer2025') {
    session.set({ loggedIn: true, role: 'customer_manager' });
    show('#dashboard');
    loadCustomers();
    loadDeletedCustomers();
    initSidebarNavigation();
  } else {
    alert('올바른 관리자 코드를 입력하세요.');
  }
});

// 로그아웃 처리
bindClick('#logout', () => {
  session.clear();
  customersData = [];
  filteredCustomers = [];
  show('#login');
  $('#adminCode').value = '';
});

// 삭제된 고객 데이터 로드
async function loadDeletedCustomers() {
  try {
    const data = await apiCall('/api/customer-portal/deleted-customers');
    deletedCustomersData = data.deleted_customers || [];
    filteredDeletedCustomers = [...deletedCustomersData];
    renderDeletedCustomers();
    updateDeletedCustomerStats();
  } catch (error) {
    console.error('Failed to load deleted customers:', error);
    alert('삭제된 고객 정보를 불러오는데 실패했습니다.');
  }
}

// 삭제된 고객 목록 렌더링
function renderDeletedCustomers() {
  const tbody = $('#deletedCustomersTableBody');
  if (!tbody) return;
  
  tbody.innerHTML = '';
  
  if (filteredDeletedCustomers.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; padding: 2rem; color: #666;">삭제된 고객이 없습니다.</td></tr>';
    return;
  }
  
  filteredDeletedCustomers.forEach(customer => {
    const row = createDeletedCustomerRow(customer);
    tbody.appendChild(row);
  });
}

// 삭제된 고객 행 생성
function createDeletedCustomerRow(customer) {
  const row = document.createElement('tr');
  
  const deletedDate = new Date(customer.deleted_at).toLocaleDateString('ko-KR');
  const loanAmount = customer.loanAmount ? `${parseInt(customer.loanAmount).toLocaleString()}만원` : '-';
  const statusClass = customer.isRecoverable ? 'recoverable' : 'permanent';
  const statusText = customer.isRecoverable ? '복구가능' : '영구삭제';
  
  row.innerHTML = `
    <td><span class="deleted-customer-name">${customer.name}</span></td>
    <td><span class="deleted-customer-phone">${customer.phone}</span></td>
    <td><span class="deleted-date">${deletedDate}</span></td>
    <td><span class="deleted-reason">${customer.deletedReason || '-'}</span></td>
    <td><span class="deleted-by">${customer.deletedBy || '-'}</span></td>
    <td><span class="deleted-loan-amount">${loanAmount}</span></td>
    <td><span class="deleted-status ${statusClass}">${statusText}</span></td>
    <td>
      <div class="deleted-actions">
        <button class="view-btn" onclick="viewDeletedCustomer('${customer.id}')">상세보기</button>
        ${customer.isRecoverable ? `<button class="restore-btn" onclick="restoreCustomer('${customer.id}')">복구</button>` : ''}
        <button class="permanent-delete-btn" onclick="permanentDeleteCustomer('${customer.id}')">영구삭제</button>
      </div>
    </td>
  `;
  
  return row;
}

// 삭제된 고객 통계 업데이트
function updateDeletedCustomerStats() {
  const totalDeleted = deletedCustomersData.length;
  const recentDeleted = deletedCustomersData.filter(customer => {
    const deletedDate = new Date(customer.deleted_at);
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    return deletedDate >= sevenDaysAgo;
  }).length;
  const recoverable = deletedCustomersData.filter(customer => customer.isRecoverable).length;
  
  $('#totalDeletedCustomers').textContent = totalDeleted;
  $('#recentDeletedCustomers').textContent = recentDeleted;
  $('#recoverableCustomers').textContent = recoverable;
}

// 삭제된 고객 검색
function searchDeletedCustomers() {
  const searchTerm = $('#deletedCustomerSearch').value.toLowerCase().trim();
  const filterValue = $('#deletedCustomerFilter').value;
  
  filteredDeletedCustomers = deletedCustomersData.filter(customer => {
    const matchesSearch = !searchTerm || 
      customer.name.toLowerCase().includes(searchTerm) ||
      customer.phone.includes(searchTerm) ||
      customer.email.toLowerCase().includes(searchTerm);
    
    let matchesFilter = true;
    if (filterValue === 'recent') {
      const deletedDate = new Date(customer.deleted_at);
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      matchesFilter = deletedDate >= sevenDaysAgo;
    } else if (filterValue === 'month') {
      const deletedDate = new Date(customer.deleted_at);
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      matchesFilter = deletedDate >= thirtyDaysAgo;
    }
    
    return matchesSearch && matchesFilter;
  });
  
  renderDeletedCustomers();
}

// 삭제된 고객 상세보기
async function viewDeletedCustomer(customerId) {
  try {
    const customer = await apiCall(`/api/customer-portal/deleted-customers/${customerId}`);
    showDeletedCustomerDetailModal(customer);
  } catch (error) {
    console.error('Failed to load deleted customer detail:', error);
    alert('삭제된 고객 정보를 불러오는데 실패했습니다.');
  }
}

// 삭제된 고객 상세 모달 표시
function showDeletedCustomerDetailModal(customer) {
  const modal = $('#customerDetailModal');
  const modalContent = modal.querySelector('.modal-content');
  
  const deletedDate = new Date(customer.deleted_at).toLocaleString('ko-KR');
  const loanAmount = customer.loanAmount ? `${parseInt(customer.loanAmount).toLocaleString()}만원` : '-';
  const monthlyPayment = customer.monthlyPayment ? `${parseInt(customer.monthlyPayment).toLocaleString()}원` : '-';
  
  modalContent.innerHTML = `
    <div class="modal-header">
      <h2>삭제된 고객 상세 정보</h2>
      <button class="close-btn" onclick="closeModal()">&times;</button>
    </div>
    <div class="modal-body">
      <div class="customer-info-grid">
        <div class="info-section">
          <h3>기본 정보</h3>
          <div class="info-item">
            <label>고객명:</label>
            <span>${customer.name}</span>
          </div>
          <div class="info-item">
            <label>연락처:</label>
            <span>${customer.phone}</span>
          </div>
          <div class="info-item">
            <label>이메일:</label>
            <span>${customer.email}</span>
          </div>
          <div class="info-item">
            <label>주소:</label>
            <span>${customer.address}</span>
          </div>
          <div class="info-item">
            <label>직업:</label>
            <span>${customer.job}</span>
          </div>
          <div class="info-item">
            <label>소득:</label>
            <span>${customer.income ? `${parseInt(customer.income).toLocaleString()}만원` : '-'}</span>
          </div>
        </div>
        
        <div class="info-section">
          <h3>대출 정보</h3>
          <div class="info-item">
            <label>대출금액:</label>
            <span>${loanAmount}</span>
          </div>
          <div class="info-item">
            <label>대출상품:</label>
            <span>${getProductText(customer.loanProduct)}</span>
          </div>
          <div class="info-item">
            <label>대출기간:</label>
            <span>${customer.loanPeriod ? `${customer.loanPeriod}년` : '-'}</span>
          </div>
          <div class="info-item">
            <label>대출금리:</label>
            <span>${customer.loanRate ? `${customer.loanRate}%` : '-'}</span>
          </div>
          <div class="info-item">
            <label>월 상환액:</label>
            <span>${monthlyPayment}</span>
          </div>
          <div class="info-item">
            <label>담보:</label>
            <span>${customer.collateral || '-'}</span>
          </div>
        </div>
        
        <div class="info-section">
          <h3>삭제 정보</h3>
          <div class="info-item">
            <label>삭제일:</label>
            <span>${deletedDate}</span>
          </div>
          <div class="info-item">
            <label>삭제 사유:</label>
            <span>${customer.deletedReason || '-'}</span>
          </div>
          <div class="info-item">
            <label>삭제자:</label>
            <span>${customer.deletedBy || '-'}</span>
          </div>
          <div class="info-item">
            <label>복구 가능:</label>
            <span class="${customer.isRecoverable ? 'status-active' : 'status-inactive'}">
              ${customer.isRecoverable ? '가능' : '불가능'}
            </span>
          </div>
        </div>
        
        <div class="info-section">
          <h3>기타 정보</h3>
          <div class="info-item">
            <label>신용등급:</label>
            <span>${customer.creditRating || '-'}</span>
          </div>
          <div class="info-item">
            <label>DTI 비율:</label>
            <span>${customer.dtiRatio ? `${customer.dtiRatio}%` : '-'}</span>
          </div>
          <div class="info-item">
            <label>DSR 비율:</label>
            <span>${customer.dsrRatio ? `${customer.dsrRatio}%` : '-'}</span>
          </div>
          <div class="info-item">
            <label>담보가치:</label>
            <span>${customer.collateralValue ? `${parseInt(customer.collateralValue).toLocaleString()}만원` : '-'}</span>
          </div>
          <div class="info-item">
            <label>메모:</label>
            <span>${customer.memo || '-'}</span>
          </div>
        </div>
      </div>
    </div>
    <div class="modal-footer">
      ${customer.isRecoverable ? '<button class="primary" onclick="restoreCustomer(\'' + customer.id + '\')">고객 복구</button>' : ''}
      <button class="secondary" onclick="closeModal()">닫기</button>
    </div>
  `;
  
  modal.classList.remove('hidden');
}

// 고객 복구
async function restoreCustomer(customerId) {
  if (!confirm('이 고객을 복구하시겠습니까?')) return;
  
  try {
    const result = await apiCall(`/api/customer-portal/deleted-customers/${customerId}/restore`, 'POST');
    alert('고객이 성공적으로 복구되었습니다.');
    closeModal();
    loadCustomers();
    loadDeletedCustomers();
  } catch (error) {
    console.error('Failed to restore customer:', error);
    alert('고객 복구에 실패했습니다: ' + (error.message || '알 수 없는 오류'));
  }
}

// 고객 영구 삭제
async function permanentDeleteCustomer(customerId) {
  if (!confirm('이 고객을 영구적으로 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.')) return;
  
  try {
    await apiCall(`/api/customer-portal/deleted-customers/${customerId}`, 'DELETE');
    alert('고객이 영구적으로 삭제되었습니다.');
    loadDeletedCustomers();
  } catch (error) {
    console.error('Failed to permanently delete customer:', error);
    alert('고객 영구 삭제에 실패했습니다: ' + (error.message || '알 수 없는 오류'));
  }
}

// 고객 데이터 로드
async function loadCustomers() {
  try {
    const data = await apiCall('/api/customer-portal/customers');
    customersData = data.customers || [];
    filteredCustomers = [...customersData];
    renderCustomers();
    updateStats();
  } catch (error) {
    console.error('Failed to load customers:', error);
    alert('고객 정보를 불러오는데 실패했습니다.');
  }
}

// 고객 목록 렌더링
function renderCustomers() {
  const tbody = $('#customersTableBody');
  if (!tbody) return;
  
  tbody.innerHTML = '';
  
  filteredCustomers.forEach(customer => {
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
      <button class="view-customer-btn" data-customer-id="${customer.id}">상세보기</button>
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
    'cancelled': '취소'
  };
  return statusMap[status] || '알 수 없음';
}

// 상품 텍스트 변환
function getProductText(product) {
  const productMap = {
    'mortgage': '주택담보대출',
    'jeonse': '전세대출',
    'refinance': '대환대출',
    'credit': '신용대출'
  };
  return productMap[product] || product || '-';
}

// 금액 포맷팅
function formatAmount(amount) {
  if (!amount) return '-';
  return new Intl.NumberFormat('ko-KR').format(amount) + '만원';
}

// 통계 업데이트
function updateStats() {
  const totalCustomers = customersData.length;
  const activeLoans = customersData.filter(c => c.status === 'active').length;
  const pendingLoans = customersData.filter(c => c.status === 'pending').length;
  const totalLoanAmount = customersData.reduce((sum, c) => sum + (parseInt(c.loanAmount) || 0), 0);
  
  $('#totalCustomers').textContent = totalCustomers;
  $('#activeLoans').textContent = activeLoans;
  $('#pendingLoans').textContent = pendingLoans;
  $('#totalLoanAmount').textContent = formatAmount(totalLoanAmount);
}

// 검색 기능
bindClick('#searchBtn', () => {
  const searchTerm = $('#customerSearch').value.trim().toLowerCase();
  
  if (!searchTerm) {
    filteredCustomers = [...customersData];
  } else {
    filteredCustomers = customersData.filter(customer => 
      (customer.name && customer.name.toLowerCase().includes(searchTerm)) ||
      (customer.phone && customer.phone.includes(searchTerm))
    );
  }
  
  renderCustomers();
});

// 필터 기능
bindClick('#customerFilter', () => {
  const filter = $('#customerFilter').value;
  
  if (filter === 'all') {
    filteredCustomers = [...customersData];
  } else {
    filteredCustomers = customersData.filter(customer => customer.status === filter);
  }
  
  renderCustomers();
});

// 고객 상세보기 이벤트 위임
document.addEventListener('click', (e) => {
  if (e.target.matches('.customer-name-link')) {
    e.preventDefault();
    const customerId = e.target.dataset.customerId;
    showCustomerDetail(customerId);
  } else if (e.target.matches('.view-customer-btn')) {
    const customerId = e.target.dataset.customerId;
    showCustomerDetail(customerId);
  }
});

// 고객 상세 정보 표시
async function showCustomerDetail(customerId) {
  try {
    const customer = await apiCall(`/api/customer-portal/customers/${customerId}`);
    displayCustomerDetail(customer);
  } catch (error) {
    console.error('Failed to load customer detail:', error);
    alert('고객 정보를 불러오는데 실패했습니다.');
  }
}

// 고객 상세 정보 모달 표시 (새창)
function displayCustomerDetail(customer) {
  // 새창 열기
  const newWindow = window.open('', '_blank', 'width=900,height=700,scrollbars=yes');
  
  if (!newWindow) {
    alert('팝업이 차단되었습니다. 팝업 차단을 해제해주세요.');
    return;
  }
  
  // memo에서 properties와 loans 정보 파싱
  let propertiesData = [];
  let loansData = [];
  let profileData = {};
  
  try {
    if (customer.memo) {
      const memoData = JSON.parse(customer.memo);
      propertiesData = memoData.properties || [];
      loansData = memoData.loans || [];
      profileData = memoData.profile || {};
    }
  } catch (e) {
    console.error('Failed to parse memo:', e);
  }
  
  newWindow.document.write(`
    <!DOCTYPE html>
    <html lang="ko">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>고객 상세 정보 - ${customer.name || '고객'}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
          background: #f5f5f5;
          padding: 20px;
        }
        .container { max-width: 900px; margin: 0 auto; }
        .header {
          background: #2c3e50;
          color: white;
          padding: 20px;
          border-radius: 8px 8px 0 0;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .close-btn {
          background: rgba(255,255,255,0.2);
          border: none;
          color: white;
          padding: 8px 16px;
          border-radius: 4px;
          cursor: pointer;
          font-size: 16px;
        }
        .close-btn:hover { background: rgba(255,255,255,0.3); }
        .content { background: white; padding: 30px; border-radius: 0 0 8px 8px; }
        h2 { color: #2c3e50; margin-bottom: 20px; padding-bottom: 10px; border-bottom: 2px solid #3498db; }
        .detail-section { margin-bottom: 30px; }
        .detail-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 15px;
          margin-top: 15px;
        }
        .detail-item {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .detail-item label {
          font-weight: 600;
          color: #7f8c8d;
          font-size: 0.9rem;
        }
        .detail-item span {
          color: #2c3e50;
          font-size: 1rem;
        }
        .status-badge {
          display: inline-block;
          padding: 4px 12px;
          border-radius: 12px;
          font-size: 0.85rem;
          font-weight: 600;
        }
        .status-active { background: #d4edda; color: #155724; }
        .status-pending { background: #fff3cd; color: #856404; }
        .status-completed { background: #d1ecf1; color: #0c5460; }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 10px;
        }
        table th, table td {
          padding: 12px;
          text-align: left;
          border-bottom: 1px solid #dee2e6;
        }
        table th {
          background: #f8f9fa;
          font-weight: 600;
          color: #495057;
        }
        table tr:hover { background: #f8f9fa; }
        .no-data {
          text-align: center;
          padding: 40px;
          color: #7f8c8d;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>고객 상세 정보</h1>
          <button class="close-btn" onclick="window.close()">닫기</button>
        </div>
        <div class="content">
          <!-- 기본 정보 -->
          <div class="detail-section">
            <h2>기본 정보</h2>
            <div class="detail-grid">
              <div class="detail-item">
                <label>이름</label>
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
            </div>
          </div>

          <!-- 부동산 정보 -->
          <div class="detail-section">
            <h2>보유 부동산 (${propertiesData.length}건)</h2>
            ${propertiesData.length > 0 ? `
              <table>
                <thead>
                  <tr>
                    <th>유형</th>
                    <th>아파트명</th>
                    <th>동/호</th>
                    <th>면적(㎡)</th>
                    <th>KB시세(만원)</th>
                  </tr>
                </thead>
                <tbody>
                  ${propertiesData.map(prop => `
                    <tr>
                      <td>${prop.type || '-'}</td>
                      <td>${prop.apt_name || '-'}</td>
                      <td>${prop.dong || '-'}/${prop.ho || '-'}</td>
                      <td>${prop.exclusive_area_m2 || '-'}</td>
                      <td>${prop.kb_price || '-'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : '<div class="no-data">등록된 부동산이 없습니다</div>'}
          </div>

          <!-- 대출 정보 -->
          <div class="detail-section">
            <h2>대출 정보 (${loansData.length}건)</h2>
            ${loansData.length > 0 ? `
              <table>
                <thead>
                  <tr>
                    <th>대출종류</th>
                    <th>기관</th>
                    <th>용도</th>
                    <th>금리(%)</th>
                    <th>만기일</th>
                  </tr>
                </thead>
                <tbody>
                  ${loansData.map(loan => `
                    <tr>
                      <td>${loan.type || '-'}</td>
                      <td>${loan.org || '-'}</td>
                      <td>${loan.purpose || '-'}</td>
                      <td>${loan.rate || '-'}</td>
                      <td>${loan.maturity || '-'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : '<div class="no-data">등록된 대출이 없습니다</div>'}
          </div>

          <!-- 심사 정보 -->
          <div class="detail-section">
            <h2>심사 정보</h2>
            <div class="detail-grid">
              <div class="detail-item">
                <label>상태</label>
                <span class="status-badge status-${customer.status || 'pending'}">${getStatusText(customer.status)}</span>
              </div>
              <div class="detail-item">
                <label>신청일</label>
                <span>${customer.applicationDate || '-'}</span>
              </div>
              <div class="detail-item">
                <label>업데이트일</label>
                <span>${customer.updated_at ? customer.updated_at.split('T')[0] : '-'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      <script>
        function getStatusText(status) {
          const statusMap = {
            'active': '활성',
            'pending': '심사중',
            'completed': '완료',
            'cancelled': '취소'
          };
          return statusMap[status] || '알 수 없음';
        }
      </script>
    </body>
    </html>
  `);
  
  newWindow.document.close();
}

// 모달 닫기
bindClick('#closeCustomerDetail', () => $('#customerDetailModal').classList.add('hidden'));
bindClick('#closeModal', () => $('#customerDetailModal').classList.add('hidden'));
bindClick('#customerDetailModal', (e) => {
  if (e.target.id === 'customerDetailModal') {
    $('#customerDetailModal').classList.add('hidden');
  }
});

// 분석 도구 기능
bindClick('#analyzeRisk', () => {
  const analysisResult = $('#analysisResult');
  analysisResult.innerHTML = `
    <h3>리스크 분석 결과</h3>
    <div class="risk-analysis">
      <div class="risk-item high-risk">
        <strong>고위험 고객:</strong> ${customersData.filter(c => c.dtiRatio > 40).length}명
      </div>
      <div class="risk-item medium-risk">
        <strong>중위험 고객:</strong> ${customersData.filter(c => c.dtiRatio > 30 && c.dtiRatio <= 40).length}명
      </div>
      <div class="risk-item low-risk">
        <strong>저위험 고객:</strong> ${customersData.filter(c => c.dtiRatio <= 30).length}명
      </div>
    </div>
  `;
  analysisResult.classList.remove('hidden');
});

bindClick('#generateRecommendations', () => {
  const analysisResult = $('#analysisResult');
  analysisResult.innerHTML = `
    <h3>추천 상품</h3>
    <div class="recommendations">
      <div class="recommendation-item">
        <strong>주택담보대출:</strong> 현재 금리 3.5-4.2% 범위에서 우대금리 적용 가능
      </div>
      <div class="recommendation-item">
        <strong>전세대출:</strong> 신규 전세자금 대출 상품 추천
      </div>
      <div class="recommendation-item">
        <strong>대환대출:</strong> 기존 대출 대비 0.5%p 이상 금리 절약 가능
      </div>
    </div>
  `;
  analysisResult.classList.remove('hidden');
});

bindClick('#exportReport', () => {
  alert('리포트 내보내기 기능은 추후 구현 예정입니다.');
});

// 사이드바 네비게이션
function initSidebarNavigation() {
  const sidebarLinks = document.querySelectorAll('.sidebar-menu a');
  
  sidebarLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      
      // 모든 링크에서 active 클래스 제거
      sidebarLinks.forEach(l => l.classList.remove('active'));
      
      // 클릭된 링크에 active 클래스 추가
      link.classList.add('active');
      
      // 해당 섹션 표시
      const targetId = link.getAttribute('href').substring(1);
      showSection(targetId);
    });
  });
}

// 섹션 표시 함수
function showSection(sectionId) {
  // 모든 섹션 숨기기
  const sections = document.querySelectorAll('.main-content section');
  sections.forEach(section => {
    section.classList.add('hidden');
  });
  
  // 선택된 섹션 표시
  const targetSection = document.getElementById(sectionId);
  if (targetSection) {
    targetSection.classList.remove('hidden');
    
    // 특정 섹션에 따라 데이터 로드
    if (sectionId === 'customers') {
      loadCustomers();
    } else if (sectionId === 'deleted-customers') {
      loadDeletedCustomers();
    }
  }
}

// CSS 추가 (동적 스타일)
const style = document.createElement('style');
style.textContent = `
  .customer-detail {
    max-width: 100%;
  }
  
  .detail-section {
    margin-bottom: 2rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid #eee;
  }
  
  .detail-section:last-child {
    border-bottom: none;
  }
  
  .detail-section h3 {
    color: #333;
    margin-bottom: 1rem;
    font-size: 1.1rem;
  }
  
  .detail-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
    gap: 1rem;
  }
  
  .detail-item {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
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
  
  .memo-content {
    background: #f8f9fa;
    padding: 1rem;
    border-radius: 5px;
    border: 1px solid #dee2e6;
    min-height: 100px;
    white-space: pre-wrap;
  }
  
  .risk-analysis, .recommendations {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  
  .risk-item, .recommendation-item {
    padding: 0.75rem;
    border-radius: 5px;
    border: 1px solid #dee2e6;
  }
  
  .high-risk {
    background: #f8d7da;
    border-color: #f5c6cb;
    color: #721c24;
  }
  
  .medium-risk {
    background: #fff3cd;
    border-color: #ffeaa7;
    color: #856404;
  }
  
  .low-risk {
    background: #d4edda;
    border-color: #c3e6cb;
    color: #155724;
  }
`;
document.head.appendChild(style);
