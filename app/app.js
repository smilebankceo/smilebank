const $ = (sel) => document.querySelector(sel);
function bindClick(selector, handler){ const el = document.querySelector(selector); if (el) el.onclick = handler; }
const show = (id) => { document.querySelectorAll('section.card').forEach(s=>s.classList.add('hidden')); $(id).classList.remove('hidden'); };

// 내장 세션(데모)
const session = {
  get() { try { return JSON.parse(localStorage.getItem('session')||'null'); } catch { return null; } },
  set(v) { localStorage.setItem('session', JSON.stringify(v)); },
  clear() { localStorage.removeItem('session'); }
};

function resetPropertyForm(){
  // 주소/아파트/동호/면적/시세 결과 초기화
  ['addr','addrJibun','addrRoad','aptName','dong','ho','area','kbManual'].forEach(id=>{ const el = $('#'+id); if (el) el.value=''; });
  const kbRes = $('#kbResult'); if (kbRes){ kbRes.textContent=''; kbRes.className=''; }
  // 보조 섹션 상태 초기화
  const sec1 = $('#propertyLoanSection'); if (sec1) sec1.classList.add('hidden');
  const sec2 = $('#propertyActions'); if (sec2) sec2.classList.add('hidden');
}

// 라우팅 (안전 바인딩)
bindClick('#goProfile', () => {
  // 데모 세션 설정 (로그인 없이 진행)
  session.set({ userId: 'demo', phone: '010-0000-0000' });
  // 프로필 입력 단계 생략하고 바로 대시보드로 이동
  show('#dashboard');
});
bindClick('#goLogin', () => show('#login'));
bindClick('#goSignup', () => show('#signup'));

// 관리자 페이지로 이동
bindClick('#goAdmin', () => {
  window.location.href = './admin.html';
});

// 주민등록번호 검증 함수
function validateRRN(rrn) {
  // 하이픈 제거 및 숫자만 추출
  const cleanRrn = rrn.replace(/[^0-9]/g, '');
  
  // 13자리 숫자인지 확인
  if (cleanRrn.length !== 13) {
    return { valid: false, error: '주민등록번호는 13자리 숫자여야 합니다.' };
  }
  
  // 생년월일 유효성 검사
  const year = parseInt(cleanRrn.substring(0, 2));
  const month = parseInt(cleanRrn.substring(2, 4));
  const day = parseInt(cleanRrn.substring(4, 6));
  const genderCode = parseInt(cleanRrn.substring(6, 7));
  
  // 월 유효성 (01-12)
  if (month < 1 || month > 12) {
    return { valid: false, error: '월이 올바르지 않습니다.' };
  }
  
  // 일 유효성 (01-31)
  if (day < 1 || day > 31) {
    return { valid: false, error: '일이 올바르지 않습니다.' };
  }
  
  // 성별코드 유효성 (1,2,3,4)
  if (![1,2,3,4].includes(genderCode)) {
    return { valid: false, error: '성별코드가 올바르지 않습니다.' };
  }
  
  // 체크섬 검증
  const weights = [2,3,4,5,6,7,8,9,2,3,4,5];
  let sum = 0;
  
  for (let i = 0; i < 12; i++) {
    sum += parseInt(cleanRrn[i]) * weights[i];
  }
  
  const remainder = sum % 11;
  const checkDigit = remainder < 2 ? remainder : 11 - remainder;
  
  if (parseInt(cleanRrn[12]) !== checkDigit) {
    return { valid: false, error: '주민등록번호가 올바르지 않습니다.' };
  }
  
  return { valid: true };
}

// 실명 검증 함수 (데모용 - 실제로는 API 연동 필요)
function validateRealName(name, rrn) {
  // 실제 서비스에서는 다음 API들을 사용할 수 있습니다:
  // 1. 금융결제원 실명인증 API
  // 2. NICE평가정보 본인인증 API  
  // 3. 코리아크레딧뷰로(KCB) 실명인증 API
  
  // 데모용 검증 (실제로는 API 호출)
  if (name.length < 2) {
    return { valid: false, error: '이름은 2자 이상이어야 합니다.' };
  }
  
  // 한글 이름 패턴 검증
  const koreanNamePattern = /^[가-힣]+$/;
  if (!koreanNamePattern.test(name)) {
    return { valid: false, error: '한글 이름만 입력 가능합니다.' };
  }
  
  // 데모용 성공 응답
  return { valid: true, message: '실명 인증 완료 (데모)' };
}

// 모의 OTP
let pendingOtp = null;
function sendOtpTo(phone) {
  pendingOtp = String(Math.floor(100000 + Math.random()*900000));
  alert(`인증번호(데모): ${pendingOtp}`);
}

bindClick('#sendOtp', () => {
  const phone = $('#loginPhone').value.trim();
  if (!phone) return alert('휴대폰번호를 입력하세요');
  sendOtpTo(phone);
});
bindClick('#verifyOtp', () => {
  const code = $('#otpCode').value.trim();
  if (!code || code !== pendingOtp) return alert('인증번호가 올바르지 않습니다');
  session.set({ userId: 'demo', phone: $('#loginPhone').value.trim() });
  // 로그인 후 바로 대시보드로 이동 (프로필 입력 단계 생략)
  show('#dashboard');
});

// 회원가입
bindClick('#suSendOtp', () => {
  const phone = $('#suPhone').value.trim();
  if (!phone) return alert('휴대폰번호를 입력하세요');
  sendOtpTo(phone);
});

// 실명+주민등록번호 검증 버튼
bindClick('#verifyRealName', () => {
  const name = $('#suName').value.trim();
  const rrn = $('#suRrn').value.trim();
  
  if (!name || !rrn) {
    alert('이름과 주민등록번호를 입력하세요');
    return;
  }
  
  // 주민등록번호 형식 검증
  const rrnValidation = validateRRN(rrn);
  if (!rrnValidation.valid) {
    alert(rrnValidation.error);
    return;
  }
  
  // 실명 검증 (데모용)
  const nameValidation = validateRealName(name, rrn);
  if (!nameValidation.valid) {
    alert(nameValidation.error);
    return;
  }
  
  alert(nameValidation.message);
  
  // 검증 완료 표시
  $('#realNameStatus').textContent = '✓ 실명 인증 완료';
  $('#realNameStatus').className = 'success';
});

bindClick('#completeSignup', () => {
  const name = $('#suName').value.trim();
  const rrn = $('#suRrn').value.trim();
  const phone = $('#suPhone').value.trim();
  const email = $('#suEmail').value.trim();
  
  if (!name || !rrn || !phone || !email) {
    alert('필수 항목을 입력하세요');
    return;
  }
  
  // 주민등록번호 재검증
  const rrnValidation = validateRRN(rrn);
  if (!rrnValidation.valid) {
    alert(rrnValidation.error);
    return;
  }
  
  // 실명 재검증
  const nameValidation = validateRealName(name, rrn);
  if (!nameValidation.valid) {
    alert(nameValidation.error);
    return;
  }
  
  alert('회원가입 완료(데모)');
  session.set({ userId: 'demo', name, phone, email, rrn });
  show('#profile');
});

