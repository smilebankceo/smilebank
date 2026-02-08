const express = require('express');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const multer = require('multer');
const http = require('http');

const app = express();
const PORT = process.env.PORT || 4000;

// Middleware
// JSON body 크기 제한 증가 (이미지 Base64 전송을 위해)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static assets (public first), then app, then portals
app.use('/', express.static(path.join(__dirname, '..', 'public')));
app.use('/', express.static(path.join(__dirname, '..', 'app')));
app.use('/calculator', express.static(path.join(__dirname, '..', 'calculator')));
app.use('/customer-portal', express.static(path.join(__dirname, '..', 'customer-portal')));
app.use('/admin', express.static(path.join(__dirname, '..', 'admin')));
app.use('/', express.static(path.join(__dirname, '..')));

// 파일 업로드 설정 (Vercel에서는 /tmp만 쓰기 가능)
const uploadDest = process.env.VERCEL ? require('os').tmpdir() : path.join(__dirname, '..', 'upload', 'temp');
const upload = multer({ 
  dest: uploadDest,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB 제한
});

// 메모리 스토리지 (multipart/form-data용)
const memoryStorage = multer.memoryStorage();
const uploadMemory = multer({ 
  storage: memoryStorage,
  limits: { 
    fileSize: 10 * 1024 * 1024, // 10MB 제한
    files: 10 // 최대 10개 파일
  }
});

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return [];
  const headers = lines[0].split(',').map(s => s.trim());
  return lines.slice(1).map(line => {
    const cols = line.split(',');
    const row = {};
    headers.forEach((h, i) => row[h] = (cols[i] || '').trim());
    return row;
  });
}

function loadKBCSV(p) {
  const raw = fs.readFileSync(p, 'utf8');
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return [];
  let [h1, h2, ...rest] = lines;
  const h1Trim = h1.trim();
  const h2Trim = (h2 || '').trim();
  const brokenHeader = /"구 평형\s*$/.test(h1Trim) && /(주택형\*0\.3025).*kb_price/.test(h2Trim);
  if (brokenHeader) {
    const merged = h1Trim.replace(/,\s*"구 평형\s*$/, '') + ',구 평형(주택형*0.3025), kb_price_1F, kb_price, kb_price_side';
    return parseCSV([merged, ...rest].join('\n'));
  }
  return parseCSV(raw);
}

function normName(s){ return (s||'').replace(/\s+/g,'').trim(); }

let kbCache = { asof: '', mtimeMs: 0, index: new Map() };
const kbDir = path.join(__dirname, '..', 'upload', 'data', 'kb');
let kbLatestPath = '';
const unitsDir = path.join(__dirname, '..', 'upload', 'data', 'units');
const publicDir = path.join(__dirname, '..', 'public');
const dataDir = path.join(__dirname, '..', 'data');
const ercRuleTemplatesPath = path.join(dataDir, 'erc_rule_templates.json');
const refinancingReviewsPath = path.join(dataDir, 'refinancing_reviews.json');
const { searchMortgageProducts } = require('./mortgage_engine');

function loadRefinancingReviews() {
  if (!fs.existsSync(refinancingReviewsPath)) {
    return { version: '1.0', updated_at: new Date().toISOString().slice(0, 10), reviews: [] };
  }
  try {
    const raw = fs.readFileSync(refinancingReviewsPath, 'utf8');
    const data = JSON.parse(raw);
    if (!Array.isArray(data.reviews)) data.reviews = [];
    return data;
  } catch {
    return { version: '1.0', updated_at: new Date().toISOString().slice(0, 10), reviews: [] };
  }
}

function saveRefinancingReviews(data) {
  const next = {
    version: data.version || '1.0',
    updated_at: new Date().toISOString().slice(0, 10),
    reviews: Array.isArray(data.reviews) ? data.reviews : []
  };
  fs.writeFileSync(refinancingReviewsPath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function loadErcRuleTemplates() {
  if (!fs.existsSync(ercRuleTemplatesPath)) {
    return { version: '1.0', updated_at: new Date().toISOString().slice(0, 10), templates: [] };
  }
  try {
    const raw = fs.readFileSync(ercRuleTemplatesPath, 'utf8');
    const data = JSON.parse(raw);
    if (!Array.isArray(data.templates)) data.templates = [];
    return data;
  } catch {
    return { version: '1.0', updated_at: new Date().toISOString().slice(0, 10), templates: [] };
  }
}

function saveErcRuleTemplates(data) {
  const next = {
    version: data.version || '1.0',
    updated_at: new Date().toISOString().slice(0, 10),
    templates: Array.isArray(data.templates) ? data.templates : []
  };
  fs.writeFileSync(ercRuleTemplatesPath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function normalizeTemplate(template) {
  const baseRate = Number(template.baseRate || 0);
  return {
    id: template.id || `rule_tpl_${Date.now()}`,
    ruleName: template.ruleName || '',
    lender: template.lender || '',
    productType: template.productType || 'MORTGAGE',
    ruleType: 'PRO_RATA_TIME',
    applyMonths: Number(template.applyMonths || 36),
    baseRate: Number.isFinite(baseRate) ? baseRate : 0,
    policies: Array.isArray(template.policies) ? template.policies : [],
    isActive: template.isActive !== false,
    memo: template.memo || ''
  };
}

function addMonths(date, months) {
  const d = new Date(date.getTime());
  const targetMonth = d.getMonth() + months;
  const day = d.getDate();
  const base = new Date(d.getFullYear(), targetMonth, 1);
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  base.setDate(Math.min(day, lastDay));
  return base;
}

function daysBetween(a, b) {
  return (b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24);
}

function buildPolicyKey(policy) {
  const percent = Number(policy.percent || 0).toFixed(4);
  const base = policy.baseAmountType || '';
  return `${policy.type}|${base}|${percent}`;
}

function previewErc(template, sample) {
  const appliedPolicies = [];
  const warnings = [];
  const startDate = sample.startDate ? new Date(sample.startDate) : null;
  const payoffDate = sample.payoffDate ? new Date(sample.payoffDate) : null;
  const originationAmount = Number(sample.originationAmount || 0);
  const currentBalance = Number(sample.currentBalance || 0);
  const payoffAmount = Number(sample.payoffAmount || 0) || currentBalance;
  const cumFreeUsedAmount = Number(sample.cumFreeUsedAmount || 0);

  let remainRatio = 0;
  if (startDate && payoffDate && !Number.isNaN(startDate.getTime()) && !Number.isNaN(payoffDate.getTime())) {
    const applyEndDate = addMonths(startDate, template.applyMonths || 36);
    const totalDays = daysBetween(startDate, applyEndDate);
    const remainDays = daysBetween(payoffDate, applyEndDate);
    remainRatio = totalDays > 0 ? Math.max(0, Math.min(1, remainDays / totalDays)) : 0;
  } else {
    warnings.push('startDate/payoffDate가 없어 remainRatio 계산 불가');
  }

  let chargeableAmount = payoffAmount;
  const policies = Array.isArray(template.policies) ? template.policies : [];

  policies.forEach((policy) => {
    if (policy.type === 'DISCOUNT_PERCENT') return;
    const baseAmount = policy.baseAmountType === 'ORIGINATION_AMOUNT' ? originationAmount : currentBalance;
    if (!baseAmount) {
      appliedPolicies.push({ type: policy.type, message: '기준금액 없음으로 스킵' });
      return;
    }
    const capAmount = baseAmount * Number(policy.percent || 0);
    if (policy.type === 'EVENT_FREE_CAP_PERCENT') {
      const freeAmount = Math.min(chargeableAmount, capAmount);
      chargeableAmount -= freeAmount;
      appliedPolicies.push({ type: policy.type, message: `면제 ${Math.round(freeAmount).toLocaleString('ko-KR')}원` });
    }
    if (policy.type === 'CUMULATIVE_FREE_CAP_PERCENT') {
      const remainCap = Math.max(0, capAmount - cumFreeUsedAmount);
      const freeAmount = Math.min(chargeableAmount, remainCap);
      chargeableAmount -= freeAmount;
      appliedPolicies.push({ type: policy.type, message: `누적 사용 ${Math.round(cumFreeUsedAmount).toLocaleString('ko-KR')}원, 면제 ${Math.round(freeAmount).toLocaleString('ko-KR')}원` });
    }
  });

  const feeBase = chargeableAmount * Number(template.baseRate || 0) * remainRatio;
  let fee = feeBase;
  policies.forEach((policy) => {
    if (policy.type !== 'DISCOUNT_PERCENT') return;
    const discount = fee * Number(policy.percent || 0);
    fee -= discount;
    appliedPolicies.push({ type: policy.type, message: `감면 ${Math.round(discount).toLocaleString('ko-KR')}원` });
  });

  return {
    chargedAmount: chargeableAmount,
    feeBase,
    fee,
    remainRatio,
    appliedPolicies,
    warnings
  };
}

function buildLatestKBIndex() {
  if (!fs.existsSync(kbDir)) return kbCache;
  const files = fs.readdirSync(kbDir).filter(f => /^KB_\d{8}\.csv$/.test(f));
  if (!files.length) return kbCache;
  files.sort();
  const latest = files[files.length - 1];
  const full = path.join(kbDir, latest);
  const stat = fs.statSync(full);
  if (stat.mtimeMs === kbCache.mtimeMs && kbCache.asof) return kbCache;
  const asof = (latest.match(/KB_(\d{8})\.csv/)||[])[1] || '';
  const rows = loadKBCSV(full);
  const index = new Map();
  for (const r of rows) {
    const name = r.apt_name || r.apartment_name || '';
    const area = parseFloat(r.exclusive_area_m2);
    if (!name || !Number.isFinite(area)) continue;
    const key = `${normName(name)}|${area.toFixed(2)}`;
    
    // 성능 향상을 위해 디버그 로그 제거
    
    index.set(key, { kb_price: r.kb_price || '', kb_price_1F: r.kb_price_1F || '', asof });
  }
  kbCache = { asof, mtimeMs: stat.mtimeMs, index };
  kbLatestPath = full;
  return kbCache;
}

// (API 제거) — 앱은 정적 CSV만 사용

// KB 페이지 라우트
app.get('/kb', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'kb', 'index.html'));
});

app.get('/kb/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'kb', 'index.html'));
});

// KB 경량 버전 페이지 라우트
app.get('/kb-lite', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'kb-lite', 'index.html'));
});

app.get('/kb-lite/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'kb-lite', 'index.html'));
});

// Calculator 페이지 라우트
app.get('/calculator', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'calculator', 'index.html'));
});

app.get('/calculator/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'calculator', 'index.html'));
});

// 대환 손익분기 페이지 라우트
app.get('/refinancing', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'app', 'refinancing.html'));
});

app.get('/refinancing/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'app', 'refinancing.html'));
});

// 최신 KB CSV를 그대로 전달
app.get('/kb/latest.csv', (req, res) => {
  const latest = buildLatestKBIndex();
  if (!kbLatestPath || !fs.existsSync(kbLatestPath)) return res.status(404).send('KB latest not found');
  if (latest?.asof) res.set('X-KB-ASOF', latest.asof);
  res.sendFile(kbLatestPath);
});

