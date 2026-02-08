const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function normalizePurpose(purpose) {
  const raw = (purpose || '').toString().trim().toLowerCase();
  if (raw === '매수' || raw === 'purchase') return 'purchase';
  if (raw === '대환' || raw === 'refinance') return 'refinance';
  if (raw === '생활안정' || raw === 'stability') return 'stability';
  return raw || 'unknown';
}

function normalizeJobType(jobType) {
  const raw = (jobType || '').toString().trim().toLowerCase();
  if (raw === '직장인' || raw === 'employee') return 'employee';
  if (raw === '개인사업자' || raw === 'self_employed') return 'self_employed';
  if (raw === '기타' || raw === 'other') return 'other';
  return raw || 'other';
}

function buildContext(input) {
  const collateralValue = toNumber(input.collateral_value, 0);
  const desiredLoan = toNumber(input.desired_loan, 0);
  const ltv = collateralValue > 0 ? (desiredLoan / collateralValue) * 100 : 0;

  return {
    credit_score: toNumber(input.credit_score, 0),
    annual_income: toNumber(input.annual_income, 0),
    job_type: normalizeJobType(input.job_type),
    house_count: toNumber(input.house_count, 0),
    dsr: toNumber(input.dsr, 0),
    collateral_value: collateralValue,
    desired_loan: desiredLoan,
    ltv: ltv,
    loan_purpose: normalizePurpose(input.loan_purpose),
    benefits: input.benefits || {}
  };
}

function getVar(expr, ctx) {
  if (expr && typeof expr === 'object' && expr.var) {
    return ctx[expr.var];
  }
  return expr;
}

function evalLogic(logic, ctx) {
  if (!logic || typeof logic !== 'object') return true;
  const ops = Object.keys(logic);
  if (ops.length === 0) return true;

  const op = ops[0];
  const args = logic[op];

  switch (op) {
    case 'and':
      return Array.isArray(args) && args.every(item => evalLogic(item, ctx));
    case 'or':
      return Array.isArray(args) && args.some(item => evalLogic(item, ctx));
    case 'not':
      return !evalLogic(args, ctx);
    case '<=': {
      const [a, b] = args;
      return toNumber(getVar(a, ctx)) <= toNumber(getVar(b, ctx));
    }
    case '<': {
      const [a, b] = args;
      return toNumber(getVar(a, ctx)) < toNumber(getVar(b, ctx));
    }
    case '>=': {
      const [a, b] = args;
      return toNumber(getVar(a, ctx)) >= toNumber(getVar(b, ctx));
    }
    case '>': {
      const [a, b] = args;
      return toNumber(getVar(a, ctx)) > toNumber(getVar(b, ctx));
    }
    case '==': {
      const [a, b] = args;
      return getVar(a, ctx) === getVar(b, ctx);
    }
    case '!=': {
      const [a, b] = args;
      return getVar(a, ctx) !== getVar(b, ctx);
    }
    case 'in': {
      const [value, list] = args;
      const v = getVar(value, ctx);
      return Array.isArray(list) && list.includes(v);
    }
    default:
      return true;
  }
}

function summarizeBenefits(rate, benefitsInput) {
  const items = Array.isArray(rate?.benefits?.items) ? rate.benefits.items : [];
  const maxDiscount = toNumber(rate?.benefits?.max_discount, 0);

  let totalDiscount = 0;
  const applied = [];
  const available = [];

  items.forEach(item => {
    const requiredKey = item.required_input;
    const checked = !!benefitsInput?.[requiredKey];
    const discount = toNumber(item.discount, 0);
    const entry = {
      name: item.name,
      discount,
      condition_text: item.condition_text || '',
      required_input: requiredKey,
      checked,
      applicable: checked,
      stackable: item.stackable !== false
    };
    available.push(entry);
    if (checked && entry.stackable && discount > 0) {
      applied.push(entry);
      totalDiscount += discount;
    }
  });

  totalDiscount = clamp(totalDiscount, 0, maxDiscount);

  return {
    max_discount: maxDiscount,
    total_discount: Number(totalDiscount.toFixed(2)),
    applied,
    available
  };
}

function buildRateSummary(rate, benefitSummary) {
  const baseMin = toNumber(rate?.base_rate?.spread_min, 0);
  const baseMax = toNumber(rate?.base_rate?.spread_max, 0);
  const benchmark = rate?.base_rate?.benchmark || '';
  const discount = benefitSummary?.total_discount || 0;

  return {
    benchmark,
    base_min: baseMin,
    base_max: baseMax,
    discounted_min: Number((baseMin - discount).toFixed(2)),
    discounted_max: Number((baseMax - discount).toFixed(2))
  };
}