// 프로필 저장
bindClick('#saveProfile', async () => {
  const jobType = $('#jobType').value;
  const startDate = $('#startDate').value;
  const income = Number($('#income').value || 0);
  const s = session.get() || {}; 
  s.profile = { jobType, startDate, income }; 
  session.set(s);
  
  // 서버에 사용자 데이터 저장
  try {
    await fetch('/api/user-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: s.userId,
        profile: s.profile,
        name: s.name,
        phone: s.phone,
        email: s.email,
        rrn: s.rrn
      })
    });
  } catch (error) {
    console.error('사용자 데이터 저장 실패:', error);
  }
  
  // KB CSV는 서버에서 최신 파일을 제공(/kb/latest.csv)
  await Promise.all([loadKBFromServer(), loadUnitIndex()]);
  // 프로필 저장 후 대시보드로 이동
  show('#dashboard');
});

// 대시보드로 이동
bindClick('#goToDashboard', () => {
  show('#dashboard');
  loadDashboard();
});

// 대시보드 로딩 함수
async function loadDashboard() {
  const currentSession = session.get();
  if (!currentSession || !currentSession.userId) {
    alert('로그인이 필요합니다.');
    show('#landing');
    return;
  }
  
  try {
    // 서버에서 사용자 데이터 로드
    const response = await fetch(`/api/user-data/${currentSession.userId}`);
    const data = await response.json();
    
    if (data.userData) {
      // 로컬 세션과 서버 데이터 병합
      const mergedData = { ...currentSession, ...data.userData };
      session.set(mergedData);
      
      // 대시보드 렌더링
      renderUserInfo(mergedData);
      renderAssets(mergedData.properties || []);
      renderLoans(mergedData.loans || []);
    } else {
      // 서버에 데이터가 없으면 로컬 데이터로 렌더링
      renderUserInfo(currentSession);
      renderAssets(props);
      renderLoans(loans);
    }
  } catch (error) {
    console.error('대시보드 로딩 실패:', error);
    // 로컬 데이터로 폴백
    renderUserInfo(currentSession);
    renderAssets(props);
    renderLoans(loans);
  }
}

// 사용자 정보 렌더링
function renderUserInfo(userData) {
  const container = $('#userInfo');
  container.innerHTML = '';
  
  const infoItems = [
    { label: '이름', value: userData.name || '미입력' },
    { label: '휴대폰', value: userData.phone || '미입력' },
    { label: '이메일', value: userData.email || '미입력' },
    { label: '근무형태', value: getJobTypeText(userData.profile?.jobType) },
    { label: '연소득', value: userData.profile?.income ? `${userData.profile.income.toLocaleString()}원` : '미입력' },
    { label: '입사일', value: userData.profile?.startDate || '미입력' }
  ];
  
  infoItems.forEach(item => {
    const div = document.createElement('div');
    div.className = 'user-info-item';
    div.innerHTML = `
      <div class="label">${item.label}</div>
      <div class="value">${item.value}</div>
    `;
    container.appendChild(div);
  });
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

// 자산 현황 렌더링
function renderAssets(assets) {
  const container = $('#assetsTable');
  
  if (!assets || assets.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="icon">🏠</div>
        <p>등록된 부동산이 없습니다.</p>
      </div>
    `;
    return;
  }
  
  const table = document.createElement('table');
  table.innerHTML = `
    <thead>
      <tr>
        <th>유형</th>
        <th>주소</th>
        <th>아파트명</th>
        <th>동/호</th>
        <th>면적(m²)</th>
        <th>KB시세(만원)</th>
        <th>기준일</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  
  const tbody = table.querySelector('tbody');
  assets.forEach(asset => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${asset.type || ''}</td>
      <td>${asset.address || ''}</td>
      <td>${asset.apt_name || ''}</td>
      <td>${asset.dong || ''}/${asset.ho || ''}</td>
      <td>${asset.exclusive_area_m2 || ''}</td>
      <td>${asset.kb_price || ''}</td>
      <td>${asset.asof_date || ''}</td>
    `;
    tbody.appendChild(row);
  });
  
  container.innerHTML = '';
  container.appendChild(table);
}

// 대출 현황 렌더링
function renderLoans(loanList) {
  const container = $('#loansTable');
  
  if (!loanList || loanList.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="icon">💰</div>
        <p>등록된 대출이 없습니다.</p>
      </div>
    `;
    return;
  }
  
  const table = document.createElement('table');
  table.innerHTML = `
    <thead>
      <tr>
        <th>대출종류</th>
        <th>기관</th>
        <th>용도</th>
        <th>금리(%)</th>
        <th>만기일</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  
  const tbody = table.querySelector('tbody');
  loanList.forEach(loan => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${loan.type || ''}</td>
      <td>${loan.org || ''}</td>
      <td>${loan.purpose || ''}</td>
      <td>${loan.rate || ''}</td>
      <td>${loan.maturity || ''}</td>
    `;
    tbody.appendChild(row);
  });
  
  container.innerHTML = '';
  container.appendChild(table);
}