// Favicon (prevent 404 noise)
app.get('/favicon.ico', (req, res) => {
  // 1x1 transparent PNG
  const b64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9p+qQGsAAAAASUVORK5CYII=';
  const buf = Buffer.from(b64, 'base64');
  res.type('image/png').send(buf);
});

// 서버 시작 시 UNIT 인덱스 CSV 생성 (정적 제공)
function ensureDir(p){ if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true }); }
function normalizeSiName(si){
  const s = (si||'').trim();
  if (s === '서울시') return '서울특별시';
  return s;
}

function buildUnitsIndexCSV(){
  ensureDir(publicDir); ensureDir(path.join(publicDir, 'units'));
  const out = path.join(publicDir, 'units', 'index.csv');
  const rows = [];
  function parse(text){
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return [];
    const hs = lines[0].split(',').map(s=>s.trim());
    return lines.slice(1).map(l=>{ const c=l.split(','); const o={}; hs.forEach((h,i)=>o[h]=(c[i]||'').trim()); return o; });
  }
  function scan(dir){
    if (!fs.existsSync(dir)) return;
    const items = fs.readdirSync(dir);
    for (const it of items){
      const full = path.join(dir, it);
      const st = fs.statSync(full);
      if (st.isDirectory()) scan(full);
      else if (it.startsWith('UNIT_') && it.endsWith('.csv')){
        const data = parse(fs.readFileSync(full,'utf8'));
        for (const r of data){
          const area = r.exclusive_area_m2 || r.bldg_exclusive_area_m2 || '';
          const supplyArea =
            r.supply_area_m2 ||
            r.bldg_supply_area_m2 ||
            r.sale_area ||
            r['공급면적'] ||
            r['건축물대장'] ||
            '';
          if (!area) continue;
          const lotMain = (r.lot_main_no||'').toString().trim();
          const lotSub = (r.lot_sub_no||'').toString().trim();
          const lotNo = lotSub && lotSub !== '0' ? `${lotMain}-${lotSub}` : lotMain;
          const roadName = r.road_name||'';
          const bldgMain = (r.building_main_no||'').toString().trim();
          const zip = (r['우편번호'] || r['zip'] || r['postcode'] || r['post_code'] || '').toString().trim();
          rows.push({
            address_si: normalizeSiName(r.address_si||''), address_gu: r.address_gu||'', address_dong: r.address_dong||'',
            apartment_name: r.apartment_name||'', dong: r.dong||'', ho: r.ho||'',
            exclusive_area_m2: area, supply_area_m2: supplyArea,
            lot_no: lotNo, road_name: roadName, building_main_no: bldgMain, zip: zip,
            road_code: (r.road_code||'').toString().trim(), building_sub_no: (r.building_sub_no||'').toString().trim()
          });
        }
      }
    }
  }
  scan(unitsDir);
  const headers = ['address_si','address_gu','address_dong','apartment_name','dong','ho','exclusive_area_m2','supply_area_m2','lot_no','road_name','building_main_no','zip','road_code','building_sub_no'];
  const lines = [headers.join(',')].concat(rows.map(r=>headers.map(h=>r[h]||'').join(',')));
  fs.writeFileSync(out, lines.join('\n'), 'utf8');
}

// Vercel 서버리스에서는 파일 쓰기 불가 → 초기화 스킵 (로컬에서만 실행)
if (!process.env.VERCEL) {
  try { buildUnitsIndexCSV(); } catch (e) { console.warn('buildUnitsIndexCSV:', e.message); }
}

// 관리자 API 라우트
const rulesDir = path.join(__dirname, '..', 'rules');
const policyPath = path.join(rulesDir, 'policy.yaml');

// 관리자 인증 미들웨어
function authenticateAdmin(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (token === 'smilebank2025') {
    next();
  } else {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

// 고객관리용 인증 미들웨어
function authenticateCustomerManager(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (token === 'customer2025') {
    next();
  } else {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

// 관리자 로그인 API
app.post('/api/admin/login', (req, res) => {
  try {
    const { code } = req.body;
    if (code === 'smilebank2025') {
      res.json({ 
        success: true, 
        token: 'smilebank2025',
        message: 'Login successful' 
      });
    } else {
      res.status(401).json({ 
        success: false, 
        error: 'Invalid admin code' 
      });
    }
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: 'Login failed' 
    });
  }
});

// 금융기관 관리 API
app.get('/api/admin/banks', authenticateAdmin, (req, res) => {
  try {
    const banksPath = path.join(rulesDir, 'banks.yaml');
    if (!fs.existsSync(banksPath)) {
      // 기본 금융기관 데이터 제공
      const defaultBanks = [
        {
          code: 'kb',
          name: 'KB국민은행',
          dti_applies: false,
          dti_cap: 0.40,
          dsr_cap: 0.40,
          ltv_cap: 0.50,
          product_rules: {
            mortgage: {
              spread_bps: 80,
              prepayment_penalty: {
                period_months: 36,
                max_rate: 0.015
              }
            },
            jeonse_hug: {
              supports: true,
              remarks: "DTI 미적용"
            }
          }
        },
        {
          code: 'nh',
          name: 'NH농협은행',
          dti_applies: true,
          dti_cap: 0.40,
          dsr_cap: 0.40,
          ltv_cap: 0.50,
          product_rules: {
            jeonse_hug: {
              supports: true,
              remarks: "HUG DTI 40% 적용"
            }
          }
        },
        {
          code: 'sh',
          name: '신한은행',
          dti_applies: false,
          dti_cap: 0.40,
          dsr_cap: 0.40,
          ltv_cap: 0.50,
          product_rules: {
            refinance: {
              supports: true,
              min_reduction_bps: 30,
              remarks: "대환 가산금리 감면 프로모션(가변)"
            }
          }
        }
      ];
      return res.json({ banks: defaultBanks });
    }
    const content = fs.readFileSync(banksPath, 'utf8');
    const data = yaml.load(content);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load banks data' });
  }
});

app.post('/api/admin/banks', authenticateAdmin, (req, res) => {
  try {
    const { banks } = req.body;
    const banksPath = path.join(rulesDir, 'banks.yaml');
    
    const data = {
      version: '1.0',
      updated_at: new Date().toISOString().split('T')[0],
      notes: '기관별 DTI 적용, 내부 상한/가산/감점, 조기상환 규칙 템플릿',
      banks: banks
    };
    
    const yamlContent = yaml.dump(data, { 
      lineWidth: -1,
      noRefs: true,
      sortKeys: false 
    });
    
    fs.writeFileSync(banksPath, yamlContent, 'utf8');
    res.json({ success: true, message: 'Banks data saved successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save banks data' });
  }
});

// 대출규칙 관리 API
app.get('/api/admin/rules', authenticateAdmin, (req, res) => {
  try {
    const rulesPath = path.join(rulesDir, 'ltv_dti_dsr.yaml');
    if (!fs.existsSync(rulesPath)) {
      return res.json({});
    }
    const content = fs.readFileSync(rulesPath, 'utf8');
    const data = yaml.load(content);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load rules data' });
  }
});

// 정책(policy) 조회 API - 기본/우선 규제를 분리 제공 (UI 변경 없음)
app.get('/api/admin/policy', authenticateAdmin, (req, res) => {
  try {
    if (!fs.existsSync(policyPath)) {
      // 파일이 없으면 기본 템플릿 반환
      const fallback = {
        defaults: { dti_percent: 40, ltv_percent: 40 },
        dsr: { by_channel: { bank: 40, nonbank: 50 } },
        limits: {
          ltv_price_caps: {
            seoul: [
              { max_price: 1500000000, max_loan: 600000000 },
              { max_price: 2500000000, max_loan: 400000000 },
              { max_price: null,       max_loan: 200000000 }
            ],
            gyeonggi: [
              { max_price: 1500000000, max_loan: 600000000 },
              { max_price: 2500000000, max_loan: 400000000 },
              { max_price: null,       max_loan: 200000000 }
            ]
          }
        },
        rules: { regulated_areas: [] }
      };
      return res.json(fallback);
    }
    const content = fs.readFileSync(policyPath, 'utf8');
    const data = yaml.load(content) || {};
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load policy' });
  }
});

// 정책 저장 API (관리자 전용) - UI에서 편집한 정책을 저장
app.post('/api/admin/policy', authenticateAdmin, (req, res) => {
  try {
    const body = req.body || {};
    // 최소 유효성: 객체 형태여야 함
    if (typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Invalid policy format' });
    }
    // 메타 갱신
    const next = {
      // 메타 필드 없으면 기본 추가
      version: body.version || 1,
      updated_at: new Date().toISOString().slice(0,10),
      notes: body.notes || 'policy updated',
      ...body
    };
    const yamlContent = yaml.dump(next, { lineWidth: -1, noRefs: true, sortKeys: false });
    fs.writeFileSync(policyPath, yamlContent, 'utf8');
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save policy' });
  }
});

app.post('/api/admin/rules', authenticateAdmin, (req, res) => {
  try {
    const rulesData = req.body;
    const rulesPath = path.join(rulesDir, 'ltv_dti_dsr.yaml');
    
    // 기존 데이터 로드
    let existingData = {};
    if (fs.existsSync(rulesPath)) {
      const existingContent = fs.readFileSync(rulesPath, 'utf8');
      existingData = yaml.load(existingContent) || {};
    }
    
    // 새로운 데이터와 기존 데이터 병합
    const data = {
      version: '1.0',
      updated_at: new Date().toISOString().split('T')[0],
      ...existingData,
      ...rulesData,
      notes: '실제 운용 시 지역/주택수/용도별 세부 룰은 관리자 콘솔에서 업데이트'
    };
    
    const yamlContent = yaml.dump(data, { 
      lineWidth: -1,
      noRefs: true,
      sortKeys: false 
    });
    
    fs.writeFileSync(rulesPath, yamlContent, 'utf8');
    res.json({ success: true, message: 'Rules data saved successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save rules data' });
  }
});

// ERC 룰 템플릿 관리 API
app.get('/api/admin/erc-rule-templates', authenticateAdmin, (req, res) => {
  const { lender, active } = req.query;
  const data = loadErcRuleTemplates();
  let templates = data.templates || [];
  if (lender) templates = templates.filter(t => t.lender === lender);
  if (active === 'true') templates = templates.filter(t => t.isActive !== false);
  if (active === 'false') templates = templates.filter(t => t.isActive === false);
  res.json({ templates });
});

app.get('/api/admin/erc-rule-templates/:id', authenticateAdmin, (req, res) => {
  const data = loadErcRuleTemplates();
  const template = (data.templates || []).find(t => t.id === req.params.id);
  if (!template) return res.status(404).json({ error: 'template not found' });
  res.json({ template });
});

app.post('/api/admin/erc-rule-templates', authenticateAdmin, (req, res) => {
  const data = loadErcRuleTemplates();
  const next = normalizeTemplate(req.body || {});
  data.templates = (data.templates || []).concat(next);
  const saved = saveErcRuleTemplates(data);
  res.json({ template: next, templates: saved.templates });
});

app.put('/api/admin/erc-rule-templates/:id', authenticateAdmin, (req, res) => {
  const data = loadErcRuleTemplates();
  const idx = (data.templates || []).findIndex(t => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'template not found' });
  const updated = normalizeTemplate({ ...req.body, id: req.params.id });
  data.templates[idx] = updated;
  const saved = saveErcRuleTemplates(data);
  res.json({ template: updated, templates: saved.templates });
});

app.post('/api/admin/erc-rule-templates/:id/clone', authenticateAdmin, (req, res) => {
  const data = loadErcRuleTemplates();
  const tpl = (data.templates || []).find(t => t.id === req.params.id);
  if (!tpl) return res.status(404).json({ error: 'template not found' });
  const clone = normalizeTemplate({
    ...tpl,
    id: null,
    ruleName: `${tpl.ruleName || 'ERC 룰'} (복제)`
  });
  data.templates = (data.templates || []).concat(clone);
  saveErcRuleTemplates(data);
  res.json({ template: clone });
});

app.post('/api/admin/erc-rule-templates/preview', authenticateAdmin, (req, res) => {
  const template = normalizeTemplate(req.body?.template || {});
  const sample = req.body?.sample || {};
  const result = previewErc(template, sample);
  res.json(result);
});

// 대환 검토 저장/조회 API (관리자/고객 공용)
app.get('/api/refinancing/reviews', (req, res) => {
  const data = loadRefinancingReviews();
  res.json({ reviews: data.reviews || [] });
});

app.get('/api/refinancing/reviews/:id', (req, res) => {
  const data = loadRefinancingReviews();
  const review = (data.reviews || []).find((r) => r.id === req.params.id);
  if (!review) return res.status(404).json({ error: 'review not found' });
  res.json({ review });
});

app.post('/api/refinancing/reviews', (req, res) => {
  const data = loadRefinancingReviews();
  const payload = req.body || {};
  const id = payload.id || `review_${Date.now()}`;
  const now = new Date().toISOString();
  const reviews = data.reviews || [];
  const idx = reviews.findIndex((r) => r.id === id);
  const nextReview = {
    id,
    payload,
    createdAt: idx >= 0 ? reviews[idx].createdAt : now,
    updatedAt: now
  };
  if (idx >= 0) reviews[idx] = nextReview;
  else reviews.push(nextReview);
  const saved = saveRefinancingReviews({ ...data, reviews });
  res.json({ review: nextReview, reviews: saved.reviews });
});

app.put('/api/refinancing/reviews/:id', (req, res) => {
  const data = loadRefinancingReviews();
  const reviews = data.reviews || [];
  const idx = reviews.findIndex((r) => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'review not found' });
  const now = new Date().toISOString();
  const nextReview = {
    id: req.params.id,
    payload: req.body || {},
    createdAt: reviews[idx].createdAt || now,
    updatedAt: now
  };
  reviews[idx] = nextReview;
  const saved = saveRefinancingReviews({ ...data, reviews });
  res.json({ review: nextReview, reviews: saved.reviews });
});

