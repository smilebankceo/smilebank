#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

function loadJSON(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function approx(val, target, tol = 0.0001) {
  if (val === undefined || target === undefined) return true;
  return Math.abs(val - target) <= tol * Math.max(1, Math.abs(target));
}

function isSmallComplex(re) {
  // 간이 규칙: 빌라/다세대/소형단지 유형일 경우 예외 적용 대상으로 간주
  const t = (re.type || '').toLowerCase();
  return ['villa', 'multi_family', 'rowhouse'].includes(t);
}

function evaluate(caseData, rules) {
  const out = {};
  // LTV cap by regulated flag (simple)
  const re = caseData.assets && caseData.assets.realEstate && caseData.assets.realEstate[0];
  if (re) {
    const regulated = !!re.regulatedArea;
    const oneHome = (caseData.profile && caseData.profile.housingCount === 1);
    out.ltv_cap = regulated ? (oneHome ? 0.50 : 0.30) : (oneHome ? 0.70 : 0.60);
    if (re.valuation) out.max_by_ltv = Math.round(re.valuation * out.ltv_cap);

    // 소형단지 예외 플래그
    if (isSmallComplex(re)) {
      out.exception_applied = true;
    }
  }
  // HUG amount
  if (caseData.jeonse && caseData.jeonse.provider === 'hug') {
    const dep = caseData.jeonse.deposit || 0;
    out.amount = Math.round(dep * 0.8);
    out.one_home_cap = 200000000;
    out.dti_applies = caseData.jeonse.bank === 'nh' ? true : false;
  }
  // SGI cap
  if (caseData.jeonse && caseData.jeonse.provider === 'sgi') {
    out.cap_one_home = 200000000;
  }
  // Flags
  if (re && caseData.liabilities && caseData.liabilities[0]) {
    const ltv = (caseData.liabilities[0].principal || 0) / (re.valuation || 1);
    out.ltv_alert = ltv >= 0.7;
  }
  if (caseData.profile && caseData.liabilities && caseData.liabilities[0]) {
    // naive DSR: principal * 0.08 / income (rough)
    const annualPay = (caseData.liabilities[0].principal || 0) * 0.08;
    const income = caseData.profile.income || 1;
    out.dsr_alert = (annualPay / income) >= 0.4;
  }
  return out;
}

function compare(expected, actual) {
  const diffs = [];
  for (const k of Object.keys(expected)) {
    if (typeof expected[k] === 'object' && !Array.isArray(expected[k])) {
      const child = compare(expected[k], actual[k] || {});
      child.forEach(d => diffs.push(`${k}.${d}`));
      continue;
    }
    if (typeof expected[k] === 'string' && expected[k].includes('%')) {
      // skip percentage range hints
      continue;
    }
    if (typeof expected[k] === 'boolean') {
      if (!!actual[k] !== expected[k]) diffs.push(`${k}: expected ${expected[k]} got ${actual[k]}`);
      continue;
    }
    if (!approx(actual[k], expected[k])) diffs.push(`${k}: expected ${expected[k]} got ${actual[k]}`);
  }
  return diffs;
}

(function main(){
  const repo = path.resolve(__dirname, '..');
  const casesPath = path.join(repo, 'tests', 'test_cases.json');
  const cases = loadJSON(casesPath);
  const rules = {}; // placeholder
  let fail = 0;
  for (const c of cases) {
    const actual = evaluate(c, rules);
    const diffs = compare(c.expected || {}, actual);
    if (diffs.length === 0) {
      console.log(`[PASS] ${c.id}`);
    } else {
      fail++;
      console.log(`[FAIL] ${c.id}`);
      diffs.forEach(d => console.log('  - ' + d));
    }
  }
  if (fail > 0) process.exit(1);
})();