// KB CSV 인덱싱 (서버 제공 최신 CSV 사용)
let kbIndex = null; // Map key: apt_name||apartment_name + '|' + area(2 decimals)
function parseCSV(text){
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  
  // KB CSV의 깨진 헤더 처리
  let headers;
  if (lines.length >= 2 && lines[0].includes('"구 평형') && lines[1].includes('(주택형*0.3025)')) {
    // 헤더가 두 줄로 나뉘어진 경우 합치기
    const h1 = lines[0].trim();
    const h2 = lines[1].trim();
    const merged = h1.replace(/,\s*"구 평형\s*$/, '') + ',구 평형(주택형*0.3025), kb_price_1F, kb_price, kb_price_side';
    headers = merged.split(',').map(s=>s.trim());
    lines.splice(0, 2, merged); // 첫 두 줄을 합친 헤더로 교체
  } else {
    headers = lines[0].split(',').map(s=>s.trim());
  }
  
  return lines.slice(1).map(line=>{
    const cols = line.split(',');
    const obj = {}; headers.forEach((h,i)=>obj[h]=(cols[i]||'').trim());
    return obj;
  });
}
function normName(s){ return (s||'').replace(/\s+/g,'').trim(); }
function buildKey(name, area){ 
  const normalizedName = normalizeAptForCompare(name);
  return `${normName(normalizedName)}|${Number(area).toFixed(2)}`; 
}
function normalizeAddressForKB(si) {
  // 서울시 -> 서울특별시 변환
  if (si === '서울시') return '서울특별시';
  return si;
}
function normalizeSiName(si){
  const s = (si||'').trim();
  if (s === '서울시') return '서울특별시';
  return s;
}
function normalizeAptForCompare(s){
  const base = (s||'')
    .replace(/아파트/gi,'')
    .replace(/apt/gi,'')
    .replace(/\s+/g,'')
    .trim();
  
  // 괄호 안의 숫자차 표기를 일반 숫자차 표기로 변환 (예: 우성(3차) -> 우성3차)
  const bracketMatch = base.match(/^(.*?)\((\d+)차\)$/);
  if (bracketMatch) {
    return `${bracketMatch[1]}${bracketMatch[2]}차`;
  }
  
  // 괄호 안의 단순 차 표기를 일반 차 표기로 변환 (예: 우성(차) -> 우성차)
  const simpleBracketMatch = base.match(/^(.*?)\(차\)$/);
  if (simpleBracketMatch) {
    return `${simpleBracketMatch[1]}차`;
  }
  
  // 괄호 내용 제거 (다른 괄호 내용들)
  const cleaned = base.replace(/\(.*?\)/g,'');
  
  // 숫자+차 표기를 통일 (예: 우성아파트6차, 우성6차, 6차우성 -> 우성6차)
  const m1 = cleaned.match(/^(.*?)(\d+)차$/); // 우성6차
  const m2 = cleaned.match(/^(\d+)차(.*)$/); // 6차우성
  if (m1) return `${m1[1]}${m1[2]}차`;
  if (m2) return `${m2[2]}${m2[1]}차`;
  return cleaned;
}

// 아파트명 별칭 동치 테이블 (좌측 키 형태로 비교 통일)
const APT_ALIASES = new Map([
  ['개포우성6차', new Set(['개포우성6차','우성6차','우성아파트6차','우성6차아파트','개포6차우성','개포우성아파트6차'])],
  ['우성3차', new Set(['우성3차','우성3차아파트','우성(3차)','우성아파트3차','3차우성','개포우성3차'])],
  ['우성차', new Set(['우성차','우성차아파트','우성(차)','우성아파트차','차우성','개포우성차'])],
]);

function areAptNamesEquivalent(a, b){
  const an = normalizeAptForCompare(a);
  const bn = normalizeAptForCompare(b);
  if (an === bn) return true;
  
  // 별칭 매칭
  for (const [canon, variants] of APT_ALIASES.entries()){
    if (variants.has(an) && variants.has(bn)) return true;
  }
  
  // 범용적인 패턴 매칭: 숫자차 형태의 아파트명 자동 매칭
  const patternMatch = areAptNamesPatternEquivalent(an, bn);
  if (patternMatch) return true;
  
  return false;
}

function areAptNamesPatternEquivalent(a, b){
  // 숫자차 패턴 매칭 (예: 우성8차, 우성3차, 우성차)
  const patternA = extractAptPattern(a);
  const patternB = extractAptPattern(b);
  
  if (patternA.base === patternB.base) {
    // 같은 기본명 + 차수 형태면 매칭
    return true;
  }
  
  return false;
}

function extractAptPattern(name){
  // 우성8차 -> {base: '우성', number: '8', suffix: '차'}
  // 우성차 -> {base: '우성', number: null, suffix: '차'}
  // 우성 -> {base: '우성', number: null, suffix: null}
  
  const match = name.match(/^(.*?)(\d+)?차?$/);
  if (match) {
    return {
      base: match[1],
      number: match[2] || null,
      suffix: name.includes('차') ? '차' : null
    };
  }
  
  return { base: name, number: null, suffix: null };
}

async function loadKBFromServer(){
  try {
    const resp = await fetch('/kb/latest.csv', { cache: 'no-store' });
    if (!resp.ok) throw new Error('KB 최신 CSV를 불러올 수 없습니다');
    const text = await resp.text();
    const rows = parseCSV(text);
    kbIndex = new Map();
    let asof = '';
    
     // KB CSV 로딩 (디버그 로그 제거로 성능 향상)
    
    // asof는 별도 API 없이 파일명 추정이 불가하므로, 최신 기준일은 미표시하거나 서버에 보강 필요
    for (const r of rows){
      const name = r.apt_name || r.apartment_name || '';
      const area = parseFloat(r.exclusive_area_m2);
      if (!name || !Number.isFinite(area)) continue;
      const key = buildKey(name, area);
      const zip = r['우편번호'] || r['zip'] || r['postcode'] || r['post_code'] || '';
      kbIndex.set(key, { price: r.kb_price || r.kb_price_1F || '', price1F: r.kb_price_1F || '', priceStd: r.kb_price || '', asof, zip });
    }
    
     // KB 인덱스 로딩 완료
    
  } catch (e) {
    console.error('KB 시세 로딩 실패:', e);
    alert('KB 시세 로딩 실패: ' + e.message);
  }
}

// UNIT 인덱스 로딩 (정적 CSV)
let unitIndex = null; // Map key: si|gu|dong|apt|dongNum|ho -> area
let unitAddrToApt = null; // Map key: si|gu|dong|lot_no|road_name|building_main_no -> Set(apartment_name)
let unitIndexNorm = null; // 정규화 키 인덱스
// 샤드 매니페스트 기반 로딩 유틸
let unitsManifest = null;
async function loadUnitsManifest(){
  try {
    const resp = await fetch('/units/manifest.json', { cache: 'no-store' });
    if (!resp.ok) return null;
    return await resp.json();
  } catch { return null; }
}

function findShardForBjd(manifest, bjdCode){
  if (!manifest || !Array.isArray(manifest.shards)) return null;
  const p8 = (bjdCode||'').slice(0, 8);
  const p10 = (bjdCode||'').slice(0, 10);
  // 우선 10자리 정확 매칭, 없으면 8자리 접두 매칭
  return manifest.shards.find(s => s.bjd_code_prefix === p10) ||
         manifest.shards.find(s => s.bjd_code_prefix === p8) || null;
}

async function loadUnitIndex(){
  try {
    // 1) 매니페스트가 있으면 샤드 지연 로딩 구조 유지 (기본 인덱스는 비워두고 필요 시 로드)
    if (unitsManifest === null) unitsManifest = await loadUnitsManifest();
    let rows = [];
    if (!unitsManifest || !Array.isArray(unitsManifest.shards) || unitsManifest.shards.length === 0){
      // 2) 매니페스트 없으면 기존 단일 index.csv 로딩 유지(하위호환)
      const resp = await fetch('/units/index.csv', { cache: 'no-store' });
      if (!resp.ok) return; // 없으면 패스
      const text = await resp.text();
      rows = parseCSV(text);
    }
    unitIndex = new Map();
    unitAddrToApt = new Map();
    unitIndexNorm = new Map();
    for (const r of rows){
      const k = [r.address_si,r.address_gu,r.address_dong,r.apartment_name,r.dong,r.ho].map(x=> (x||'').trim()).join('|');
      unitIndex.set(k, Number(r.exclusive_area_m2));
      const lot = (r.lot_no||'').trim();
      const road = (r.road_name||'').trim();
      const bno = (r.building_main_no||'').trim();
      const k2 = [normalizeSiName(r.address_si||''),(r.address_gu||'').trim(),(r.address_dong||'').trim(),lot,road,bno].join('|');
      if (!unitAddrToApt.has(k2)) unitAddrToApt.set(k2, new Set());
      if (r.apartment_name) unitAddrToApt.get(k2).add(r.apartment_name.trim());

      // 정규화 인덱스에도 추가
      const siNorm = normalizeSiName(r.address_si||'');
      const guNorm = (r.address_gu||'').trim();
      const dongNorm = (r.address_dong||'').trim();
      const aptNormKey = normalizeAptForCompare(r.apartment_name||'');
      const kNorm = [siNorm, guNorm, dongNorm, aptNormKey, (r.dong||'').trim(), (r.ho||'').trim()].join('|');
      if (!unitIndexNorm.has(kNorm)) unitIndexNorm.set(kNorm, Number(r.exclusive_area_m2));
    }
  } catch {}
}

// 필요 샤드만 로드해서 Map 조회용 인덱스를 만드는 헬퍼
async function loadShardAndBuildIndexFor(bjdCode){
  if (!unitsManifest) unitsManifest = await loadUnitsManifest();
  const shard = findShardForBjd(unitsManifest, bjdCode);
  if (!shard) return null;
  const resp = await fetch(shard.path, { cache: 'no-store' });
  if (!resp.ok) return null;
  const text = await resp.text();
  const rows = parseCSV(text);
  const idx = new Map();
  for (const r of rows){
    const key = [r.bjd_code, r.apartment_name, r.dong, r.ho].map(s => (s||'').trim()).join('|');
    idx.set(key, r);
  }
  return idx;
}

// 다음 주소 위젯
bindClick('#searchAddress', () => {
  try{ resetPropertyForm(); }catch{}
  new daum.Postcode({
    oncomplete: function(data){
      // data.roadAddress, data.bname(법정동), data.buildingName 등 활용
      window.__zonecode = data.zonecode || data.postcode || '';
      $('#addr').value = `${data.sido} ${data.sigungu}`.trim();
      $('#addrJibun').value = `${data.bname} ${data.jibunAddress.split(' ').slice(-1)[0]||''}`.trim();
      const roadNo = (data.roadAddress||'').split(' ').slice(-1)[0]||'';
      $('#addrRoad').value = `${data.roadname||''} ${roadNo}`.trim();
      $('#aptName').value = (data.buildingName||'').trim();

      // 주소 기반으로 UNIT에서 아파트명 확인 및 보정
      (async () => {
        if (!unitAddrToApt) await loadUnitIndex();
        const si = normalizeSiName((data.sido||'').trim());
        const gu = (data.sigungu||'').trim();
        const dongName = (data.bname||'').trim();
        const lot = ($('#addrJibun').value.split(' ').slice(-1)[0]||'').trim();
        const road = (data.roadname||'').trim();
        const bno = roadNo.trim();
        const key = [si,gu,dongName,lot,road,bno].join('|');
        const cands = unitAddrToApt?.get(key);
        if (cands && cands.size){
          const current = ($('#aptName').value||'').trim();
          let picked = current;
          const 주공단지들 = Array.from(cands).filter(name => name.includes('주공'));
          if (주공단지들.length > 0) {
            picked = 주공단지들[0];
          } else {
            for (const name of cands){ if (areAptNamesEquivalent(name, current)) { picked = name; break; } }
            if (!picked || !areAptNamesEquivalent(picked, current)) picked = [...cands][0];
          }
          $('#aptName').value = picked;
        }
      })();
    }
  }).open();
});

// 보유부동산 저장 및 매칭
const props = [];
const priceHistory = []; // {apt_name,dong,ho,area,price,asof,ts}
function selectPrice(ho, rec){
  const is1F = /^1\d{2}$/.test(String(ho||''));
  return is1F ? (rec.price1F || rec.priceStd) : (rec.priceStd || rec.price1F);
}

async function handleApplyKBClick(e){
  try { e?.preventDefault?.(); e?.stopPropagation?.(); } catch {}
  
  // 로딩 상태 표시
  const button = e?.target;
  let originalText = '';
  if (button) {
    originalText = button.textContent;
    button.textContent = '조회 중...';
    button.classList.add('loading');
  }
  
  try {
    // 지연 로딩: 인덱스가 없다면 즉시 로드
    if (!kbIndex) { 
      try { await loadKBFromServer(); } catch (error) {
        console.error('KB CSV 로딩 실패:', error);
        $('#kbResult').textContent = `KB CSV 로딩 실패: ${error.message}`;
        $('#kbResult').className = 'muted error';
        return;
      }
    }
    if (!unitIndex) { 
      try { await loadUnitIndex(); } catch (error) {
        console.error('Unit index 로딩 실패:', error);
      }
    }
    
    if (!kbIndex) {
      $('#kbResult').textContent = 'KB CSV를 불러오지 못했습니다';
      $('#kbResult').className = 'muted error';
      return;
    }
    
    const addr = $('#addr').value.trim();
    const addrJ = $('#addrJibun').value.trim();
    const addrR = $('#addrRoad').value.trim();
    const apt = $('#aptName').value.trim();
    const dong = $('#dong').value.trim();
    const ho = $('#ho').value.trim();
    
    if (!apt) {
      $('#kbResult').textContent = '아파트명이 비어 있습니다. 주소 검색으로 아파트명을 확인해주세요.';
      $('#kbResult').className = 'muted error';
      return;
    }
    if (!dong || !ho) {
      $('#kbResult').textContent = '동/호를 입력해주세요.';
      $('#kbResult').className = 'muted error';
      return;
    }
    
    // 동/호로 전용면적 자동 조회 (정적 인덱스)
    const areaRaw = $('#area').value.trim();
    let area = areaRaw === '' ? NaN : Number(areaRaw);
    let matchedAptName = apt; // 매칭된 아파트명 초기화
    
    if ((!Number.isFinite(area) || area <= 0) && unitIndex){
        const si = normalizeSiName((addr.split(' ')[0]||'').replace('시', '') + '시'); 
      const gu = addr.split(' ')[1]||''; 
      const dongName = (addrJ.split(' ')[0]||'');
      const k = [si, gu, dongName, apt, dong, ho].map(x=> (x||'').trim()).join('|');
      const a = unitIndex.get(k);
      if (Number.isFinite(a)) { 
        area = a; 
        $('#area').value = area.toFixed(2); 
      } else {
        // 주공아파트 다중 검색
        if (apt.includes('주공') || apt.includes('주공아파트')) {
          console.log('KB 시세 조회 - 주공아파트 다중 검색 시작');
          const 주공단지들 = ['개포주공5단지', '개포주공6단지', '개포주공7단지'];
          let found = false;
          
          for (const 단지명 of 주공단지들) {
            const 키 = [si, gu, dongName, 단지명, dong, ho].join('|');
            const 면적 = unitIndex?.get(키);
            console.log(`KB 시세 조회 - 검색 중: ${단지명} - 키: ${키} - 면적: ${면적}`);
            
            if (Number.isFinite(면적)) {
              area = 면적;
              matchedAptName = 단지명;
              found = true;
              console.log(`KB 시세 조회 - 매칭 성공: ${단지명} - 면적: ${면적}`);
              break;
            }
          }
          
          if (found) {
            $('#area').value = Number(area).toFixed(2);
            $('#aptName').value = matchedAptName; // 아파트명도 업데이트
          }
        } else {
          // 기존 보조 탐색: 아파트명 정규화 매칭
          const targetAptNorm = normalizeAptForCompare(apt);
          let found = null;
          // 정규화 인덱스 우선 조회
              const kNorm = [si, gu, dongName, targetAptNorm, dong, ho].join('|');
          const valNorm = unitIndexNorm?.get(kNorm);
          if (Number.isFinite(valNorm)) found = valNorm;
          if (!Number.isFinite(found)){
            for (const [key, val] of unitIndex.entries()){
              const [si2, gu2, dong2, apt2, dong2Num, ho2] = key.split('|');
              if (si2!==si || gu2!==gu || dong2!==dongName) continue;
              if (dong2Num!==dong || ho2!==ho) continue;
              if (!areAptNamesEquivalent(apt2, apt)) continue;
              if (Number.isFinite(val)) { found = val; break; }
            }
          }
          if (Number.isFinite(found)) { 
            area = found; 
            $('#area').value = Number(found).toFixed(2); 
          }
        }
      }
    }
    
    if (!apt || !Number.isFinite(area)) {
      $('#kbResult').textContent = '아파트명/동/호로 면적을 확인할 수 없습니다';
      $('#kbResult').className = 'muted error';
      return;
    }
    
     // 주공아파트 다중 검색 결과가 있다면 매칭된 아파트명 사용
     const finalAptName = matchedAptName || apt;
     const key = buildKey(finalAptName, area);
    
    console.log('KB 시세 조회 디버그:', { finalAptName, area, key });
    console.log('KB 인덱스에서 검색:', kbIndex ? kbIndex.get(key) : 'kbIndex 없음');
    console.log('KB 인덱스 전체 키 수:', kbIndex ? kbIndex.size : 'kbIndex 없음');
    console.log('개포주공5단지 관련 KB 키들:', kbIndex ? Array.from(kbIndex.keys()).filter(k => k.includes('개포주공5단지')) : 'kbIndex 없음');
    
    let rec = kbIndex.get(key);
    if (!rec) { 
      // 정규화된 아파트명으로 재시도
      const normalizedAptName = normalizeAptForCompare(finalAptName);
      if (normalizedAptName !== finalAptName) {
        const normalizedKey = buildKey(normalizedAptName, area);
        console.log('정규화된 아파트명으로 재시도:', { normalizedAptName, normalizedKey });
        rec = kbIndex.get(normalizedKey);
      }
      
      if (!rec) {
        // 면적이 정확히 일치하지 않을 때 가장 가까운 면적 찾기 (우편번호 우선)
        let closestRec = null;
        let minDiff = Infinity;
        const zone = (window.__zonecode||'').toString().trim();
        const targetName = normalizeAptForCompare(finalAptName);
        // 1) 우편번호 + 정규화명 일치
        if (zone){
        for (const [kbKey, kbRec] of kbIndex.entries()) {
          const [kbName, kbArea] = kbKey.split('|');
          const normalizedKbName = normalizeAptForCompare(kbName);
            if (!(kbRec && kbRec.zip && kbRec.zip.toString().trim()===zone)) continue;
            if (normalizedKbName !== targetName) continue;
            const areaDiff = Math.abs(Number(kbArea) - area);
            if (areaDiff < minDiff && areaDiff <= 5) {
              minDiff = areaDiff;
              closestRec = kbRec;
            }
          }
        }
        // 2) 우편번호만 일치
        if (!closestRec && zone){
          minDiff = Infinity;
          for (const [kbKey, kbRec] of kbIndex.entries()) {
            const [, kbArea] = kbKey.split('|');
            if (!(kbRec && kbRec.zip && kbRec.zip.toString().trim()===zone)) continue;
            const areaDiff = Math.abs(Number(kbArea) - area);
            if (areaDiff < minDiff && areaDiff <= 5) {
              minDiff = areaDiff;
              closestRec = kbRec;
            }
          }
        }
        // 3) 이름 기반 근사
        if (!closestRec){
          minDiff = Infinity;
          for (const [kbKey, kbRec] of kbIndex.entries()) {
            const [kbName, kbArea] = kbKey.split('|');
            const normalizedKbName = normalizeAptForCompare(kbName);
            if (normalizedKbName === targetName || areAptNamesEquivalent(kbName, finalAptName)) {
              const areaDiff = Math.abs(Number(kbArea) - area);
              if (areaDiff < minDiff && areaDiff <= 5) {
                minDiff = areaDiff;
                closestRec = kbRec;
              }
            }
          }
        }
        if (closestRec) {
          rec = closestRec;
        } else {
          $('#kbResult').textContent = `KB 시세를 찾을 수 없습니다 (이름/면적 불일치)`;
          $('#kbResult').className = 'muted error';
          return; 
        }
      }
    }
    
    const price = selectPrice(ho, rec);
    $('#kbManual').value = price || '';
    $('#kbResult').textContent = `KB시세 조회 완료: ${price||''}만원 (asof: ${rec.asof||'N/A'})`;
    $('#kbResult').className = 'muted success';
    
  } catch (error) {
    console.error('KB시세 조회 오류:', error);
    $('#kbResult').textContent = `KB시세 조회 오류: ${error.message}`;
    $('#kbResult').className = 'muted error';
  } finally {
    // 로딩 상태 해제
    if (button && originalText) {
      button.textContent = originalText;
      button.classList.remove('loading');
    }
  }
}

// 안전한 이벤트 바인딩 (동적 DOM에 대응)
document.addEventListener('click', (ev) => {
  const target = ev.target;
  if (!target) return;
  
  // 부동산 섹션의 버튼들
  if (target.id === 'addMoreInfo') {
    console.log('+ 정보추가 버튼 클릭됨 (이벤트 리스너)');
    // 부동산 입력 폼 초기화
    $('#addr').value = '';
    $('#addrJibun').value = '';
    $('#addrRoad').value = '';
    $('#aptName').value = '';
    $('#dong').value = '';
    $('#ho').value = '';
    $('#area').value = '';
    $('#kbManual').value = '';
    $('#propertyLoanSection').classList.add('hidden');
    $('#propertyActions').classList.add('hidden');
    $('#kbResult').textContent = '';
    return;
  }
  
  if (target.id === 'completeInput') {
    console.log('완료 버튼 클릭됨 (이벤트 리스너)');
    showSummary();
    return;
  }
  
  // 요약 페이지의 버튼들
  if (target.id === 'backToProperty') {
    console.log('부동산 수정 버튼 클릭됨');
    show('#property');
    return;
  }
  
  if (target.id === 'backToLoans') {
    console.log('대출 수정 버튼 클릭됨');
    show('#loans');
    return;
  }
  
  if (target.id === 'generateReport') {
    console.log('리포트 생성 버튼 클릭됨');
    alert('리포트 생성 기능은 추후 구현 예정입니다.');
    return;
  }
  
  if (target.id === 'checkLoanConditions') {
    checkLoanConditions();
    return;
  }
  
  if (target.id === 'lookupArea') {
    (async () => {
      try { ev.preventDefault(); ev.stopPropagation(); } catch {}
      
      // 로딩 상태 표시
      const button = target;
      let originalText = '';
      if (button) {
        originalText = button.textContent;
        button.textContent = '조회 중...';
        button.classList.add('loading');
      }
      
      try {
        if (!unitIndex) { 
          try { await loadUnitIndex(); } catch (e) {
            console.error('Unit index 로딩 실패:', e);
          }
        }
        
        const addr = $('#addr').value.trim();
        const addrJ = $('#addrJibun').value.trim();
        const apt = $('#aptName').value.trim();
        const dong = $('#dong').value.trim();
        const ho = $('#ho').value.trim();
        
        if (!apt || !dong || !ho) { 
          $('#kbResult').textContent = '아파트명/동/호를 입력하세요';
          $('#kbResult').className = 'muted error';
          return; 
        }
        
        const si = normalizeSiName((addr.split(' ')[0]||'').replace('시', '') + '시'); 
        const gu = addr.split(' ')[1]||''; 
        const dongName = (addrJ.split(' ')[0]||'');
        const k = [si, gu, dongName, apt, dong, ho].map(x=> (x||'').trim()).join('|');
        
        console.log('전용면적 조회 디버그:', { addr, addrJ, apt, dong, ho, si, gu, dongName, k });
        console.log('unitIndex 키들:', unitIndex ? Array.from(unitIndex.keys()).filter(key => key.includes(apt)) : 'unitIndex 없음');
        console.log('unitIndex 전체 키 수:', unitIndex ? unitIndex.size : 'unitIndex 없음');
        console.log('아파트명으로 필터링된 키들:', unitIndex ? Array.from(unitIndex.keys()).filter(key => key.includes('개포주공')) : 'unitIndex 없음');
        console.log('정확한 아파트명 매칭:', unitIndex ? Array.from(unitIndex.keys()).filter(key => key.includes('개포주공5단지')) : 'unitIndex 없음');
        console.log('생성된 검색 키:', k);
        console.log('검색 키로 직접 조회:', unitIndex ? unitIndex.get(k) : 'unitIndex 없음');
        console.log('개포주공5단지 501동 101호 키들:', unitIndex ? Array.from(unitIndex.keys()).filter(key => key.includes('개포주공5단지') && key.includes('501') && key.includes('101')) : 'unitIndex 없음');
        
        let a = unitIndex?.get(k);
        let matchedAptName = apt;
        
        if (Number.isFinite(a)) { 
          $('#area').value = Number(a).toFixed(2); 
          $('#kbResult').textContent = `전용면적 조회 완료: ${Number(a).toFixed(2)}㎡`;
          $('#kbResult').className = 'muted success';
        } else {
          // 주공아파트 다중 검색
          if (apt.includes('주공') || apt.includes('주공아파트')) {
            console.log('주공아파트 다중 검색 시작');
            const 주공단지들 = ['개포주공5단지', '개포주공6단지', '개포주공7단지'];
            let found = false;
            
            for (const 단지명 of 주공단지들) {
              const 키 = [si, gu, dongName, 단지명, dong, ho].join('|');
              const 면적 = unitIndex?.get(키);
              console.log(`검색 중: ${단지명} - 키: ${키} - 면적: ${면적}`);
              
              if (Number.isFinite(면적)) {
                a = 면적;
                matchedAptName = 단지명;
                found = true;
                console.log(`매칭 성공: ${단지명} - 면적: ${면적}`);
                break;
              }
            }
            
            if (found) {
              $('#area').value = Number(a).toFixed(2);
              $('#aptName').value = matchedAptName; // 아파트명도 업데이트
              $('#kbResult').textContent = `전용면적 조회 완료 (${matchedAptName}): ${Number(a).toFixed(2)}㎡`;
              $('#kbResult').className = 'muted success';
            } else {
              $('#kbResult').textContent = `주공아파트에서 해당 동/호를 찾을 수 없습니다`;
              $('#kbResult').className = 'muted error';
            }
          } else {
            // 기존 보조 탐색: 아파트명 정규화 매칭
          const targetAptNorm = normalizeAptForCompare(apt);
            let found = null;
            if (unitIndex) {
              // 정규화 인덱스 우선 조회
              const kNorm = [si, gu, dongName, targetAptNorm, dong, ho].join('|');
              const valNorm = unitIndexNorm?.get(kNorm);
              if (Number.isFinite(valNorm)) found = valNorm;
              if (!Number.isFinite(found)){
                for (const [key, val] of unitIndex.entries()){
                  const [si2, gu2, dong2, apt2, dong2Num, ho2] = key.split('|');
                  if (si2!==si || gu2!==gu || dong2!==dongName) continue;
                  if (dong2Num!==dong || ho2!==ho) continue;
                  if (!areAptNamesEquivalent(apt2, apt)) continue;
                  if (Number.isFinite(val)) { found = val; break; }
                }
              }
            }
            
            if (Number.isFinite(found)) { 
              $('#area').value = Number(found).toFixed(2); 
              $('#kbResult').textContent = `전용면적 조회 완료 (정규화 매칭): ${Number(found).toFixed(2)}㎡`;
              $('#kbResult').className = 'muted success';
             } else {
               $('#kbResult').textContent = `전용면적을 찾을 수 없습니다`;
               $('#kbResult').className = 'muted error';
             }
          }
        }
      } catch (error) {
        console.error('전용면적 조회 오류:', error);
        $('#kbResult').textContent = `전용면적 조회 오류: ${error.message}`;
        $('#kbResult').className = 'muted error';
      } finally {
        // 로딩 상태 해제
        if (button && originalText) {
          button.textContent = originalText;
          button.classList.remove('loading');
        }
      }
    })();
  }
  if (target.id === 'applyKB') {
    handleApplyKBClick(ev);
  }
});

bindClick('#addProperty', async () => {
  const type = $('#propType').value;
  const address = $('#addr').value.trim();
  const address_jibun = $('#addrJibun').value.trim();
  const address_road = $('#addrRoad').value.trim();
  const apt = $('#aptName').value.trim();
  const dong = $('#dong').value.trim();
  const ho = $('#ho').value.trim();
  const area = Number($('#area').value);
  const kb_price = $('#kbManual').value.trim();
  if (!address || !apt || !Number.isFinite(area)) return alert('주소/아파트/면적을 확인하세요');
  const rec = kbIndex ? kbIndex.get(buildKey(apt, area)) : null;
  const asof = rec?.asof || '';
  
  const newProperty = { type, address, address_jibun, address_road, apt_name: apt, dong, ho, exclusive_area_m2: area.toFixed(2), kb_price, asof_date: asof };
  props.push(newProperty);
  
  if (kb_price) priceHistory.push({ apt_name: apt, dong, ho, area: area.toFixed(2), price: kb_price, asof, ts: Date.now() });
  
  // 서버에 사용자 데이터 업데이트
  const currentSession = session.get();
  if (currentSession && currentSession.userId) {
    try {
      await fetch('/api/user-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentSession.userId,
          properties: props,
          loans: loans,
          profile: currentSession.profile,
          name: currentSession.name,
          phone: currentSession.phone,
          email: currentSession.email,
          rrn: currentSession.rrn
        })
      });
    } catch (error) {
      console.error('부동산 정보 저장 실패:', error);
    }
  }
  
  renderProps();
  $('#kbResult').textContent = '추가되었습니다';
});