// KB 시세 데이터 업로드 API
app.post('/api/admin/upload/kb', authenticateAdmin, upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const originalName = req.file.originalname;
    if (!originalName.endsWith('.csv')) {
      fs.unlinkSync(req.file.path); // 임시 파일 삭제
      return res.status(400).json({ error: 'Only CSV files are allowed' });
    }
    
    // 파일명을 날짜 형식으로 변경
    const today = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const newFileName = `KB_${today}.csv`;
    const targetPath = path.join(kbDir, newFileName);
    
    // 대상 디렉토리 확인
    if (!fs.existsSync(kbDir)) {
      fs.mkdirSync(kbDir, { recursive: true });
    }
    
    // 파일 이동
    fs.renameSync(req.file.path, targetPath);
    
    // 캐시 무효화
    kbCache = { asof: '', mtimeMs: 0, index: new Map() };
    
    res.json({ 
      success: true, 
      message: 'KB data uploaded successfully',
      filename: newFileName,
      uploadTime: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to upload KB data' });
  }
});

// 단지 정보 데이터 업로드 API
app.post('/api/admin/upload/units', authenticateAdmin, upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const originalName = req.file.originalname;
    if (!originalName.endsWith('.csv')) {
      fs.unlinkSync(req.file.path); // 임시 파일 삭제
      return res.status(400).json({ error: 'Only CSV files are allowed' });
    }
    
    // 파일명을 index.csv로 변경
    const targetPath = path.join(publicDir, 'units', 'index.csv');
    
    // 대상 디렉토리 확인
    const unitsPublicDir = path.join(publicDir, 'units');
    if (!fs.existsSync(unitsPublicDir)) {
      fs.mkdirSync(unitsPublicDir, { recursive: true });
    }
    
    // 파일 이동
    fs.renameSync(req.file.path, targetPath);
    
    res.json({ 
      success: true, 
      message: 'Units data uploaded successfully',
      uploadTime: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to upload units data' });
  }
});

// 금리 규칙 저장/조회 및 실행 금리 기록
const ratesPath = path.join(dataDir, 'rates.json');

app.get('/api/admin/rates', authenticateAdmin, (req, res) => {
  try {
    if (!fs.existsSync(ratesPath)) return res.json({ today: {}, bank_rules: [], executions: [] });
    const store = JSON.parse(fs.readFileSync(ratesPath, 'utf8')) || {};
    const qDate = (req.query.date||'').trim();
    let today = store.today || {};
    if (qDate && store.history && store.history[qDate]) {
      today = { date: qDate, ...store.history[qDate] };
    }
    res.json({ today, bank_rules: store.bank_rules || [], executions: store.executions || [] });
  } catch (e) {
    res.status(500).json({ error: 'Failed to load rates' });
  }
});

app.post('/api/admin/rates', authenticateAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const cur = fs.existsSync(ratesPath) ? JSON.parse(fs.readFileSync(ratesPath, 'utf8')) : {};
    const date = (body.today?.date || new Date().toISOString().slice(0,10));
    const next = {
      today: body.today || cur.today || {},
      bank_rules: body.bank_rules || cur.bank_rules || [],
      executions: cur.executions || [],
      history: cur.history || {}
    };
    // 히스토리 저장(중첩 구조 그대로 보관)
    next.history[date] = body.today || next.history[date] || {};
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(ratesPath, JSON.stringify(next, null, 2), 'utf8');
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed to save rates' });
  }
});

app.post('/api/admin/rates/execute', authenticateAdmin, (req, res) => {
  try {
    const body = req.body || {};
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    const cur = fs.existsSync(ratesPath) ? JSON.parse(fs.readFileSync(ratesPath, 'utf8')) : {};
    if (!Array.isArray(cur.executions)) cur.executions = [];
    cur.executions.unshift({
      ts: new Date().toISOString(),
      bank_code: body.bank_code || '',
      product: body.product || '',
      rate: Number(body.rate)
    });
    // 1000건 제한
    if (cur.executions.length > 1000) cur.executions = cur.executions.slice(0, 1000);
    fs.writeFileSync(ratesPath, JSON.stringify(cur, null, 2), 'utf8');
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed to record execution rate' });
  }
});

// 사용자 입력 저장 API (사용자용)
app.post('/api/user-submissions', (req, res) => {
  try {
    const body = req.body || {};
    const record = {
      timestamp: new Date().toISOString(),
      ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress || '',
      payload: body
    };

    const submissionsPath = path.join(dataDir, 'user_submissions.json');
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

    let arr = [];
    if (fs.existsSync(submissionsPath)) {
      try { arr = JSON.parse(fs.readFileSync(submissionsPath, 'utf8')); } catch { arr = []; }
    }
    arr.unshift(record);
    // 최대 1000건만 유지
    if (arr.length > 1000) arr = arr.slice(0, 1000);
    fs.writeFileSync(submissionsPath, JSON.stringify(arr, null, 2), 'utf8');

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to store submission' });
  }
});

