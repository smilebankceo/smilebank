const $ = (sel, parent = document) => parent.querySelector(sel);
const $$ = (sel, parent = document) => Array.from(parent.querySelectorAll(sel));

const todayISO = () => new Date().toISOString().slice(0, 10);

const formatNumber = (n, digits = 0) =>
  Number.isFinite(n) ? n.toLocaleString('ko-KR', { maximumFractionDigits: digits, minimumFractionDigits: digits }) : '-';

const formatCurrency = (n) => `${formatNumber(n)}원`;
const formatPercent = (n) => (Number.isFinite(n) ? `${n.toFixed(2)}%` : '-');

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function parseNumber(value) {
  if (value === null || value === undefined) return 0;
  const cleaned = String(value).replace(/,/g, '').trim();
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addMonths(date, months) {
  if (!date) return null;
  const d = new Date(date.getTime());
  const targetMonth = d.getMonth() + months;
  const day = d.getDate();
  const base = new Date(d.getFullYear(), targetMonth, 1);
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  base.setDate(Math.min(day, lastDay));
  return base;
}

function monthsBetween(a, b) {
  if (!a || !b) return 0;
  const yearDiff = b.getFullYear() - a.getFullYear();
  const monthDiff = b.getMonth() - a.getMonth();
  let months = yearDiff * 12 + monthDiff;
  if (b.getDate() < a.getDate()) months -= 1;
  return Math.max(0, months);
}

function daysBetween(a, b) {
  if (!a || !b) return 0;
  const ms = b.getTime() - a.getTime();
  return ms / (1000 * 60 * 60 * 24);
}

function buildSchedule(balance, annualRate, months, repaymentType) {
  const schedule = [];
  const monthlyRate = annualRate > 0 ? annualRate / 100 / 12 : 0;
  let remaining = balance;
  let payment = 0;

  if (months <= 0 || balance <= 0) return schedule;

  if (repaymentType === 'AMORT_EQUAL_PAYMENT') {
    if (monthlyRate === 0) {
      payment = balance / months;
    } else {
      const factor = Math.pow(1 + monthlyRate, months);
      payment = balance * monthlyRate * factor / (factor - 1);
    }
  }

  for (let m = 1; m <= months; m += 1) {
    const interest = remaining * monthlyRate;
    let principal = 0;
    if (repaymentType === 'AMORT_EQUAL_PAYMENT') {
      principal = payment - interest;
    } else if (repaymentType === 'AMORT_EQUAL_PRINCIPAL') {
      principal = balance / months;
      payment = principal + interest;
    } else if (repaymentType === 'AMORT_BULLET') {
      principal = 0;
      payment = interest;
    }
    remaining = Math.max(0, remaining - principal);
    schedule.push({
      month: m,
      interest,
      payment,
      principal,
      balance: remaining
    });
  }
  return schedule;
}

function buildLoanFromInputs() {
  const exemption = $('#ercExemption')?.value || 'NONE';
  let policies = [];
  if (exemption === 'ORIGINATION_10') {
    policies = [{ type: 'EVENT_FREE_CAP_PERCENT', baseAmountType: 'ORIGINATION_AMOUNT', percent: 0.10 }];
  } else if (exemption === 'BALANCE_10') {
    policies = [{ type: 'EVENT_FREE_CAP_PERCENT', baseAmountType: 'CURRENT_BALANCE', percent: 0.10 }];
  }

  return {
    id: 'loan_local',
    lender: $('#loanLender').value.trim(),
    branch: $('#loanBranch').value.trim(),
    loanType: $('#loanType').value,
    rateType: $('#rateType').value,
    rateResetCycleMonths: parseNumber($('#rateResetCycle').value),
    startDate: $('#startDate').value,
    maturityDate: $('#maturityDate').value,
    asOfDate: $('#asOfDate').value,
    originationAmount: parseNumber($('#originationAmount').value),
    balance: parseNumber($('#balance').value),
    annualRate: parseNumber($('#annualRateOld').value),
    baseRateTypeOrig: $('#baseRateTypeOrig')?.value || '',
    baseRateTypeNow: $('#baseRateTypeNow')?.value || '',
    mciEnrolled: $('#mciEnrolled').value === 'true',
    mciAddonRate: parseNumber($('#mciAddonRate').value),
    mciAmount: parseNumber($('#mciAmount').value),
    kbPriceOrig: parseNumber($('#kbPriceOrig').value),
    kbPriceNow: parseNumber($('#kbPriceNow').value),
    ltvLimit: parseNumber($('#ltvLimit').value),
    remainingMonths: parseNumber($('#remainingMonths').value),
    repaymentType: $('#repaymentTypeOld').value,
    ercRule: {
      ruleType: 'PRO_RATA_TIME',
      applyMonths: parseNumber($('#ercApplyMonths').value),
      baseRate: parseNumber($('#ercBaseRate').value) / 100,
      policies: policies
    },
    cumFreeUsed: []
  };
}

function collectScenarios() {
  return $$('.scenario-card').map((card, idx) => {
    return {
      id: `sc_${idx + 1}`,
      name: $('.scenario-name', card).value.trim() || `후보 ${idx + 1}`,
      lender: $('.scenario-lender', card).value.trim(),
      comparisonDate: $('.scenario-date', card).value,
      annualRateNew: parseNumber($('.scenario-expected-rate', card).value),
      termMonthsNew: parseNumber($('.scenario-term', card).value),
      repaymentTypeNew: $('.scenario-repay', card).value,
      payoffAmount: parseNumber($('.scenario-payoff', card).value),
      noteCosts: ['인지세', '채권할인료', '말소비']
    };
  });
}

function getBaseAmount(loan, baseAmountType) {
  if (baseAmountType === 'ORIGINATION_AMOUNT') return loan.originationAmount || 0;
  if (baseAmountType === 'CURRENT_BALANCE') return loan.balance || 0;
  return 0;
}

function calculateErcNow(loan, scenario) {
  const appliedPolicies = [];
  const warnings = [];
  const chargedAmount = scenario.payoffAmount || loan.balance || 0;
  let chargeableAmount = chargedAmount;
  const startDate = parseDate(loan.startDate);
  const payoffDate = parseDate(scenario.comparisonDate || loan.asOfDate || todayISO());
  const applyMonths = loan.ercRule.applyMonths || 36;
  const baseRate = loan.ercRule.baseRate || 0;

  let remainRatio = 0;
  if (startDate && payoffDate) {
    const applyEndDate = addMonths(startDate, applyMonths);
    const totalDays = applyMonths === 36 ? 1096 : daysBetween(startDate, applyEndDate);
    const remainDays = daysBetween(payoffDate, applyEndDate);
    remainRatio = totalDays > 0 ? clamp(remainDays / totalDays, 0, 1) : 0;
  } else {
    warnings.push('시작일/상환일이 없어 ERC 비율을 계산할 수 없습니다.');
  }

  const policyOrder = {
    EVENT_FREE_CAP_PERCENT: 1,
    CUMULATIVE_FREE_CAP_PERCENT: 2,
    DISCOUNT_PERCENT: 3
  };

  const policies = (loan.ercRule.policies || []).slice().sort((a, b) => {
    return (policyOrder[a.type] || 99) - (policyOrder[b.type] || 99);
  });

  policies.forEach((policy) => {
    if (policy.type === 'EVENT_FREE_CAP_PERCENT') {
      const baseAmount = getBaseAmount(loan, policy.baseAmountType);
      if (!baseAmount) {
        appliedPolicies.push({ ...policy, skippedReason: '기준금액 없음' });
        return;
      }
      const capAmount = baseAmount * policy.percent;
      const freeAmount = Math.min(chargeableAmount, capAmount);
      chargeableAmount -= freeAmount;
      appliedPolicies.push({
        ...policy,
        capAmount,
        freeAmount,
        chargeableAmount
      });
    }

    if (policy.type === 'CUMULATIVE_FREE_CAP_PERCENT') {
      const baseAmount = getBaseAmount(loan, policy.baseAmountType);
      if (!baseAmount) {
        appliedPolicies.push({ ...policy, skippedReason: '기준금액 없음' });
        return;
      }
      const capAmount = baseAmount * policy.percent;
      const used = (loan.cumFreeUsed || []).find((u) =>
        u.policyType === policy.type &&
        u.baseAmountType === policy.baseAmountType &&
        Math.abs(u.percent - policy.percent) < 1e-6
      );
      const usedAmount = used ? used.usedAmount : 0;
      const remainCap = Math.max(0, capAmount - usedAmount);
      const freeAmount = Math.min(chargeableAmount, remainCap);
      chargeableAmount -= freeAmount;
      appliedPolicies.push({
        ...policy,
        capAmount,
        usedAmount,
        remainCap,
        freeAmount,
        chargeableAmount
      });
    }
  });

  const feeBase = chargeableAmount * baseRate * remainRatio;
  let fee = feeBase;

  policies.forEach((policy) => {
    if (policy.type === 'DISCOUNT_PERCENT') {
      const discountAmount = fee * policy.percent;
      fee -= discountAmount;
      appliedPolicies.push({
        ...policy,
        discountAmount,
        feeAfterDiscount: fee
      });
    }
  });

  return {
    fee,
    feeBase,
    chargedAmount,
    chargeableAmount,
    remainRatio,
    appliedPolicies,
    warnings
  };
}

function resolveAnnualRateOld(loan, scenario) {
  let adjusted = loan.annualRate;
  if (loan.lender.includes('삼성생명') && loan.mciEnrolled && loan.mciAddonRate && loan.mciAmount) {
    const payoffAmount = scenario.payoffAmount || loan.balance || 0;
    if (payoffAmount >= loan.mciAmount) {
      adjusted = Math.max(0, adjusted - loan.mciAddonRate);
    }
  }
  return adjusted;
}

function resolveAnnualRateNew(scenario) {
  return scenario.annualRateNew;
}

function computeComparison(loan, scenario, horizonMonths) {
  const annualRateOld = resolveAnnualRateOld(loan, scenario);
  const annualRateNew = resolveAnnualRateNew(scenario);
  const oldSchedule = buildSchedule(
    loan.balance,
    annualRateOld,
    loan.remainingMonths,
    loan.repaymentType
  );
  const newSchedule = buildSchedule(
    scenario.payoffAmount || loan.balance,
    annualRateNew,
    scenario.termMonthsNew,
    scenario.repaymentTypeNew
  );

  const maxMonths = Math.max(0, Math.min(horizonMonths, oldSchedule.length, newSchedule.length));
  const scheduleSummary = [];
  let cumSaving = 0;
  let breakEvenMonth = null;

  for (let m = 1; m <= maxMonths; m += 1) {
    const oldRow = oldSchedule[m - 1] || { interest: 0, payment: 0 };
    const newRow = newSchedule[m - 1] || { interest: 0, payment: 0 };
    const savingInterest = oldRow.interest - newRow.interest;
    const deltaPayment = oldRow.payment - newRow.payment;
    cumSaving += savingInterest;
    if (breakEvenMonth === null && cumSaving >= scenario.ercNow.fee) {
      breakEvenMonth = m;
    }
    scheduleSummary.push({
      month: m,
      interestOld: oldRow.interest,
      interestNew: newRow.interest,
      paymentOld: oldRow.payment,
      paymentNew: newRow.payment,
      savingInterest,
      deltaPayment,
      cumulativeSaving: cumSaving
    });
  }

  const firstSaving = scheduleSummary[0] ? scheduleSummary[0].savingInterest : 0;
  const approxBreakEvenMonth = firstSaving > 0 ? scenario.ercNow.fee / Math.max(firstSaving, 1e-9) : null;
  const month1SavingInterest = scheduleSummary[0] ? scheduleSummary[0].savingInterest : 0;
  const month1DeltaPayment = scheduleSummary[0] ? scheduleSummary[0].deltaPayment : 0;
  const avgSavingInterest12m = average(scheduleSummary.slice(0, 12).map((r) => r.savingInterest));
  const avgDeltaPayment12m = average(scheduleSummary.slice(0, 12).map((r) => r.deltaPayment));
  const totalSavingInterest = scheduleSummary.length
    ? scheduleSummary[scheduleSummary.length - 1].cumulativeSaving
    : 0;
  const netBenefit = totalSavingInterest - (scenario.ercNow?.fee || 0);

  return {
    scheduleSummary,
    breakEvenMonth,
    approxBreakEvenMonth,
    month1SavingInterest,
    avgSavingInterest12m,
    month1DeltaPayment,
    avgDeltaPayment12m,
    annualRateOld,
    annualRateNew,
    totalSavingInterest,
    netBenefit
  };
}

function average(values) {
  if (!values.length) return 0;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return sum / values.length;
}

function createPolicyRow(data = {}) {
  const row = document.createElement('div');
  row.className = 'policy-row';
  const policyLabels = {
    EVENT_FREE_CAP_PERCENT: '이번 1회 면제(비율)',
    CUMULATIVE_FREE_CAP_PERCENT: '누적 면제(비율)',
    DISCOUNT_PERCENT: '수수료 감면(비율)'
  };
  const baseLabels = {
    ORIGINATION_AMOUNT: '약정/실행금액 기준',
    CURRENT_BALANCE: '현재잔액 기준'
  };
  row.innerHTML = `
    <div class="row">
      <span class="badge">정책</span>
    </div>
    <div class="grid2">
      <label>정책 타입
        <select class="policy-type">
          <option value="EVENT_FREE_CAP_PERCENT">${policyLabels.EVENT_FREE_CAP_PERCENT}</option>
          <option value="CUMULATIVE_FREE_CAP_PERCENT">${policyLabels.CUMULATIVE_FREE_CAP_PERCENT}</option>
          <option value="DISCOUNT_PERCENT">${policyLabels.DISCOUNT_PERCENT}</option>
        </select>
      </label>
      <label class="policy-base-label">기준금액 타입
        <select class="policy-base">
          <option value="ORIGINATION_AMOUNT">${baseLabels.ORIGINATION_AMOUNT}</option>
          <option value="CURRENT_BALANCE">${baseLabels.CURRENT_BALANCE}</option>
        </select>
      </label>
      <label>비율(%)<input type="number" class="policy-percent" min="0" step="0.01" /></label>
      <label class="policy-used-label">누적 사용액(원)<input type="number" class="policy-used" min="0" step="1" value="0" /></label>
    </div>
    <div class="policy-actions">
      <button type="button" class="secondary policy-remove">삭제</button>
    </div>
  `;

  const typeEl = $('.policy-type', row);
  const baseEl = $('.policy-base', row);
  const percentEl = $('.policy-percent', row);
  const usedLabel = $('.policy-used-label', row);
  const baseLabel = $('.policy-base-label', row);

  typeEl.value = data.type || 'EVENT_FREE_CAP_PERCENT';
  baseEl.value = data.baseAmountType || 'ORIGINATION_AMOUNT';
  percentEl.value = data.percent !== undefined ? data.percent * 100 : '';
  $('.policy-used', row).value = data.usedAmount ? data.usedAmount : 0;

  const toggleFields = () => {
    const type = typeEl.value;
    const showBase = type !== 'DISCOUNT_PERCENT';
    baseLabel.style.display = showBase ? 'block' : 'none';
    const showUsed = type === 'CUMULATIVE_FREE_CAP_PERCENT';
    usedLabel.style.display = showUsed ? 'block' : 'none';
  };

  typeEl.addEventListener('change', toggleFields);
  toggleFields();

  $('.policy-remove', row).addEventListener('click', () => {
    row.remove();
  });

  return row;
}

function createScenarioCard(data = {}) {
  const card = document.createElement('div');
  card.className = 'scenario-card';
  card.innerHTML = `
    <div class="row">
      <span class="badge">후보</span>
    </div>
    <div class="grid2">
      <label>후보 이름<input class="scenario-name" placeholder="예: B은행" /></label>
      <label>금융사<input class="scenario-lender" placeholder="예: B은행" /></label>
      <label>비교 기준일<input class="scenario-date" type="date" /></label>
      <label>예상금리(%)<input class="scenario-expected-rate" type="number" min="0" step="0.01" /></label>
      <label>후보기간(개월)<input class="scenario-term" type="number" min="1" step="1" /></label>
      <label>상환방식
        <select class="scenario-repay">
          <option value="AMORT_EQUAL_PAYMENT">원리금균등</option>
          <option value="AMORT_EQUAL_PRINCIPAL">원금균등</option>
          <option value="AMORT_BULLET">만기일시</option>
        </select>
      </label>
      <label>상환금액(원)<input class="scenario-payoff" type="number" min="0" step="1" /></label>
    </div>
    <div class="scenario-actions">
      <button type="button" class="secondary scenario-remove">삭제</button>
    </div>
  `;

  $('.scenario-name', card).value = data.name || '';
  $('.scenario-lender', card).value = data.lender || '';
  $('.scenario-date', card).value = data.comparisonDate || $('#asOfDate').value || todayISO();
  const fallbackExpected = parseNumber($('#expectedRateNew')?.value);
  $('.scenario-expected-rate', card).value =
    data.annualRateNew !== undefined ? data.annualRateNew : (Number.isFinite(fallbackExpected) && fallbackExpected > 0 ? fallbackExpected : '');
  $('.scenario-term', card).value = data.termMonthsNew !== undefined ? data.termMonthsNew : '';
  $('.scenario-repay', card).value = data.repaymentTypeNew || 'AMORT_EQUAL_PAYMENT';
  $('.scenario-payoff', card).value = data.payoffAmount !== undefined ? data.payoffAmount : parseNumber($('#balance').value);

  $('.scenario-remove', card).addEventListener('click', () => {
    card.remove();
  });

  return card;
}

function renderResults(results) {
  const container = $('#results');
  container.innerHTML = '';

  if (!results.length) {
    container.innerHTML = '<p class="muted">후보를 추가한 뒤 비교 계산을 실행하세요.</p>';
    return;
  }

  results.forEach((result) => {
    const card = document.createElement('div');
    card.className = 'result-card';
    card.innerHTML = `
      <h3>${result.scenario.name || result.scenario.lender || '대환 후보'}</h3>
      <div class="result-meta">사용중 금리 / 대환시 예상금리: ${formatPercent(result.annualRateOld)} / ${formatPercent(result.annualRateNew)}</div>
      <div class="result-meta">소요비용 / 중도상환수수료 ${formatCurrency(result.ercNow.fee)} / 말소비, 인지세, 채권할인료</div>
      <div class="result-meta">현재 대환시 ${formatCurrency(result.netBenefit)} ${result.netBenefit >= 0 ? '이득' : '손실'}</div>
      <div class="result-meta">손익분기 개월: ${result.breakEvenMonth !== null ? `${formatNumber(result.breakEvenMonth)}개월` : '해당 없음'}</div>
    `;

    if (result.netBenefit < 0 && result.breakEvenMonth !== null) {
      const breakInfo = document.createElement('div');
      breakInfo.className = 'result-meta';
      breakInfo.textContent = `단, ${result.breakEvenMonth}개월 후 대환시 이익전환 예상`;
      card.appendChild(breakInfo);
    }

    const ltvInfo = document.createElement('div');
    ltvInfo.className = 'result-meta';
    const ltv = result.ltvPercent;
    if (Number.isFinite(ltv)) {
      const limit = result.ltvLimit > 0 ? result.ltvLimit : null;
      const allowed = limit ? (ltv <= limit) : null;
      const status = allowed === null ? '' : (allowed ? ' / LTV 통과' : ' / LTV 초과');
      ltvInfo.textContent = `적용 LTV: ${ltv.toFixed(2)}%${limit ? ` (한도 ${limit}%)` : ''}${status}`;
      card.appendChild(ltvInfo);
    }

    const scheduleTable = document.createElement('div');
    scheduleTable.className = 'schedule-table';
    scheduleTable.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>월</th>
            <th>이자(기존)</th>
            <th>이자(후보)</th>
            <th>이자 절감</th>
            <th>납입(기존)</th>
            <th>납입(후보)</th>
            <th>납입 차이</th>
            <th>누적 절감</th>
          </tr>
        </thead>
        <tbody>
          ${result.displayMonths.map((row) => `
            <tr>
              <td>${formatNumber(row.month)}</td>
              <td>${formatCurrency(row.interestOld)}</td>
              <td>${formatCurrency(row.interestNew)}</td>
              <td>${formatCurrency(row.savingInterest)}</td>
              <td>${formatCurrency(row.paymentOld)}</td>
              <td>${formatCurrency(row.paymentNew)}</td>
              <td>${formatCurrency(row.deltaPayment)}</td>
              <td>${formatCurrency(row.cumulativeSaving)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
    card.appendChild(scheduleTable);

    container.appendChild(card);
  });
}

function computeDisplayMonths(scheduleSummary, breakEvenMonth) {
  const monthSet = new Set();
  for (let i = 1; i <= Math.min(12, scheduleSummary.length); i += 1) {
    monthSet.add(i);
  }
  if (breakEvenMonth) {
    for (let i = breakEvenMonth - 2; i <= breakEvenMonth + 2; i += 1) {
      if (i >= 1 && i <= scheduleSummary.length) monthSet.add(i);
    }
  }
  return Array.from(monthSet)
    .sort((a, b) => a - b)
    .map((m) => scheduleSummary[m - 1]);
}

function runCompare() {
  const status = $('#compareStatus');
  status.textContent = '';
  const loan = buildLoanFromInputs();
  const scenarios = collectScenarios();
  const horizonMonths = Math.max(1, parseNumber($('#horizonMonths').value));

  if (!loan.balance || !loan.remainingMonths) {
    status.textContent = '기존 대출의 잔액/잔여개월을 확인하세요.';
    return;
  }
  if (!scenarios.length) {
    status.textContent = '후보를 추가하세요.';
    return;
  }

  const results = scenarios.map((scenario) => {
    const annualRateOld = resolveAnnualRateOld(loan, scenario);
    const annualRateNew = resolveAnnualRateNew(scenario);
    if (!Number.isFinite(annualRateOld) || annualRateOld <= 0) {
      status.textContent = '기표 금리를 입력하세요.';
      return null;
    }
    if (!Number.isFinite(annualRateNew) || annualRateNew <= 0) {
      status.textContent = '예상금리를 입력하세요.';
      return null;
    }
    const ercNow = calculateErcNow(loan, scenario);
    const comparison = computeComparison(loan, { ...scenario, ercNow }, horizonMonths);
    const ltvPercent = loan.kbPriceNow ? (loan.balance / loan.kbPriceNow) * 100 : null;
    return {
      scenario,
      ercNow,
      ...comparison,
      ltvPercent,
      ltvLimit: loan.ltvLimit,
      displayMonths: computeDisplayMonths(comparison.scheduleSummary, comparison.breakEvenMonth)
    };
  });

  const filtered = results.filter(Boolean);
  if (!filtered.length) return;
  renderResults(filtered);
}

function syncLoanTermDerived() {
  const start = parseDate($('#startDate').value);
  const termMonths = parseNumber($('#loanTermYears').value);
  if (start && termMonths) {
    const maturity = addMonths(start, termMonths);
    $('#maturityDate').value = maturity.toISOString().slice(0, 10);
  }
  const asOf = parseDate($('#asOfDate').value);
  const maturityDate = parseDate($('#maturityDate').value);
  if (asOf && maturityDate) {
    const remain = monthsBetween(asOf, maturityDate);
    $('#remainingMonths').value = remain;
  }
}

function collectReviewPayload() {
  const fieldIds = [
    'loanType', 'loanLender', 'loanBranch', 'rateType', 'rateResetCycle',
    'startDate', 'loanTermYears', 'maturityDate', 'asOfDate',
    'originationAmount', 'balance', 'repaymentTypeOld', 'mciEnrolled',
    'mciAddonRate', 'mciAmount', 'ercBaseRate', 'ercExemption',
    'kbPriceNow', 'ltvLimit', 'baseRateTypeOrig', 'annualRateOld',
    'baseRateTypeNow', 'expectedRateNew', 'kbPriceOrig', 'remainingMonths'
  ];
  const fields = {};
  fieldIds.forEach((id) => {
    const el = document.getElementById(id);
    fields[id] = el ? el.value : '';
  });

  const scenarios = $$('.scenario-card').map((card) => ({
    name: $('.scenario-name', card).value,
    lender: $('.scenario-lender', card).value,
    comparisonDate: $('.scenario-date', card).value,
    annualRateNew: $('.scenario-expected-rate', card).value,
    termMonthsNew: $('.scenario-term', card).value,
    repaymentTypeNew: $('.scenario-repay', card).value,
    payoffAmount: $('.scenario-payoff', card).value
  }));

  return {
    id: $('#reviewId').value.trim() || null,
    fields,
    horizonMonths: $('#horizonMonths').value,
    scenarios
  };
}

function applyReviewPayload(payload) {
  const fields = payload.fields || {};
  Object.entries(fields).forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el) el.value = value;
  });

  const scenarioList = $('#scenarioList');
  scenarioList.innerHTML = '';
  (payload.scenarios || []).forEach((sc) => {
    scenarioList.appendChild(createScenarioCard({
      name: sc.name,
      lender: sc.lender,
      comparisonDate: sc.comparisonDate,
      annualRateNew: Number(sc.annualRateNew || 0),
      termMonthsNew: Number(sc.termMonthsNew || 0),
      repaymentTypeNew: sc.repaymentTypeNew,
      payoffAmount: Number(sc.payoffAmount || 0)
    }));
  });

  if (payload.horizonMonths && $('#horizonMonths')) {
    $('#horizonMonths').value = payload.horizonMonths;
  }

  syncLoanTermDerived();
}

async function saveReview() {
  const status = $('#reviewStatus');
  status.textContent = '';
  const payload = collectReviewPayload();
  try {
    const response = await fetch('/api/refinancing/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error('save failed');
    const data = await response.json();
    const id = data.review?.id || payload.id;
    if (id) $('#reviewId').value = id;
    status.textContent = '저장 완료';
  } catch (error) {
    console.error('saveReview error', error);
    status.textContent = '저장 실패';
  }
}

async function loadReview() {
  const status = $('#reviewStatus');
  status.textContent = '';
  const id = $('#reviewId').value.trim();
  if (!id) {
    status.textContent = '검토 ID를 입력하세요.';
    return;
  }
  try {
    const response = await fetch(`/api/refinancing/reviews/${encodeURIComponent(id)}`);
    if (!response.ok) throw new Error('load failed');
    const data = await response.json();
    applyReviewPayload(data.review?.payload || {});
    status.textContent = '불러오기 완료';
  } catch (error) {
    console.error('loadReview error', error);
    status.textContent = '불러오기 실패';
  }
}

function initDefaults() {
  $('#asOfDate').value = todayISO();
  $('#startDate').value = todayISO();
  $('#maturityDate').value = '';

  const scenarioList = $('#scenarioList');
  scenarioList.appendChild(createScenarioCard({
    name: 'B은행',
    comparisonDate: $('#asOfDate').value,
    annualRateNew: 3.65,
    termMonthsNew: 360,
    repaymentTypeNew: 'AMORT_EQUAL_PAYMENT'
  }));

  syncLoanTermDerived();
}

$('#addScenario').addEventListener('click', () => {
  $('#scenarioList').appendChild(createScenarioCard());
});

$('#runCompare').addEventListener('click', runCompare);
$('#saveReview').addEventListener('click', saveReview);
$('#loadReview').addEventListener('click', loadReview);

['startDate', 'loanTermYears', 'asOfDate', 'maturityDate'].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', syncLoanTermDerived);
});

initDefaults();