function prepaymentSummary(prepayment) {
  const rates = Array.isArray(prepayment?.rates) ? prepayment.rates : [];
  const maxFee = rates.reduce((acc, r) => Math.max(acc, toNumber(r.fee, 0)), 0);
  return {
    period_years: prepayment?.period_years || null,
    rates,
    exemptions: prepayment?.exemptions || [],
    max_fee: maxFee
  };
}

function evaluateProduct(product, ctx) {
  const rules = Array.isArray(product.rules) ? product.rules : [];
  const satisfied = [];
  const failed = [];

  rules.forEach(rule => {
    const ok = evalLogic(rule.logic, ctx);
    const entry = {
      rule_id: rule.rule_id,
      title: rule.title,
      human_text: rule.human_text,
      severity: rule.severity || 'required',
      fail_message: rule.fail_message || '조건 미충족'
    };
    if (ok) satisfied.push(entry);
    else failed.push(entry);
  });

  const eligible = failed.filter(r => r.severity === 'required').length === 0;

  return {
    eligible,
    satisfied_rules: satisfied,
    failed_rules: failed
  };
}

function loadMortgageProducts(rulesDir) {
  const filePath = path.join(rulesDir, 'mortgage_products.yaml');
  if (!fs.existsSync(filePath)) {
    return { products: [], scope_note: '', benefit_catalog: {} };
  }
  const content = fs.readFileSync(filePath, 'utf8');
  const data = yaml.load(content) || {};
  return {
    products: data.products || [],
    scope_note: data.scope_note || '',
    benefit_catalog: data.benefit_catalog || {}
  };
}

function searchMortgageProducts(input, rulesDir) {
  const ctx = buildContext(input);
  const data = loadMortgageProducts(rulesDir);

  const results = data.products
    .filter(p => p?.active)
    .filter(p => {
      const target = p.target || {};
      return target.collateral === 'apartment' &&
        target.priority === 'first' &&
        target.borrower_type === 'household';
    })
    .map(product => {
      const evaluation = evaluateProduct(product, ctx);
      const benefitSummary = summarizeBenefits(product.rate, ctx.benefits);
      const rateSummary = buildRateSummary(product.rate, benefitSummary);
      const prepayment = prepaymentSummary(product.prepayment);
      const appliedBenefitCount = benefitSummary.applied.length;

      return {
        product_id: product.product_id,
        bank_code: product.bank_code,
        bank_name: product.bank_name,
        product_name: product.product_name,
        eligible: evaluation.eligible,
        status: evaluation.eligible ? 'eligible' : 'ineligible',
        reasons: evaluation.eligible
          ? ['필수 조건 충족']
          : evaluation.failed_rules.map(r => r.fail_message),
        satisfied_rules: evaluation.satisfied_rules,
        failed_rules: evaluation.failed_rules,
        rate: rateSummary,
        benefits: benefitSummary,
        prepayment,
        sort_keys: {
          eligible: evaluation.eligible ? 0 : 1,
          min_rate: rateSummary.discounted_min,
          prepayment_fee: prepayment.max_fee,
          benefit_count: appliedBenefitCount
        }
      };
    });

  results.sort((a, b) => {
    if (a.sort_keys.eligible !== b.sort_keys.eligible) {
      return a.sort_keys.eligible - b.sort_keys.eligible;
    }
    if (a.sort_keys.min_rate !== b.sort_keys.min_rate) {
      return a.sort_keys.min_rate - b.sort_keys.min_rate;
    }
    if (a.sort_keys.prepayment_fee !== b.sort_keys.prepayment_fee) {
      return a.sort_keys.prepayment_fee - b.sort_keys.prepayment_fee;
    }
    return a.sort_keys.benefit_count - b.sort_keys.benefit_count;
  });

  return {
    scope_note: data.scope_note,
    inputs: {
      credit_score: ctx.credit_score,
      annual_income: ctx.annual_income,
      job_type: ctx.job_type,
      house_count: ctx.house_count,
      dsr: ctx.dsr,
      collateral_value: ctx.collateral_value,
      desired_loan: ctx.desired_loan,
      ltv: Number(ctx.ltv.toFixed(2)),
      loan_purpose: ctx.loan_purpose,
      benefits: ctx.benefits
    },
    results
  };
}

module.exports = {
  searchMortgageProducts
};