// 사용자 입력 조회 API (관리자용)
app.get('/api/admin/user-submissions', authenticateAdmin, (req, res) => {
  try {
    const submissionsPath = path.join(dataDir, 'user_submissions.json');
    if (!fs.existsSync(submissionsPath)) return res.json({ items: [] });
    const arr = JSON.parse(fs.readFileSync(submissionsPath, 'utf8')) || [];
    // 최근 200건만 제공
    res.json({ items: arr.slice(0, 200) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load user submissions' });
  }
});

// 사용자 데이터 저장 API
app.post('/api/user-data', (req, res) => {
  try {
    const userData = req.body;
    const userId = userData.userId || 'anonymous';
    
    const userDataPath = path.join(dataDir, 'user_data.json');
    let allUserData = {};
    
    if (fs.existsSync(userDataPath)) {
      allUserData = JSON.parse(fs.readFileSync(userDataPath, 'utf8'));
    }
    
    allUserData[userId] = {
      ...userData,
      lastUpdated: new Date().toISOString()
    };
    
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    
    fs.writeFileSync(userDataPath, JSON.stringify(allUserData, null, 2), 'utf8');
    
    // customers.json에도 자동 저장
    try {
      const customersPath = path.join(dataDir, 'customers.json');
      let customersData = { customers: [] };
      
      if (fs.existsSync(customersPath)) {
        customersData = JSON.parse(fs.readFileSync(customersPath, 'utf8'));
      }
      
      // userData를 customer 형식으로 변환
      const customerId = userData.phone ? `customer_${userData.phone.replace(/\D/g, '')}` : userId;
      
      // phone 기준으로 기존 고객 찾기
      const existingIndex = customersData.customers.findIndex(c => c.phone === userData.phone);
      
      const customer = {
        id: existingIndex !== -1 ? customersData.customers[existingIndex].id : customerId,
        name: userData.name || '미입력',
        phone: userData.phone || '-',
        email: userData.email || '-',
        ssn: userData.rrn || '-',
        address: userData.properties && userData.properties.length > 0 
          ? userData.properties[0].address || '-'
          : '-',
        job: userData.profile?.jobType || '-',
        income: userData.profile?.income ? String(userData.profile.income) : '-',
        loanAmount: userData.loans && userData.loans.length > 0
          ? String(userData.loans.reduce((sum, loan) => {
              // 대출 금액 계산 (간단한 추정)
              const principal = 0; // 실제로는 대출 원금 필요
              return sum + principal;
            }, 0))
          : '-',
        loanProduct: userData.loans && userData.loans.length > 0 
          ? userData.loans[0].type || '-'
          : '-',
        loanPeriod: userData.loans && userData.loans.length > 0
          ? String(30) // 기본값
          : '-',
        loanRate: userData.loans && userData.loans.length > 0
          ? String(userData.loans[0].rate || '-')
          : '-',
        applicationDate: new Date().toISOString().split('T')[0],
        status: 'pending',
        reviewer: '-',
        dtiRatio: '-',
        dsrRatio: '-',
        creditRating: '-',
        collateral: userData.properties && userData.properties.length > 0
          ? userData.properties[0].apt_name || '-'
          : '-',
        collateralValue: userData.properties && userData.properties.length > 0
          ? userData.properties[0].kb_price || '-'
          : '-',
        memo: JSON.stringify({
          properties: userData.properties || [],
          loans: userData.loans || [],
          profile: userData.profile || {}
        }),
        created_at: existingIndex !== -1 
          ? customersData.customers[existingIndex].created_at 
          : new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      
      if (existingIndex !== -1) {
        // 기존 고객 업데이트
        customersData.customers[existingIndex] = customer;
      } else {
        // 신규 고객 추가
        customersData.customers.push(customer);
      }
      
      fs.writeFileSync(customersPath, JSON.stringify(customersData, null, 2), 'utf8');
    } catch (customerError) {
      console.error('Failed to sync to customers.json:', customerError);
      // customers 저장 실패해도 user-data는 성공한 것으로 처리
    }
    
    res.json({ success: true, message: 'User data saved successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save user data' });
  }
});

// 사용자 데이터 조회 API
app.get('/api/user-data/:userId', (req, res) => {
  try {
    const userId = req.params.userId;
    const userDataPath = path.join(dataDir, 'user_data.json');
    
    if (!fs.existsSync(userDataPath)) {
      return res.json({ userData: null });
    }
    
    const allUserData = JSON.parse(fs.readFileSync(userDataPath, 'utf8'));
    const userData = allUserData[userId] || null;
    
    res.json({ userData });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load user data' });
  }
});

// 모든 사용자 데이터 조회 API (관리자용)
app.get('/api/admin/all-users', authenticateAdmin, (req, res) => {
  try {
    const userDataPath = path.join(dataDir, 'user_data.json');
    
    if (!fs.existsSync(userDataPath)) {
      return res.json({ users: [] });
    }
    
    const allUserData = JSON.parse(fs.readFileSync(userDataPath, 'utf8'));
    const users = Object.entries(allUserData).map(([userId, data]) => ({
      userId,
      ...data
    }));
    
    res.json({ users });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load all users data' });
  }
});

// 데이터 상태 조회 API
app.get('/api/admin/data-status', authenticateAdmin, (req, res) => {
  try {
    const kbFiles = fs.existsSync(kbDir) ? 
      fs.readdirSync(kbDir).filter(f => /^KB_\d{8}\.csv$/.test(f)) : [];
    
    const latestKbFile = kbFiles.length > 0 ? 
      kbFiles.sort().pop() : null;
    
    const kbStats = latestKbFile ? 
      fs.statSync(path.join(kbDir, latestKbFile)) : null;
    
    const unitsFile = path.join(publicDir, 'units', 'index.csv');
    const unitsStats = fs.existsSync(unitsFile) ? 
      fs.statSync(unitsFile) : null;
    
    res.json({
      kb: {
        filename: latestKbFile,
        lastModified: kbStats ? kbStats.mtime.toISOString() : null,
        size: kbStats ? kbStats.size : 0
      },
      units: {
        filename: 'index.csv',
        lastModified: unitsStats ? unitsStats.mtime.toISOString() : null,
        size: unitsStats ? unitsStats.size : 0
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to get data status' });
  }
});

// 변경 이력 API
app.get('/api/admin/changelog', authenticateAdmin, (req, res) => {
  try {
    const changelogPath = path.join(__dirname, '..', 'data', 'changelog.json');
    let changelog = [];
    
    if (fs.existsSync(changelogPath)) {
      const content = fs.readFileSync(changelogPath, 'utf8');
      changelog = JSON.parse(content);
    }
    
    res.json(changelog);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load changelog' });
  }
});

app.post('/api/admin/changelog', authenticateAdmin, (req, res) => {
  try {
    const { action } = req.body;
    const changelogPath = path.join(__dirname, '..', 'data', 'changelog.json');
    const dataDir = path.dirname(changelogPath);
    
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    
    let changelog = [];
    if (fs.existsSync(changelogPath)) {
      const content = fs.readFileSync(changelogPath, 'utf8');
      changelog = JSON.parse(content);
    }
    
    changelog.unshift({
      timestamp: new Date().toISOString(),
      action: action,
      admin: 'admin' // 실제로는 인증된 관리자 정보 사용
    });
    
    // 최근 100개만 유지
    changelog = changelog.slice(0, 100);
    
    fs.writeFileSync(changelogPath, JSON.stringify(changelog, null, 2), 'utf8');
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save changelog' });
  }
});

// 지역 규제 관리 API
app.get('/api/admin/regions', authenticateAdmin, (req, res) => {
  try {
    const regionsPath = path.join(rulesDir, 'regions.yaml');
    if (!fs.existsSync(regionsPath)) {
      return res.json({
        templates: {
          metropolitan: { name: "수도권", regulated: true, land_permit: true, ltv_multiplier: 0.5 },
          metropolitan_city: { name: "광역시", regulated: true, land_permit: false, ltv_multiplier: 0.6 },
          general: { name: "일반시/군", regulated: false, land_permit: false, ltv_multiplier: 0.7 }
        },
        regions: {},
        exceptions: []
      });
    }
    const content = fs.readFileSync(regionsPath, 'utf8');
    console.log('YAML content length:', content.length);
    console.log('First 200 chars:', content.substring(0, 200));
    const data = yaml.load(content);

    // 전북특별자치도 세부 동/면/읍 자동 주입 (regions.yaml에 비어있을 경우)
    let injected = false;
    try {
      const legalDir = path.join(__dirname, '..', 'upload', 'data', 'legal_dong');
      const jeonbukFile = path.join(legalDir, '전북특별자치도.txt');
      if (data && data.regions && data.regions.jeonbuk && !data.regions.jeonbuk.districts) {
        if (fs.existsSync(jeonbukFile)) {
          const raw = fs.readFileSync(jeonbukFile, 'utf8');
          const lines = raw.split(/\r?\n/);
          const districts = {};
          let currentTitle = '';
          let buffer = '';
          function commit() {
            if (!currentTitle) return;
            const code = `d${Object.keys(districts).length + 1}`; // 내부 키는 단순 증가 코드로 생성
            const items = buffer.split(',').map(s => s.trim()).filter(Boolean);
            districts[code] = { name: currentTitle, ltv_multiplier: 1, dongs: items };
          }
          for (const line of lines) {
            const t = (line || '').trim();
            if (!t) continue;
            if (t.startsWith('■')) {
              // 새 구/군 시작 (도 타이틀 제외)
              const title = t.replace(/^■+\s*/, '').replace(/\s*■+$/, '').trim();
              if (title.endsWith('특별자치도') || title.endsWith('광역시') || title.endsWith('도')) {
                // 최상위 타이틀은 건너뜀
                continue;
              }
              // 이전 구/군 커밋
              commit();
              currentTitle = title;
              buffer = '';
            } else {
              // 항목 라인(콤마 구분 리스트)
              buffer = buffer ? (buffer + ' ' + t) : t;
            }
          }
          commit();
          if (Object.keys(districts).length > 0) {
            data.regions.jeonbuk.districts = districts;
            injected = true;
          }
        }
      }
    } catch (_) {}

    console.log('Parsed data keys:', Object.keys(data));
    // 주입되었으면 파일에도 즉시 반영하여 이후 로드에서도 동일 동작
    if (injected) {
      try {
        const yamlContent = yaml.dump(data, { lineWidth: -1, noRefs: true, sortKeys: false });
        fs.writeFileSync(regionsPath, yamlContent, 'utf8');
      } catch (_) {}
    }
    res.json(data);
  } catch (error) {
    console.error('Error loading regions:', error);
    res.status(500).json({ error: 'Failed to load regions data' });
  }
});

app.post('/api/admin/regions', authenticateAdmin, (req, res) => {
  try {
    const regionsData = req.body;
    const regionsPath = path.join(rulesDir, 'regions.yaml');
    
    const data = {
      version: '1.0',
      updated_at: new Date().toISOString().split('T')[0],
      notes: '지역별 규제지역/토지거래허가구역 설정',
      ...regionsData
    };
    
    const yamlContent = yaml.dump(data, { 
      lineWidth: -1,
      noRefs: true,
      sortKeys: false 
    });
    
    fs.writeFileSync(regionsPath, yamlContent, 'utf8');
    res.json({ success: true, message: 'Regions data saved successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save regions data' });
  }
});

// 전세대출 한도 설정 조회 API (관리자 전용)
app.get('/api/admin/jeonse-limit', authenticateAdmin, (req, res) => {
  try {
    const jeonseLimitPath = path.join(dataDir, 'jeonse_limit_settings.json');
    if (fs.existsSync(jeonseLimitPath)) {
      const data = JSON.parse(fs.readFileSync(jeonseLimitPath, 'utf8'));
      if (data.hfJeonseRatio === undefined) data.hfJeonseRatio = 0;
      if (data.hugJeonseRatio === undefined) data.hugJeonseRatio = 0;
      res.json({ success: true, data });
    } else {
      // 기본값 반환
      res.json({ 
        success: true, 
        data: {
          hfDebtRate: 27,
          hugDebtRate: 5.5,
          sgiDebtRate: 5.5,
          hfJeonseRatio: 0,
          hugJeonseRatio: 0
        }
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to load jeonse limit settings' });
  }
});

// 전세대출 한도 설정 저장 API (관리자 전용)
app.post('/api/admin/jeonse-limit', authenticateAdmin, (req, res) => {
  try {
    const { hfDebtRate, hugDebtRate, sgiDebtRate, hfJeonseRatio, hugJeonseRatio } = req.body;
    const hfJR = Number(hfJeonseRatio);
    const hugJR = Number(hugJeonseRatio);
    const jeonseLimitPath = path.join(dataDir, 'jeonse_limit_settings.json');
    let existing = {};
    if (fs.existsSync(jeonseLimitPath)) {
      try {
        existing = JSON.parse(fs.readFileSync(jeonseLimitPath, 'utf8')) || {};
      } catch (_) {
        existing = {};
      }
    }
    
    if (typeof hfDebtRate !== 'number' || typeof hugDebtRate !== 'number' || typeof sgiDebtRate !== 'number') {
      return res.status(400).json({ error: 'Invalid rate values' });
    }
    
    if (hfDebtRate < 0 || hfDebtRate > 100 || hugDebtRate < 0 || hugDebtRate > 100 || sgiDebtRate < 0 || sgiDebtRate > 100) {
      return res.status(400).json({ error: 'Rate values must be between 0 and 100' });
    }
    
    if ((hfJeonseRatio !== null && hfJeonseRatio !== undefined && (!Number.isFinite(hfJR) || hfJR < 0 || hfJR > 100)) ||
        (hugJeonseRatio !== null && hugJeonseRatio !== undefined && (!Number.isFinite(hugJR) || hugJR < 0 || hugJR > 100))) {
      return res.status(400).json({ error: 'Jeonse ratio values must be between 0 and 100' });
    }
    
    const data = {
      ...existing,
      hfDebtRate,
      hugDebtRate,
      sgiDebtRate,
      updated_at: new Date().toISOString()
    };
    
    // 전월세 전환율: 전달된 값이 숫자면 사용, 아니면 기존 값(없으면 0)
    data.hfJeonseRatio = Number.isFinite(hfJR)
      ? hfJR
      : (existing.hfJeonseRatio !== undefined ? existing.hfJeonseRatio : 0);
    data.hugJeonseRatio = Number.isFinite(hugJR)
      ? hugJR
      : (existing.hugJeonseRatio !== undefined ? existing.hugJeonseRatio : 0);
    
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    
    // 설정 저장 경로는 상단에서 선언한 jeonseLimitPath를 재사용
    fs.writeFileSync(jeonseLimitPath, JSON.stringify(data, null, 2), 'utf8');
    res.json({ success: true, message: 'Jeonse limit settings saved successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save jeonse limit settings' });
  }
});

// 전세대출 한도 설정 조회 API (공개 - 계산기에서 사용)
app.get('/api/jeonse-limit', (req, res) => {
  try {
    const jeonseLimitPath = path.join(dataDir, 'jeonse_limit_settings.json');
    if (fs.existsSync(jeonseLimitPath)) {
      const data = JSON.parse(fs.readFileSync(jeonseLimitPath, 'utf8'));
      if (data.hfJeonseRatio === undefined) data.hfJeonseRatio = 0;
      if (data.hugJeonseRatio === undefined) data.hugJeonseRatio = 0;
      res.json({ success: true, data });
    } else {
      // 기본값 반환
      res.json({ 
        success: true, 
        data: {
          hfDebtRate: 27,
          hugDebtRate: 5.5,
          sgiDebtRate: 5.5,
          hfJeonseRatio: 0,
          hugJeonseRatio: 0
        }
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to load jeonse limit settings' });
  }
});

const MORTGAGE_BENEFIT_KEYS = ['salary50w', 'autoTransfer3', 'savings10w'];

function getMortgageBenefitDefaults() {
  const rates = {
    salary50w: 0.1,
    autoTransfer3: 0.1,
    savings10w: 0.1
  };
  const banks = {
    salary50w: [],
    autoTransfer3: [],
    savings10w: []
  };
  return { ...rates, banks };
}

// 담보대출 우대금리 설정 조회 (관리자) - 전체 데이터는 mortgage_benefit_full.json 사용
const MORTGAGE_BENEFIT_FULL_PATH = path.join(dataDir, 'mortgage_benefit_full.json');
const MORTGAGE_BENEFIT_LEGACY_PATH = path.join(dataDir, 'mortgage_benefit_settings.json');

app.get('/api/admin/mortgage-benefits', authenticateAdmin, (req, res) => {
  try {
    const defaults = getMortgageBenefitDefaults();
    const allowedKeys = (obj) => {
      if (!obj || typeof obj !== 'object') return obj;
      const out = {};
      for (const k of Object.keys(obj)) {
        if (MORTGAGE_BENEFIT_KEYS.includes(k) || (typeof k === 'string' && k.startsWith('custom_'))) {
          out[k] = obj[k];
        }
      }
      return out;
    };
    if (fs.existsSync(MORTGAGE_BENEFIT_FULL_PATH)) {
      const raw = JSON.parse(fs.readFileSync(MORTGAGE_BENEFIT_FULL_PATH, 'utf8'));
      const data = {};
      data.banks = allowedKeys(raw.banks) || { ...defaults.banks };
      data.benefitTitles = allowedKeys(raw.benefitTitles) || {};
      data.hiddenBenefits = Array.isArray(raw.hiddenBenefits) ? raw.hiddenBenefits.filter((k) => MORTGAGE_BENEFIT_KEYS.includes(k) || (typeof k === 'string' && k.startsWith('custom_'))) : [];
      data.benefitOrder = Array.isArray(raw.benefitOrder) ? raw.benefitOrder.filter((k) => MORTGAGE_BENEFIT_KEYS.includes(k) || (typeof k === 'string' && k.startsWith('custom_'))) : [];
      MORTGAGE_BENEFIT_KEYS.forEach((k) => {
        data[k] = Number(raw[k]) >= 0 && Number(raw[k]) <= 1 ? Number(raw[k]) : defaults[k];
      });
      Object.keys(raw).filter((k) => typeof k === 'string' && k.startsWith('custom_') && Number.isFinite(Number(raw[k]))).forEach((k) => { data[k] = Number(raw[k]); });
      data.updated_at = raw.updated_at;
      return res.json({ success: true, data });
    }
    let data = null;
    if (fs.existsSync(MORTGAGE_BENEFIT_LEGACY_PATH)) {
      try {
        data = JSON.parse(fs.readFileSync(MORTGAGE_BENEFIT_LEGACY_PATH, 'utf8'));
        data = { banks: allowedKeys(data.banks) || { ...defaults.banks }, benefitTitles: allowedKeys(data.benefitTitles) || {}, hiddenBenefits: [], benefitOrder: [], ...defaults, updated_at: data.updated_at };
        MORTGAGE_BENEFIT_KEYS.forEach((k) => { data[k] = defaults[k]; });
      } catch (_) { data = null; }
    }
    if (!data || typeof data !== 'object') {
      data = getMortgageBenefitDefaults();
      data.benefitTitles = {};
      data.hiddenBenefits = [];
    }
    if (!data.banks || typeof data.banks !== 'object') data.banks = { ...defaults.banks };
    if (!data.benefitTitles || typeof data.benefitTitles !== 'object') data.benefitTitles = {};
    if (!Array.isArray(data.hiddenBenefits)) data.hiddenBenefits = [];
    const out = { banks: allowedKeys(data.banks), benefitTitles: allowedKeys(data.benefitTitles), hiddenBenefits: data.hiddenBenefits, benefitOrder: Array.isArray(data.benefitOrder) ? data.benefitOrder : [], updated_at: data.updated_at };
    MORTGAGE_BENEFIT_KEYS.forEach((k) => { out[k] = Number(data[k]) >= 0 && Number(data[k]) <= 1 ? Number(data[k]) : defaults[k]; });
    Object.keys(data).filter((k) => typeof k === 'string' && k.startsWith('custom_') && Number.isFinite(Number(data[k]))).forEach((k) => { out[k] = Number(data[k]); });
    res.json({ success: true, data: out });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load mortgage benefit settings' });
  }
});

// 담보대출 우대금리 설정 저장 (관리자) - 전체 데이터는 mortgage_benefit_full.json 에만 저장
app.post('/api/admin/mortgage-benefits', authenticateAdmin, (req, res) => {
  try {
    let payload = req.body && typeof req.body === 'object' ? req.body : {};
    const defaults = getMortgageBenefitDefaults();

    let existing = null;
    if (fs.existsSync(MORTGAGE_BENEFIT_FULL_PATH)) {
      try {
        existing = JSON.parse(fs.readFileSync(MORTGAGE_BENEFIT_FULL_PATH, 'utf8'));
        if (!existing || typeof existing !== 'object') existing = null;
      } catch (_) { existing = null; }
    }
    if (!existing && fs.existsSync(MORTGAGE_BENEFIT_LEGACY_PATH)) {
      try {
        existing = JSON.parse(fs.readFileSync(MORTGAGE_BENEFIT_LEGACY_PATH, 'utf8'));
        if (!existing || typeof existing !== 'object') existing = null;
      } catch (_) { existing = null; }
    }

    const payloadHasBanks = payload.banks && typeof payload.banks === 'object' && Object.keys(payload.banks).length > 0;
    if (!payloadHasBanks && existing && existing.banks && typeof existing.banks === 'object') {
      payload = { ...payload, banks: existing.banks };
    }
    if (!payload.benefitTitles && existing && existing.benefitTitles && typeof existing.benefitTitles === 'object') {
      payload = { ...payload, benefitTitles: existing.benefitTitles };
    }
    if (!Array.isArray(payload.hiddenBenefits) && existing && Array.isArray(existing.hiddenBenefits)) {
      payload = { ...payload, hiddenBenefits: existing.hiddenBenefits };
    }

    const out = {};
    out.banks = {};
    out.benefitTitles = {};
    out.hiddenBenefits = [];
    const allowedOrder = (k) => MORTGAGE_BENEFIT_KEYS.includes(k) || (typeof k === 'string' && k.startsWith('custom_'));
    if (Array.isArray(payload.benefitOrder) && payload.benefitOrder.length > 0) {
      out.benefitOrder = payload.benefitOrder.filter((k) => typeof k === 'string' && allowedOrder(k));
    } else if (existing && Array.isArray(existing.benefitOrder)) {
      out.benefitOrder = existing.benefitOrder.filter((k) => allowedOrder(k));
    } else {
      out.benefitOrder = [];
    }

    if (payload.banks && typeof payload.banks === 'object') {
      for (const key of Object.keys(payload.banks)) {
        out.banks[key] = Array.isArray(payload.banks[key])
          ? payload.banks[key].filter((b) => typeof b === 'string' && b.trim()).map((b) => b.trim())
          : [];
      }
    }
    if (payload.benefitTitles && typeof payload.benefitTitles === 'object') {
      for (const key of Object.keys(payload.benefitTitles)) {
        out.benefitTitles[key] = String(payload.benefitTitles[key]);
      }
    }
    if (Array.isArray(payload.hiddenBenefits)) {
      out.hiddenBenefits = payload.hiddenBenefits.filter((k) => typeof k === 'string' && k.trim());
    }

    const allRateKeys = new Set([...MORTGAGE_BENEFIT_KEYS]);
    if (payload.banks && typeof payload.banks === 'object') {
      Object.keys(payload.banks).forEach((k) => allRateKeys.add(k));
    }
    Object.keys(payload).filter((k) => k !== 'banks' && k !== 'benefitTitles' && k !== 'hiddenBenefits' && k !== 'updated_at').forEach((k) => allRateKeys.add(k));

    for (const key of allRateKeys) {
      const value = Number(payload[key]);
      if (Number.isFinite(value) && value >= 0 && value <= 1) {
        out[key] = value;
      } else if (MORTGAGE_BENEFIT_KEYS.includes(key)) {
        out[key] = defaults[key] != null ? defaults[key] : 0.1;
      } else if (key.startsWith('custom_')) {
        out[key] = Number.isFinite(value) && value >= 0 && value <= 1 ? value : 0.1;
      }
    }

    if (existing && existing.banks && typeof existing.banks === 'object') {
      for (const k of Object.keys(existing.banks)) {
        if (Object.prototype.hasOwnProperty.call(out.banks, k)) continue;
        if (MORTGAGE_BENEFIT_KEYS.includes(k)) {
          out.banks[k] = Array.isArray(existing.banks[k]) ? existing.banks[k] : [];
        }
      }
    }
    if (existing && existing.benefitTitles && typeof existing.benefitTitles === 'object') {
      for (const k of Object.keys(existing.benefitTitles)) {
        if (Object.prototype.hasOwnProperty.call(out.benefitTitles, k)) continue;
        if (MORTGAGE_BENEFIT_KEYS.includes(k)) {
          out.benefitTitles[k] = String(existing.benefitTitles[k]);
        }
      }
    }
    for (const key of MORTGAGE_BENEFIT_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(out.banks, key)) {
        out.banks[key] = Array.isArray(defaults.banks[key]) ? defaults.banks[key].slice() : [];
      }
      if (!Object.prototype.hasOwnProperty.call(out, key) || !Number.isFinite(out[key])) {
        out[key] = defaults[key] != null ? defaults[key] : 0.1;
      }
    }

    if (payloadHasBanks && payload.banks && typeof payload.banks === 'object') {
      const payloadBankKeys = new Set(Object.keys(payload.banks));
      for (const k of Object.keys(out.banks)) {
        if (k.startsWith('custom_') && !payloadBankKeys.has(k)) {
          delete out.banks[k];
        }
      }
      for (const k of Object.keys(out.benefitTitles)) {
        if (k.startsWith('custom_') && !payloadBankKeys.has(k)) {
          delete out.benefitTitles[k];
        }
      }
      for (const k of Object.keys(out)) {
        if (k.startsWith('custom_') && k !== 'banks' && k !== 'benefitTitles' && k !== 'hiddenBenefits' && k !== 'updated_at' && !payloadBankKeys.has(k)) {
          delete out[k];
        }
      }
    }

    if (Array.isArray(payload.removeKeys) && payload.removeKeys.length > 0) {
      const toRemove = new Set(payload.removeKeys.filter((k) => typeof k === 'string' && k.trim()));
      toRemove.forEach((k) => {
        delete out.banks[k];
        delete out.benefitTitles[k];
        if (k.startsWith('custom_')) delete out[k];
      });
    }

    const allowed = (k) => MORTGAGE_BENEFIT_KEYS.includes(k) || (typeof k === 'string' && k.startsWith('custom_'));
    for (const k of Object.keys(out.banks)) {
      if (!allowed(k)) delete out.banks[k];
    }
    for (const k of Object.keys(out.benefitTitles)) {
      if (!allowed(k)) delete out.benefitTitles[k];
    }
    for (const k of Object.keys(out)) {
      if (k !== 'banks' && k !== 'benefitTitles' && k !== 'hiddenBenefits' && k !== 'updated_at' && !allowed(k)) {
        delete out[k];
      }
    }
    out.hiddenBenefits = (out.hiddenBenefits || []).filter((k) => allowed(k));

    out.updated_at = new Date().toISOString();
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(MORTGAGE_BENEFIT_FULL_PATH, JSON.stringify(out, null, 2), 'utf8');
    res.json({ success: true, message: 'Mortgage benefit settings saved successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save mortgage benefit settings' });
  }
});

// 주담대 상품/규정/금리/수수료 설정 조회 (관리자)
app.get('/api/admin/mortgage-products', authenticateAdmin, (req, res) => {
  try {
    const filePath = path.join(rulesDir, 'mortgage_products.yaml');
    if (!fs.existsSync(filePath)) {
      return res.json({ success: true, raw: '' });
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    res.json({ success: true, raw });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load mortgage products' });
  }
});

// 주담대 상품/규정/금리/수수료 설정 저장 (관리자)
app.post('/api/admin/mortgage-products', authenticateAdmin, (req, res) => {
  try {
    const raw = (req.body?.raw || '').toString();
    if (!raw.trim()) {
      return res.status(400).json({ success: false, error: 'Empty YAML content' });
    }
    // YAML 파싱 검증
    const parsed = yaml.load(raw);
    if (!parsed || typeof parsed !== 'object') {
      return res.status(400).json({ success: false, error: 'Invalid YAML content' });
    }
    if (!fs.existsSync(rulesDir)) fs.mkdirSync(rulesDir, { recursive: true });
    const filePath = path.join(rulesDir, 'mortgage_products.yaml');
    fs.writeFileSync(filePath, raw, 'utf8');
    res.json({ success: true, message: 'Mortgage products saved successfully' });
  } catch (error) {
    res.status(400).json({ success: false, error: 'Invalid YAML format' });
  }
});

// 담보대출 우대금리 설정 조회 (공개) - full 파일 우선
app.get('/api/mortgage-benefits', (req, res) => {
  try {
    if (fs.existsSync(MORTGAGE_BENEFIT_FULL_PATH)) {
      const data = JSON.parse(fs.readFileSync(MORTGAGE_BENEFIT_FULL_PATH, 'utf8'));
      return res.json({ success: true, data });
    }
    if (fs.existsSync(MORTGAGE_BENEFIT_LEGACY_PATH)) {
      const data = JSON.parse(fs.readFileSync(MORTGAGE_BENEFIT_LEGACY_PATH, 'utf8'));
      return res.json({ success: true, data });
    }
    res.json({ success: true, data: getMortgageBenefitDefaults() });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load mortgage benefit settings' });
  }
});

// 지역 규제 상태 조회 API (사용자용)
app.get('/api/region-status', (req, res) => {
  try {
    const { address } = req.query;
    if (!address) {
      return res.status(400).json({ error: 'Address is required' });
    }

    const regionsPath = path.join(rulesDir, 'regions.yaml');
    if (!fs.existsSync(regionsPath)) {
      return res.json({
        regulated: false,
        land_permit: false,
        ltv_multiplier: 0.7
      });
    }

    const content = fs.readFileSync(regionsPath, 'utf8');
    const regionsData = yaml.load(content);
    
    // 주소에서 지역 코드 추출 (더 정확한 파싱)
    const addressParts = address.split(' ');
    const si = addressParts[0]?.replace('시', '').replace('도', '').replace('특별자치', '');
    const gu = addressParts[1]?.replace('구', '').replace('시', '').replace('군', '');
    
    // 지역 코드 매핑
    const regionMapping = {
      '서울': 'seoul',
      '경기': 'gyeonggi',
      '인천': 'incheon',
      '부산': 'busan',
      '대구': 'daegu',
      '대전': 'daejeon',
      '광주': 'gwangju',
      '울산': 'ulsan',
      '세종': 'sejong',
      '강원': 'gangwon',
      '충북': 'chungbuk',
      '충남': 'chungnam',
      '전북': 'jeonbuk',
      '전남': 'jeonnam',
      '경북': 'gyeongbuk',
      '경남': 'gyeongnam',
      '제주': 'jeju'
    };

    const regionCode = regionMapping[si];
    if (!regionCode) {
      return res.json({
        regulated: false,
        land_permit: false,
        ltv_multiplier: 0.7
      });
    }

    const region = regionsData.regions?.[regionCode];
    if (!region) {
      return res.json({
        regulated: false,
        land_permit: false,
        ltv_multiplier: 0.7
      });
    }

    // 템플릿에서 기본값 가져오기
    const template = regionsData.templates?.[region.template];
    let result = {
      regulated: region.regulated ?? template?.regulated ?? false,
      land_permit: region.land_permit ?? template?.land_permit ?? false,
      ltv_multiplier: template?.ltv_multiplier ?? 0.7
    };

    // 구/군별 세부 설정 확인
    if (gu && region.districts) {
      const districtMapping = {
        '강남': 'gangnam', '서초': 'seocho', '송파': 'songpa', '강동': 'gangdong',
        '강북': 'gangbuk', '강서': 'gangseo', '관악': 'gwanak', '광진': 'gwangjin',
        '구로': 'guro', '금천': 'geumcheon', '노원': 'nowon', '도봉': 'dobong',
        '동대문': 'dongdaemun', '동작': 'dongjak', '마포': 'mapo', '서대문': 'seodaemun',
        '성북': 'seongbuk', '성동': 'seongdong', '종로': 'jongno', '중구': 'jung',
        '중랑': 'jungnang', '양천': 'yangcheon', '영등포': 'yeongdeungpo', '용산': 'yongsan',
        '은평': 'eunpyeong',
        '수원': 'suwon', '성남': 'seongnam', '의정부': 'uijeongbu', '안양': 'anyang',
        '부천': 'bucheon', '광명': 'gwangmyeong', '평택': 'pyeongtaek', '동두천': 'dongducheon',
        '안산': 'ansan', '고양': 'goyang', '과천': 'gwacheon', '구리': 'guri',
        '군포': 'gunpo', '하남': 'hanam', '화성': 'hwaseong', '이천': 'icheon',
        '오산': 'osan', '양주': 'yangju', '여주': 'yeoju', '연천': 'yeoncheon',
        '용인': 'yongin', '양평': 'yangpyeong', '남양주': 'namyangju', '시흥': 'siheung',
        '김포': 'gimpo'
      };

      const districtCode = districtMapping[gu];
      if (districtCode && region.districts[districtCode]) {
        const district = region.districts[districtCode];
        result = {
          regulated: district.regulated ?? result.regulated,
          land_permit: district.land_permit ?? result.land_permit,
          ltv_multiplier: district.ltv_multiplier ?? result.ltv_multiplier
        };
      }
    }

    // 예외 지역 확인
    const exceptions = regionsData.exceptions || [];
    const exception = exceptions.find(ex => ex.region === regionCode);
    if (exception) {
      if (exception.overrides.regulated !== undefined) {
        result.regulated = exception.overrides.regulated;
      }
      if (exception.overrides.land_permit !== undefined) {
        result.land_permit = exception.overrides.land_permit;
      }
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get region status' });
  }
});
app.get('/api/loan-conditions', (req, res) => {
  try {
    const banksPath = path.join(rulesDir, 'banks.yaml');
    const rulesPath = path.join(rulesDir, 'ltv_dti_dsr.yaml');
    const policyFile = policyPath;
    
    let banksData = [];
    let rulesData = {};
    let policy = {};
    
    if (fs.existsSync(banksPath)) {
      const banksContent = fs.readFileSync(banksPath, 'utf8');
      const banksYaml = yaml.load(banksContent);
      banksData = banksYaml.banks || [];
    }
    if (fs.existsSync(policyFile)) {
      const policyContent = fs.readFileSync(policyFile, 'utf8');
      policy = yaml.load(policyContent) || {};
    }
    
    if (fs.existsSync(rulesPath)) {
      const rulesContent = fs.readFileSync(rulesPath, 'utf8');
      rulesData = yaml.load(rulesContent);
    }
    
    // 사용자 프로필 정보 (실제로는 요청에서 받아야 함)
    const userProfile = {
      income: parseFloat(req.query.income) || 0,
      jobType: req.query.jobType || 'employee',
      properties: JSON.parse(req.query.properties || '[]'),
      loans: JSON.parse(req.query.loans || '[]')
    };

    // 지역 코드 매핑 (간단화)
    const regionMapping = {
      '서울특별시': 'seoul', '서울': 'seoul',
      '경기도': 'gyeonggi', '경기': 'gyeonggi',
      '인천광역시': 'incheon', '인천': 'incheon',
      '부산광역시': 'busan', '부산': 'busan',
      '대구광역시': 'daegu', '대구': 'daegu',
      '대전광역시': 'daejeon', '대전': 'daejeon',
      '광주광역시': 'gwangju', '광주': 'gwangju',
      '울산광역시': 'ulsan', '울산': 'ulsan',
      '세종특별자치시': 'sejong', '세종': 'sejong',
      '강원특별자치도': 'gangwon', '강원': 'gangwon',
      '충청북도': 'chungbuk', '충북': 'chungbuk',
      '충청남도': 'chungnam', '충남': 'chungnam',
      '전북특별자치도': 'jeonbuk', '전북': 'jeonbuk',
      '전라남도': 'jeonnam', '전남': 'jeonnam',
      '경상북도': 'gyeongbuk', '경북': 'gyeongbuk',
      '경상남도': 'gyeongnam', '경남': 'gyeongnam',
      '제주특별자치도': 'jeju', '제주': 'jeju'
    };

    function detectRegionAndDistrict(property) {
      const si = (property?.address_si || '').trim();
      const gu = (property?.address_gu || '').trim();
      const regionCode = regionMapping[si] || '';
      // district 코드는 정책 규제 체크 시 문자열 비교만 사용 (세분화 미사용 시 빈 값)
      return { regionCode, districtCode: gu };
    }

    function isRegulated(regionCode, districtCode) {
      const list = policy?.rules?.regulated_areas || [];
      return list.some(r => {
        if (!r || !r.region) return false;
        if (r.region !== regionCode) return false;
        if (r.district && districtCode) return r.district === districtCode;
        return true; // 지역 전체 규제
      });
    }

    function getLtvPercentBase(regionCode, districtCode) {
      const def = (policy?.defaults?.ltv_percent ?? 40) / 100;
      if (isRegulated(regionCode, districtCode)) {
        // 정책에서 별도 값을 주면 사용, 없으면 40%
        const found = (policy?.rules?.regulated_areas || []).find(r => r.region === regionCode && (!r.district || r.district === districtCode));
        const p = (found?.ltv_percent ?? 40) / 100;
        return p;
      }
      return def;
    }

    function applySeoulGyeonggiCap(regionCode, propertyValue) {
      if (!['seoul', 'gyeonggi'].includes(regionCode)) return null;
      const caps = policy?.limits?.ltv_price_caps?.[regionCode];
      if (!Array.isArray(caps)) return null;
      for (const cap of caps) {
        const maxPrice = (cap.max_price === null || cap.max_price === undefined) ? null : Number(cap.max_price);
        const maxLoan = Number(cap.max_loan || 0);
        if (maxPrice === null) return maxLoan;
        if (propertyValue <= maxPrice) return maxLoan;
      }
      // 모든 구간 초과 시 마지막 구간 max_price:null 이 있어야 하나, 없으면 null
      return null;
    }
    
    // 각 금융기관별 대출 조건 계산
    const conditions = banksData.map(bank => {
      // 금융기관 카테고리 판별
      const bankCodes = ['kb', 'nh', 'sh', 'wr', 'hn', 'ct', 'sc', 'mg', 'kj', 'jb'];
      const isBank = bankCodes.includes(bank.code.toLowerCase());
      
      // 카테고리별 기본값 설정
      const defaultDtiCap = 0.40; // 기본 40
      const defaultDsrCap = (isBank ? (policy?.dsr?.by_channel?.bank ?? 40) : (policy?.dsr?.by_channel?.nonbank ?? 50)) / 100;
      
      const condition = {
        bankCode: bank.code,
        bankName: bank.name,
        bankCategory: isBank ? 'bank' : 'nonBank',
        dtiApplies: bank.dti_applies !== undefined ? bank.dti_applies : true,
        dtiCap: bank.dti_cap || defaultDtiCap,
        dsrCap: bank.dsr_cap || defaultDsrCap,
        maxLoanAmount: 0,
        eligibleProducts: [],
        conditions: []
      };
      
      // 지역/가격 정보 수집
      const prop = userProfile.properties[0] || {};
      const { regionCode, districtCode } = detectRegionAndDistrict(prop);
      const regulated = isRegulated(regionCode, districtCode);
      if (regulated) {
        condition.dtiCap = 0.40; // 규제지역 DTI 40%
      }

      // DTI 계산
      if (condition.dtiApplies && userProfile.income > 0) {
        const totalDebt = userProfile.loans.reduce((sum, loan) => sum + (loan.monthlyPayment || 0), 0);
        const dti = totalDebt / (userProfile.income / 12);
        condition.conditions.push(`DTI: ${(dti * 100).toFixed(1)}% (상한: ${(condition.dtiCap * 100).toFixed(1)}%)`);
      }
      
      // 상품별 조건
      if (bank.product_rules) {
        Object.entries(bank.product_rules).forEach(([product, rules]) => {
          if (rules.supports) {
            condition.eligibleProducts.push(product);
            if (rules.spread_bps) {
              condition.conditions.push(`${product}: 가산금리 ${rules.spread_bps}bps`);
            }
          }
        });
      }
      
      // 최대 대출 가능 금액 계산: 정책 기반
      if (userProfile.properties.length > 0) {
        const property = userProfile.properties[0];
        const propertyValue = Math.max(0, Number(property.kb_price || 0)) * 10000; // 만원 → 원
        const baseLtv = getLtvPercentBase(regionCode, districtCode);
        const ltvAmount = propertyValue * baseLtv;
        const cap = applySeoulGyeonggiCap(regionCode, propertyValue);
        const cappedAmount = (cap !== null) ? Math.min(ltvAmount, cap) : ltvAmount;
        condition.maxLoanAmount = Math.floor(cappedAmount);
        // 부가 설명
        condition.conditions.push(`LTV기본: ${(baseLtv*100).toFixed(0)}%${cap!==null?`, 서울/경기 상한 적용 최대 ${cap.toLocaleString()}원`:''}`);
      }
      
      return condition;
    });
    
    res.json({
      success: true,
      userProfile,
      conditions,
      rules: rulesData
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to calculate loan conditions' });
  }
});

// 주담대(선순위, 아파트, 가계) 검색/판정 엔진
app.post('/api/mortgage-search', (req, res) => {
  try {
    const input = req.body || {};
    const result = searchMortgageProducts(input, rulesDir);
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to search mortgage products' });
  }
});

// 고객관리용 API 엔드포인트
app.get('/api/customer-portal/customers', authenticateCustomerManager, (req, res) => {
  try {
    if (!fs.existsSync(customersPath)) {
      return res.json({ customers: [] });
    }
    const content = fs.readFileSync(customersPath, 'utf8');
    const data = JSON.parse(content);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load customers data' });
  }
});

app.get('/api/customer-portal/customers/:id', authenticateCustomerManager, (req, res) => {
  try {
    const customerId = req.params.id;
    if (!fs.existsSync(customersPath)) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    
    const content = fs.readFileSync(customersPath, 'utf8');
    const data = JSON.parse(content);
    const customer = data.customers.find(c => c.id === customerId);
    
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    
    res.json(customer);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load customer data' });
  }
});

// 삭제된 고객 데이터 파일 경로
const deletedCustomersPath = path.join(__dirname, '..', 'data', 'deleted_customers.json');

// 삭제된 고객 데이터 API 엔드포인트
app.get('/api/customer-portal/deleted-customers', authenticateCustomerManager, (req, res) => {
  try {
    if (!fs.existsSync(deletedCustomersPath)) {
      return res.json({ deleted_customers: [] });
    }
    const content = fs.readFileSync(deletedCustomersPath, 'utf8');
    const data = JSON.parse(content);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load deleted customers data' });
  }
});

app.get('/api/customer-portal/deleted-customers/:id', authenticateCustomerManager, (req, res) => {
  try {
    const customerId = req.params.id;
    if (!fs.existsSync(deletedCustomersPath)) {
      return res.status(404).json({ error: 'Deleted customer not found' });
    }
    
    const content = fs.readFileSync(deletedCustomersPath, 'utf8');
    const data = JSON.parse(content);
    const customer = data.deleted_customers.find(c => c.id === customerId);
    
    if (!customer) {
      return res.status(404).json({ error: 'Deleted customer not found' });
    }
    
    res.json(customer);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load deleted customer data' });
  }
});

// 삭제된 고객 복구 API
app.post('/api/customer-portal/deleted-customers/:id/restore', authenticateCustomerManager, (req, res) => {
  try {
    const customerId = req.params.id;
    
    // 삭제된 고객 데이터 읽기
    if (!fs.existsSync(deletedCustomersPath)) {
      return res.status(404).json({ error: 'Deleted customer not found' });
    }
    
    const deletedContent = fs.readFileSync(deletedCustomersPath, 'utf8');
    const deletedData = JSON.parse(deletedContent);
    const deletedCustomer = deletedData.deleted_customers.find(c => c.id === customerId);
    
    if (!deletedCustomer) {
      return res.status(404).json({ error: 'Deleted customer not found' });
    }
    
    if (!deletedCustomer.isRecoverable) {
      return res.status(400).json({ error: 'This customer cannot be restored' });
    }
    
    // 현재 고객 데이터 읽기
    if (!fs.existsSync(customersPath)) {
      fs.writeFileSync(customersPath, JSON.stringify({ customers: [] }, null, 2));
    }
    
    const customersContent = fs.readFileSync(customersPath, 'utf8');
    const customersData = JSON.parse(customersContent);
    
    // 삭제된 고객을 현재 고객 목록에 복구
    const restoredCustomer = {
      ...deletedCustomer,
      id: deletedCustomer.originalId,
      status: 'active',
      restoredDate: new Date().toISOString(),
      restoredBy: 'customer_manager'
    };
    
    // 불필요한 필드 제거
    delete restoredCustomer.originalId;
    delete restoredCustomer.deletedDate;
    delete restoredCustomer.deletedBy;
    delete restoredCustomer.deletedReason;
    delete restoredCustomer.isRecoverable;
    delete restoredCustomer.deleted_at;
    
    customersData.customers.push(restoredCustomer);
    
    // 삭제된 고객 목록에서 제거
    deletedData.deleted_customers = deletedData.deleted_customers.filter(c => c.id !== customerId);
    
    // 파일 저장
    fs.writeFileSync(customersPath, JSON.stringify(customersData, null, 2));
    fs.writeFileSync(deletedCustomersPath, JSON.stringify(deletedData, null, 2));
    
    res.json({ 
      success: true, 
      message: 'Customer restored successfully',
      customer: restoredCustomer
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to restore customer' });
  }
});

// 삭제된 고객 영구 삭제 API
app.delete('/api/customer-portal/deleted-customers/:id', authenticateCustomerManager, (req, res) => {
  try {
    const customerId = req.params.id;
    
    if (!fs.existsSync(deletedCustomersPath)) {
      return res.status(404).json({ error: 'Deleted customer not found' });
    }
    
    const content = fs.readFileSync(deletedCustomersPath, 'utf8');
    const data = JSON.parse(content);
    const customerIndex = data.deleted_customers.findIndex(c => c.id === customerId);
    
    if (customerIndex === -1) {
      return res.status(404).json({ error: 'Deleted customer not found' });
    }
    
    // 삭제된 고객 제거
    data.deleted_customers.splice(customerIndex, 1);
    
    // 파일 저장
    fs.writeFileSync(deletedCustomersPath, JSON.stringify(data, null, 2));
    
    res.json({ 
      success: true, 
      message: 'Customer permanently deleted'
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to permanently delete customer' });
  }
});

// 고객 관리 API
const customersPath = path.join(dataDir, 'customers.json');

// 고객 목록 조회 API
app.get('/api/admin/customers', authenticateAdmin, (req, res) => {
  try {
    if (!fs.existsSync(customersPath)) {
      return res.json({ customers: [] });
    }
    const content = fs.readFileSync(customersPath, 'utf8');
    const data = JSON.parse(content);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load customers data' });
  }
});

// 고객 상세 정보 조회 API
app.get('/api/admin/customers/:id', authenticateAdmin, (req, res) => {
  try {
    const customerId = req.params.id;
    if (!fs.existsSync(customersPath)) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    
    const content = fs.readFileSync(customersPath, 'utf8');
    const data = JSON.parse(content);
    const customer = data.customers.find(c => c.id === customerId);
    
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    
    res.json(customer);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load customer data' });
  }
});

// 고객 추가/수정 API
app.post('/api/admin/customers', authenticateAdmin, (req, res) => {
  try {
    const customerData = req.body;
    
    let customersData = { customers: [] };
    if (fs.existsSync(customersPath)) {
      const content = fs.readFileSync(customersPath, 'utf8');
      customersData = JSON.parse(content);
    }
    
    if (customerData.id) {
      // 수정
      const index = customersData.customers.findIndex(c => c.id === customerData.id);
      if (index !== -1) {
        customersData.customers[index] = {
          ...customersData.customers[index],
          ...customerData,
          updated_at: new Date().toISOString()
        };
      }
    } else {
      // 추가
      const newCustomer = {
        id: Date.now().toString(),
        ...customerData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      customersData.customers.push(newCustomer);
    }
    
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    
    fs.writeFileSync(customersPath, JSON.stringify(customersData, null, 2), 'utf8');
    res.json({ success: true, message: 'Customer data saved successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save customer data' });
  }
});

// 고객 삭제 API
app.delete('/api/admin/customers/:id', authenticateAdmin, (req, res) => {
  try {
    const customerId = req.params.id;
    
    if (!fs.existsSync(customersPath)) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    
    const content = fs.readFileSync(customersPath, 'utf8');
    const data = JSON.parse(content);
    
    const index = data.customers.findIndex(c => c.id === customerId);
    if (index === -1) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    
    data.customers.splice(index, 1);
    fs.writeFileSync(customersPath, JSON.stringify(data, null, 2), 'utf8');
    
    res.json({ success: true, message: 'Customer deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete customer' });
  }
});

// ============================================
// Python FastAPI 프록시 라우팅
// ============================================

const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000';

// 임시 세션 유지 모드 (단일 사용자 테스트용)
// 추후 프론트(localStorage) 또는 Redis로 확장 예정
let currentSessionId = null;

/**
 * Python API로 요청을 프록시하는 헬퍼 함수
 * @param {Object} req - Express 요청 객체
 * @param {Object} res - Express 응답 객체
 * @param {string} endpoint - Python API 엔드포인트
 * @param {Object} options - 추가 옵션 { handleSession: boolean }
 */
async function proxyToPython(req, res, endpoint, options = {}) {
  try {
    const fullUrl = `${PYTHON_API_URL}${endpoint}`;
    console.log(`[프록시] Python API 호출 시작: ${fullUrl}`);
    console.log(`[프록시] PYTHON_API_URL: ${PYTHON_API_URL}`);
    console.log(`[프록시] endpoint: ${endpoint}`);
    
    // URL 파싱 - 간단한 방법
    const urlMatch = PYTHON_API_URL.match(/http:\/\/([^:]+):?(\d+)?/);
    if (!urlMatch) {
      throw new Error(`Invalid PYTHON_API_URL format: ${PYTHON_API_URL}`);
    }
    
    const hostname = urlMatch[1] || 'localhost';
    const port = parseInt(urlMatch[2] || '8000', 10);
    const path = endpoint;
    
    console.log(`[프록시] 파싱 결과 - hostname: ${hostname}, port: ${port}, path: ${path}`);
    
    // ChatGPT API 호출은 더 긴 타임아웃 필요 (60초)
    // 일반 API는 10초, ChatGPT는 60초
    const isChatEndpoint = endpoint === '/api/loan/chat';
    const timeout = isChatEndpoint ? 60000 : 10000;
    
    // 세션 관리 (chat 엔드포인트인 경우)
    let sessionIdToSend = null;
    if (options.handleSession && isChatEndpoint) {
      // 클라이언트가 session_id를 보내면 우선 사용, 없으면 저장된 값 사용
      sessionIdToSend = req.body?.session_id || currentSessionId;
      console.log(`[프록시] session_id 보내기: ${sessionIdToSend || 'null'}`);
      
      // 요청 본문에 session_id 추가
      if (req.body && typeof req.body === 'object') {
        req.body.session_id = sessionIdToSend;
      }
    }
    
    const httpOptions = {
      hostname: hostname,
      port: port,
      path: path,
      method: req.method,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      timeout: timeout
    };
    
    console.log(`[프록시] 연결 옵션:`, httpOptions);

    // 요청 본문이 있으면 포함
    let requestData = null;
    if (req.body && Object.keys(req.body).length > 0) {
      requestData = JSON.stringify(req.body);
      console.log(`[프록시] 요청 본문: ${requestData.substring(0, 200)}...`);
    } else {
      console.log('[프록시] 요청 본문 없음');
    }

    const proxyReq = http.request(httpOptions, (proxyRes) => {
      console.log(`[프록시] Python 서버 응답: ${proxyRes.statusCode}`);
      let data = '';
      proxyRes.on('data', (chunk) => {
        data += chunk;
      });
      proxyRes.on('end', () => {
        console.log(`[프록시] 응답 완료, 길이: ${data.length}`);
        
        // 세션 관리: 응답에서 session_id 추출 및 저장
        if (options.handleSession && isChatEndpoint) {
          try {
            const responseData = JSON.parse(data);
            if (responseData.session_id) {
              currentSessionId = responseData.session_id;
              console.log(`[프록시] session_id 받음: ${currentSessionId}`);
            }
          } catch (parseError) {
            console.error('[프록시] 응답 파싱 실패:', parseError);
          }
        }
        
        res.status(proxyRes.statusCode);
        res.setHeader('Content-Type', 'application/json');
        res.send(data);
      });
    });

    proxyReq.on('error', (error) => {
      console.error('[프록시] Python API 연결 에러:', error);
      console.error('[프록시] 에러 코드:', error.code);
      console.error('[프록시] 에러 메시지:', error.message);
      if (!res.headersSent) {
        res.status(503).json({
          error: 'Python API 서버에 연결할 수 없습니다.',
          detail: error.message || error.code || 'Unknown error'
        });
      }
    });

    proxyReq.on('timeout', () => {
      console.error('Python API 프록시 타임아웃');
      proxyReq.destroy();
      if (!res.headersSent) {
        const timeoutMessage = isChatEndpoint 
          ? 'ChatGPT API 응답 시간 초과 (60초)'
          : 'Python API 서버 응답 시간 초과 (10초)';
        res.status(504).json({
          error: 'Python API 서버 응답 시간 초과',
          detail: timeoutMessage
        });
      }
    });

    if (requestData) {
      proxyReq.write(requestData);
    }
    proxyReq.end();

  } catch (error) {
    console.error('프록시 요청 처리 중 에러:', error);
    if (!res.headersSent) {
      res.status(500).json({
        error: '프록시 요청 처리 실패',
        detail: error.message
      });
    }
  }
}

// 대출 계산 API 프록시
app.post('/api/loan/calculate', (req, res) => {
  console.log('[프록시] /api/loan/calculate 요청 받음');
  proxyToPython(req, res, '/api/loan/calculate');
});

// 대출 상담 API 프록시 핸들러 (공통 로직)
async function handleChatRequest(req, res) {
  try {
    // 세션 ID 처리: 클라이언트가 보낸 session_id가 있으면 사용, 없으면 저장된 값 사용
    if (req.body && typeof req.body === 'object') {
      if (!req.body.session_id && currentSessionId) {
        req.body.session_id = currentSessionId;
        console.log(`[프록시] 저장된 session_id 사용: ${currentSessionId}`);
      } else if (req.body.session_id) {
        console.log(`[프록시] 클라이언트가 보낸 session_id 사용: ${req.body.session_id}`);
      }
    }
    
    // 프록시 함수 호출 (세션 관리 옵션 활성화)
    proxyToPython(req, res, '/api/loan/chat', { handleSession: true });
  } catch (error) {
    console.error('[프록시] 요청 처리 중 에러:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: '요청 처리 중 오류가 발생했습니다.', detail: error.message });
    }
  }
}

// 대출 상담 API 프록시 (일반 JSON 요청)
app.post('/api/loan/chat', (req, res, next) => {
  // Content-Type이 multipart/form-data가 아닌 경우 일반 JSON 처리
  if (!req.is('multipart/form-data')) {
    console.log('[프록시] /api/loan/chat 요청 받음 (일반 JSON)');
    return handleChatRequest(req, res);
  }
  // multipart/form-data인 경우 다음 미들웨어로 전달
  next();
}, uploadMemory.any(), async (req, res) => {
  console.log('[프록시] /api/loan/chat 요청 받음 (multipart/form-data)');
  
  try {
    // multipart/form-data로 받은 파일 처리
    const files = req.files || [];
    const dataField = req.body?.data;
    
    if (!dataField) {
      console.error('[프록시] data 필드 누락 - req.body:', req.body);
      return res.status(400).json({ error: '요청 데이터(data)가 없습니다.' });
    }
    
    // JSON 데이터 파싱
    const requestData = JSON.parse(dataField);
    
    // 세션 ID 처리: 클라이언트가 보낸 session_id가 있으면 사용, 없으면 저장된 값 사용
    if (!requestData.session_id && currentSessionId) {
      requestData.session_id = currentSessionId;
      console.log(`[프록시] 저장된 session_id 사용: ${currentSessionId}`);
    } else if (requestData.session_id) {
      console.log(`[프록시] 클라이언트가 보낸 session_id 사용: ${requestData.session_id}`);
    }
    
    // 파일이 있으면 Base64로 변환하여 추가
    if (files.length > 0) {
      const fileData = [];
      for (const file of files) {
        const base64Data = file.buffer.toString('base64');
        fileData.push({
          data: base64Data,
          mimeType: file.mimetype,
          name: file.originalname
        });
        console.log(`파일 처리: ${file.originalname} (${(file.size / 1024 / 1024).toFixed(2)}MB)`);
      }
      
      // 메시지에 파일 추가
      if (requestData.messages && requestData.messages.length > 0) {
        requestData.messages[0].files = fileData;
      }
    }
    
    // Python API로 전달하기 위해 req.body 재구성
    req.body = requestData;
    
    // 프록시 함수 호출 (세션 관리 옵션 활성화)
    proxyToPython(req, res, '/api/loan/chat', { handleSession: true });
    
  } catch (error) {
    console.error('[프록시] 파일 처리 중 에러:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: '파일 처리 중 오류가 발생했습니다.', detail: error.message });
    }
  }
});

// Python API 헬스 체크 프록시 (선택사항)
app.get('/api/python/health', (req, res) => {
  proxyToPython(req, res, '/health');
});

// Vercel 서버리스에서는 app만 export하고 listen 하지 않음
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
    console.log(`User page: http://localhost:${PORT}`);
    console.log(`Admin page: http://localhost:${PORT}/admin.html`);
    console.log(`Python API 프록시: ${PYTHON_API_URL}`);
  });
}

module.exports = app;