function renderProps(){
  const tb = $('#propTable tbody'); tb.innerHTML='';
  for (const p of props){
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${p.type}</td><td>${p.address}</td><td>${p.apt_name}</td><td>${p.dong}</td><td>${p.ho}</td><td>${p.exclusive_area_m2}</td><td>${p.kb_price}</td><td>${p.asof_date}</td>`;
    tb.appendChild(tr);
  }
  
  // 부동산 추가 후 대출 정보 입력 블럭과 선택지 표시
  $('#propertyLoanSection').classList.remove('hidden');
  $('#propertyActions').classList.remove('hidden');
}

// 대출 저장(간단 목록)
const loans = [];
bindClick('#saveLoan', async () => {
  const loan = { type: $('#loanType').value, org: $('#loanOrg').value.trim(), purpose: $('#loanPurpose').value.trim(), rate: Number($('#loanRate').value||0), maturity: $('#loanMaturity').value };
  
  // 중복 체크
  const isDuplicate = loans.some(existing => 
    existing.type === loan.type && 
    existing.org === loan.org && 
    existing.purpose === loan.purpose && 
    existing.rate === loan.rate && 
    existing.maturity === loan.maturity
  );
  
  if (isDuplicate) {
    alert('동일한 대출 정보가 이미 존재합니다.');
    return;
  }
  
  loans.push(loan);
  
  // 서버에 사용자 데이터 업데이트
  const currentSession = session.get();
  if (currentSession && currentSession.userId) {
    try {
      await fetch('/api/user-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentSession.userId,
          properties: props,
          loans: loans,
          profile: currentSession.profile,
          name: currentSession.name,
          phone: currentSession.phone,
          email: currentSession.email,
          rrn: currentSession.rrn
        })
      });
    } catch (error) {
      console.error('대출 정보 저장 실패:', error);
    }
  }
  
  renderLoans();
  
  // 입력 필드 초기화
  $('#loanOrg').value = '';
  $('#loanPurpose').value = '';
  $('#loanRate').value = '';
  $('#loanMaturity').value = '';
});

function renderLoans() {
  const ul = $('#loanList');
  ul.innerHTML = '';
  for (const loan of loans) {
    const li = document.createElement('li');
    li.textContent = `${loan.type} | ${loan.org} | ${loan.purpose} | ${loan.rate}% | ${loan.maturity}`;
    ul.appendChild(li);
  }
}

// 부동산 섹션의 대출 저장 기능
bindClick('#savePropertyLoan', () => {
  const loan = { 
    type: $('#propertyLoanType').value, 
    org: $('#propertyLoanOrg').value.trim(), 
    purpose: $('#propertyLoanPurpose').value.trim(), 
    rate: Number($('#propertyLoanRate').value||0), 
    maturity: $('#propertyLoanMaturity').value 
  };
  
  // 중복 체크
  const isDuplicate = loans.some(existing => 
    existing.type === loan.type && 
    existing.org === loan.org && 
    existing.purpose === loan.purpose && 
    existing.rate === loan.rate && 
    existing.maturity === loan.maturity
  );
  
  if (isDuplicate) {
    alert('동일한 대출 정보가 이미 존재합니다.');
    return;
  }
  
  loans.push(loan);
  renderPropertyLoans();
  
  // 입력 필드 초기화
  $('#propertyLoanOrg').value = '';
  $('#propertyLoanPurpose').value = '';
  $('#propertyLoanRate').value = '';
  $('#propertyLoanMaturity').value = '';
});

function renderPropertyLoans() {
  const ul = $('#propertyLoanList');
  ul.innerHTML = '';
  for (const loan of loans) {
    const li = document.createElement('li');
    li.textContent = `${loan.type} | ${loan.org} | ${loan.purpose} | ${loan.rate}% | ${loan.maturity}`;
    ul.appendChild(li);
  }
}
// 새로운 버튼 이벤트들
bindClick('#goToLoans', () => show('#loans'));

// 대시보드 버튼 이벤트들
bindClick('#addNewProperty', () => {
  show('#property');
});

bindClick('#addNewLoan', () => {
  show('#loans');
});

bindClick('#refreshAssets', () => {
  loadDashboard();
});

bindClick('#refreshLoans', () => {
  loadDashboard();
});

bindClick('#editProfile', () => {
  show('#profile');
});

bindClick('#generateMyReport', () => {
  alert('리포트 생성 기능은 추후 구현 예정입니다.');
});

bindClick('#logout', () => {
  session.clear();
  props.length = 0;
  loans.length = 0;
  show('#landing');
});

// 대시보드 대출 조건 조회
bindClick('#checkMyLoanConditions', async () => {
  const button = $('#checkMyLoanConditions');
  const originalText = button.textContent;
  
  try {
    button.textContent = '조회 중...';
    button.classList.add('loading');
    
    const currentSession = session.get() || {};
    const profile = currentSession.profile || {};
    
    // 현재 사용자의 자산과 대출 정보 가져오기
    const userAssets = currentSession.properties || props;
    const userLoans = currentSession.loans || loans;
    
    const queryParams = new URLSearchParams({
      income: profile.income || 0,
      jobType: profile.jobType || 'employee',
      properties: JSON.stringify(userAssets),
      loans: JSON.stringify(userLoans)
    });
    
    const response = await fetch(`/api/loan-conditions?${queryParams}`);
    if (!response.ok) {
      throw new Error(`API Error: ${response.status}`);
    }
    
    const data = await response.json();
    
    // 각 부동산의 지역 규제 상태 조회
    for (let i = 0; i < userAssets.length; i++) {
      const property = userAssets[i];
      if (property.address) {
        try {
          const regionResponse = await fetch(`/api/region-status?address=${encodeURIComponent(property.address)}`);
          if (regionResponse.ok) {
            const regionData = await regionResponse.json();
            property.regionStatus = regionData;
          }
        } catch (error) {
          console.error('Failed to get region status:', error);
        }
      }
    }
    
    displayMyLoanConditions(data);
    
  } catch (error) {
    console.error('Failed to check loan conditions:', error);
    alert('대출 조건 조회 중 오류가 발생했습니다: ' + error.message);
  } finally {
    button.textContent = originalText;
    button.classList.remove('loading');
  }
});

// 대시보드 대출 조건 표시
function displayMyLoanConditions(data) {
  const container = $('#myLoanConditionsResult');
  container.innerHTML = '';
  
  if (!data.conditions || data.conditions.length === 0) {
    container.innerHTML = '<p class="muted">등록된 금융기관이 없습니다.</p>';
    container.classList.remove('hidden');
    return;
  }
  
  // 부동산별 지역 규제 정보 표시
  const userAssets = session.get()?.properties || props;
  if (userAssets.length > 0) {
    const propertyInfo = document.createElement('div');
    propertyInfo.className = 'property-region-info';
    propertyInfo.innerHTML = '<h4>부동산 지역 규제 현황</h4>';
    
    userAssets.forEach((property, index) => {
      if (property.regionStatus) {
        const regionInfo = document.createElement('div');
        regionInfo.className = 'region-info-item';
        regionInfo.innerHTML = `
          <h5>${property.address} (${property.apt_name})</h5>
          <div class="region-status">
            <span class="status-badge ${property.regionStatus.regulated ? 'regulated' : 'non-regulated'}">
              ${property.regionStatus.regulated ? '규제지역' : '비규제지역'}
            </span>
            <span class="status-badge ${property.regionStatus.land_permit ? 'land-permit' : 'no-land-permit'}">
              ${property.regionStatus.land_permit ? '토지거래허가구역' : '일반지역'}
            </span>
            <span class="ltv-info">LTV 배수: ${property.regionStatus.ltv_multiplier}</span>
          </div>
        `;
        propertyInfo.appendChild(regionInfo);
      }
    });
    
    container.appendChild(propertyInfo);
  }
  
  data.conditions.forEach(condition => {
    const card = document.createElement('div');
    card.className = 'bank-condition-card';
    
    let conditionsHtml = '';
    condition.conditions.forEach(cond => {
      conditionsHtml += `<div class="condition-item">${cond}</div>`;
    });
    
    if (condition.eligibleProducts.length > 0) {
      conditionsHtml += `<div class="condition-item success">지원 상품: ${condition.eligibleProducts.join(', ')}</div>`;
    }
    
    card.innerHTML = `
      <h4>${condition.bankName}</h4>
      <div class="condition-item">DTI 적용: ${condition.dtiApplies ? '예' : '아니오'}</div>
      <div class="condition-item">DTI 상한: ${(condition.dtiCap * 100).toFixed(1)}%</div>
      <div class="condition-item">DSR 상한: ${(condition.dsrCap * 100).toFixed(1)}%</div>
      ${conditionsHtml}
      ${condition.maxLoanAmount > 0 ? `<div class="max-loan-amount">최대 대출 가능 금액: ${condition.maxLoanAmount.toLocaleString()}원</div>` : ''}
    `;
    
    container.appendChild(card);
  });
  
  container.classList.remove('hidden');
}

// 부동산 섹션의 정보추가 버튼
bindClick('#addMoreInfo', () => {
  console.log('+ 정보추가 버튼 클릭됨');
  // 부동산 입력 폼 초기화
  $('#addr').value = '';
  $('#addrJibun').value = '';
  $('#addrRoad').value = '';
  $('#aptName').value = '';
  $('#dong').value = '';
  $('#ho').value = '';
  $('#area').value = '';
  $('#kbManual').value = '';
  $('#propertyLoanSection').classList.add('hidden');
  $('#propertyActions').classList.add('hidden');
  $('#kbResult').textContent = '';
});

// 부동산 섹션의 완료 버튼
bindClick('#completeInput', () => {
  console.log('완료 버튼 클릭됨');
  showSummary();
});
bindClick('#addMorePropertyLoans', () => {
  // 부동산 섹션의 대출 입력 폼 초기화
  $('#propertyLoanOrg').value = '';
  $('#propertyLoanPurpose').value = '';
  $('#propertyLoanRate').value = '';
  $('#propertyLoanMaturity').value = '';
});
bindClick('#addMoreLoans', () => {
  // 대출 입력 폼 초기화
  $('#loanOrg').value = '';
  $('#loanPurpose').value = '';
  $('#loanRate').value = '';
  $('#loanMaturity').value = '';
});
bindClick('#goToSummary', () => showSummary());
// 이벤트 핸들러는 document.addEventListener에서 처리됨

function showSummary() {
  // 부동산 요약 테이블 업데이트
  const tb = $('#summaryPropTable tbody');
  tb.innerHTML = '';
  for (const p of props) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${p.type}</td><td>${p.address}</td><td>${p.apt_name}</td><td>${p.dong}</td><td>${p.ho}</td><td>${p.exclusive_area_m2}</td><td>${p.kb_price}</td><td>${p.asof_date}</td>`;
    tb.appendChild(tr);
  }
  
  // 대출 요약 테이블 업데이트
  const loanTb = $('#summaryLoanTable tbody');
  loanTb.innerHTML = '';
  for (const loan of loans) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${loan.type}</td><td>${loan.org}</td><td>${loan.purpose}</td><td>${loan.rate}</td><td>${loan.maturity}</td>`;
    loanTb.appendChild(tr);
  }
  
  show('#summary');
}

// 대출 조건 조회 함수
async function checkLoanConditions() {
  const button = $('#checkLoanConditions');
  const originalText = button.textContent;
  
  try {
    button.textContent = '조회 중...';
    button.classList.add('loading');
    
    // 사용자 프로필 정보 수집
    const session = session.get() || {};
    const profile = session.profile || {};
    
    const queryParams = new URLSearchParams({
      income: profile.income || 0,
      jobType: profile.jobType || 'employee',
      properties: JSON.stringify(props),
      loans: JSON.stringify(loans)
    });
    
    const response = await fetch(`/api/loan-conditions?${queryParams}`);
    if (!response.ok) {
      throw new Error(`API Error: ${response.status}`);
    }
    
    const data = await response.json();
    
    // 각 부동산의 지역 규제 상태 조회
    for (let i = 0; i < props.length; i++) {
      const property = props[i];
      if (property.address) {
        try {
          const regionResponse = await fetch(`/api/region-status?address=${encodeURIComponent(property.address)}`);
          if (regionResponse.ok) {
            const regionData = await regionResponse.json();
            property.regionStatus = regionData;
          }
        } catch (error) {
          console.error('Failed to get region status:', error);
        }
      }
    }
    
    displayLoanConditions(data);
    
  } catch (error) {
    console.error('Failed to check loan conditions:', error);
    alert('대출 조건 조회 중 오류가 발생했습니다: ' + error.message);
  } finally {
    button.textContent = originalText;
    button.classList.remove('loading');
  }
}

function displayLoanConditions(data) {
  const container = $('#loanConditionsResult');
  container.innerHTML = '';
  
  if (!data.conditions || data.conditions.length === 0) {
    container.innerHTML = '<p class="muted">등록된 금융기관이 없습니다.</p>';
    container.classList.remove('hidden');
    return;
  }
  
  // 부동산별 지역 규제 정보 표시
  if (props.length > 0) {
    const propertyInfo = document.createElement('div');
    propertyInfo.className = 'property-region-info';
    propertyInfo.innerHTML = '<h4>부동산 지역 규제 현황</h4>';
    
    props.forEach((property, index) => {
      if (property.regionStatus) {
        const regionInfo = document.createElement('div');
        regionInfo.className = 'region-info-item';
        regionInfo.innerHTML = `
          <h5>${property.address} (${property.apt_name})</h5>
          <div class="region-status">
            <span class="status-badge ${property.regionStatus.regulated ? 'regulated' : 'non-regulated'}">
              ${property.regionStatus.regulated ? '규제지역' : '비규제지역'}
            </span>
            <span class="status-badge ${property.regionStatus.land_permit ? 'land-permit' : 'no-land-permit'}">
              ${property.regionStatus.land_permit ? '토지거래허가구역' : '일반지역'}
            </span>
            <span class="ltv-info">LTV 배수: ${property.regionStatus.ltv_multiplier}</span>
          </div>
        `;
        propertyInfo.appendChild(regionInfo);
      }
    });
    
    container.appendChild(propertyInfo);
  }
  
  data.conditions.forEach(condition => {
    const card = document.createElement('div');
    card.className = 'bank-condition-card';
    
    let conditionsHtml = '';
    condition.conditions.forEach(cond => {
      conditionsHtml += `<div class="condition-item">${cond}</div>`;
    });
    
    if (condition.eligibleProducts.length > 0) {
      conditionsHtml += `<div class="condition-item success">지원 상품: ${condition.eligibleProducts.join(', ')}</div>`;
    }
    
    card.innerHTML = `
      <h4>${condition.bankName}</h4>
      <div class="condition-item">DTI 적용: ${condition.dtiApplies ? '예' : '아니오'}</div>
      <div class="condition-item">DTI 상한: ${(condition.dtiCap * 100).toFixed(1)}%</div>
      <div class="condition-item">DSR 상한: ${(condition.dsrCap * 100).toFixed(1)}%</div>
      ${conditionsHtml}
      ${condition.maxLoanAmount > 0 ? `<div class="max-loan-amount">최대 대출 가능 금액: ${condition.maxLoanAmount.toLocaleString()}원</div>` : ''}
    `;
    
    container.appendChild(card);
  });
  
  container.classList.remove('hidden');
}


