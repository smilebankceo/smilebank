/**
 * 전세대출 계산 로직 비교 테스트 스크립트
 * JavaScript 계산 로직과 Python API 계산 결과를 비교합니다.
 */

const http = require('http');

// JavaScript 계산 로직 상수 (calculator.js에서 추출)
const JEONSE_LIMITS = {
  HF: 440000000,   // 4.4억원
  HUG: 400000000,  // 4억원
  SGI: 500000000   // 5억원
};
const ONE_HOUSE_LIMIT = 200000000; // 2억원
const SEOUL_GYEONGGI_MAX_DEPOSIT = 700000000; // 7억원
const DEFAULT_HUG_SGI_RATE = 4.0; // %

// 전세대출 한도 설정 (기본값)
const jeonseLimitSettings = {
  hfDebtRate: 27,    // 27%
  hugDebtRate: 5.5,  // 5.5%
  sgiDebtRate: 5.5   // 5.5%
};

/**
 * 시/도 이름 정규화 (calculator.js의 normalizeSiName 함수 참고)
 */
function normalizeSiName(si) {
  if (!si) return '';
  const s = si.trim();
  if (s === '서울시') return '서울특별시';
  return s;
}

/**
 * 서울/경기권 판단
 */
function isSeoulOrGyeonggi(regionSi) {
  if (!regionSi) return false;
  const normalized = normalizeSiName(regionSi);
  return normalized === '서울특별시' || normalized === '경기도';
}

/**
 * JavaScript 계산 로직 (calculator.js의 calculateJeonseLimits 함수에서 추출)
 */
function calculateJeonseLimitJS(params) {
  const {
    incomeSelf = 0,
    incomeSpouse = 0,
    debtSelf = 0,
    debtSpouse = 0,
    jeonseDeposit = 0,
    kbPrice = 0,
    householdCount = 0,
    priorityDebt = 0,
    regionSi = '',
    hasBenefitBoost = false,
    provider = 'HF' // 'HF', 'HUG', 'SGI'
  } = params;

  // 원화 단위로 변환
  const totalIncomeWon = (incomeSelf + incomeSpouse) * 10000;
  const totalDebtWon = (debtSelf + debtSpouse) * 10000;
  const jeonseDepositWon = jeonseDeposit * 10000;
  const kbPriceWon = kbPrice * 10000;
  const priorityDebtWon = priorityDebt * 10000;

  // 보증금/KB시세 80% 계산
  const deposit80Percent = jeonseDepositWon * 0.8;
  const kbPrice80Percent = kbPriceWon * 0.8;
  
  let collateral80Percent = Infinity;
  if (deposit80Percent > 0 && kbPrice80Percent > 0) {
    collateral80Percent = Math.min(deposit80Percent, kbPrice80Percent);
  } else if (deposit80Percent > 0) {
    collateral80Percent = deposit80Percent;
  } else if (kbPrice80Percent > 0) {
    collateral80Percent = kbPrice80Percent;
  }

  // 지역 판단
  const isSeoulGyeonggi = isSeoulOrGyeonggi(regionSi);
  const isOneHouse = householdCount === 1;

  const multiplier = hasBenefitBoost ? 4.5 : 4.0;
  const rateDecimal = DEFAULT_HUG_SGI_RATE / 100;

  let result = {};

  if (provider === 'HF') {
    // HF 계산
    const hfDebtRate = jeonseLimitSettings.hfDebtRate / 100; // 27% -> 0.27
    const hfRaw = ((totalIncomeWon * multiplier) - (totalDebtWon * hfDebtRate)) / 0.9;
    let hfAmount = Math.max(0, Math.min(JEONSE_LIMITS.HF, hfRaw));

    // 보증금/KB시세 80% 제한 적용
    if (collateral80Percent < Infinity) {
      const collateralLimit = Math.max(0, collateral80Percent - priorityDebtWon);
      hfAmount = Math.min(hfAmount, collateralLimit);
    }

    // 서울/경기권 최대보증금 7억 제한
    if (isSeoulGyeonggi && jeonseDepositWon > SEOUL_GYEONGGI_MAX_DEPOSIT) {
      const maxDepositLimit = Math.max(0, SEOUL_GYEONGGI_MAX_DEPOSIT * 0.8 - priorityDebtWon);
      hfAmount = Math.min(hfAmount, maxDepositLimit);
    }

    // 1주택자 최대대출한도 2억 제한
    if (isOneHouse) {
      hfAmount = Math.min(hfAmount, ONE_HOUSE_LIMIT);
    }

    // 최대한도 재적용
    hfAmount = Math.min(hfAmount, JEONSE_LIMITS.HF);
    hfAmount = Math.max(0, hfAmount);

    result = {
      provider: 'HF',
      amount: hfAmount,
      cap: JEONSE_LIMITS.HF,
      multiplier: multiplier
    };
  } else if (provider === 'HUG') {
    // HUG 계산
    const hugDebtRate = jeonseLimitSettings.hugDebtRate / 100; // 5.5% -> 0.055
    const numerator = (totalIncomeWon * 0.4) - (totalDebtWon * hugDebtRate);
    let hugRaw = Math.max(0, numerator / rateDecimal);
    let hugAmount = Math.min(JEONSE_LIMITS.HUG, hugRaw);

    // 보증금/KB시세 80% 제한 적용
    if (collateral80Percent < Infinity) {
      const collateralLimit = Math.max(0, collateral80Percent - priorityDebtWon);
      hugAmount = Math.min(hugAmount, collateralLimit);
    }

    // 서울/경기권 최대보증금 7억 제한
    if (isSeoulGyeonggi && jeonseDepositWon > SEOUL_GYEONGGI_MAX_DEPOSIT) {
      const maxDepositLimit = Math.max(0, SEOUL_GYEONGGI_MAX_DEPOSIT * 0.8 - priorityDebtWon);
      hugAmount = Math.min(hugAmount, maxDepositLimit);
    }

    // 1주택자 최대대출한도 2억 제한
    if (isOneHouse) {
      hugAmount = Math.min(hugAmount, ONE_HOUSE_LIMIT);
    }

    // 최대한도 재적용
    hugAmount = Math.min(hugAmount, JEONSE_LIMITS.HUG);
    hugAmount = Math.max(0, hugAmount);

    result = {
      provider: 'HUG',
      amount: hugAmount,
      cap: JEONSE_LIMITS.HUG
    };
  } else if (provider === 'SGI') {
    // SGI 계산
    const sgiDebtRate = jeonseLimitSettings.sgiDebtRate / 100; // 5.5% -> 0.055
    const sgiNumerator = (totalIncomeWon * 0.4) - (totalDebtWon * sgiDebtRate);
    let sgiRaw = Math.max(0, sgiNumerator / rateDecimal);
    let sgiAmount = Math.min(JEONSE_LIMITS.SGI, sgiRaw);

    // 보증금/KB시세 80% 제한 적용
    if (collateral80Percent < Infinity) {
      const collateralLimit = Math.max(0, collateral80Percent - priorityDebtWon);
      sgiAmount = Math.min(sgiAmount, collateralLimit);
    }

    // SGI는 서울/경기권 최대보증금 제한 없음

    // 1주택자 최대대출한도 2억 제한
    if (isOneHouse) {
      sgiAmount = Math.min(sgiAmount, ONE_HOUSE_LIMIT);
    }

    // 최대한도 재적용
    sgiAmount = Math.min(sgiAmount, JEONSE_LIMITS.SGI);
    sgiAmount = Math.max(0, sgiAmount);

    result = {
      provider: 'SGI',
      amount: sgiAmount,
      cap: JEONSE_LIMITS.SGI
    };
  }

  return result;
}

/**
 * Python API 호출
 */
function callPythonAPI(params) {
  return new Promise((resolve, reject) => {
    const requestData = JSON.stringify({
      product_type: 'jeonse',
      principal: 400000000, // 기본값 (한도 계산에는 영향 없음)
      annual_rate: 3.5,
      years: 30,
      repayment_type: 'amortized',
      income_self: params.incomeSelf,
      income_spouse: params.incomeSpouse,
      debt_self: params.debtSelf,
      debt_spouse: params.debtSpouse,
      jeonse_deposit: params.jeonseDeposit,
      kb_price: params.kbPrice,
      household_count: params.householdCount,
      priority_debt: params.priorityDebt,
      region_si: params.regionSi,
      has_benefit_boost: params.hasBenefitBoost,
      provider: params.provider
    });

    const options = {
      hostname: 'localhost',
      port: 8000,
      path: '/api/loan/calculate',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(requestData)
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const response = JSON.parse(data);
          if (res.statusCode === 200 && response.jeonse_limit) {
            resolve(response.jeonse_limit);
          } else {
            reject(new Error(`API 오류: ${res.statusCode} - ${data}`));
          }
        } catch (error) {
          reject(new Error(`응답 파싱 오류: ${error.message}`));
        }
      });
    });

    req.on('error', (error) => {
      reject(new Error(`API 호출 실패: ${error.message}`));
    });

    req.write(requestData);
    req.end();
  });
}

/**
 * 결과 비교
 */
function compareResults(jsResult, pythonResult, tolerance = 1.0) {
  const amountDiff = Math.abs(jsResult.amount - pythonResult.amount);
  const amountMatch = amountDiff <= tolerance;
  
  const capMatch = jsResult.cap === pythonResult.cap;
  const providerMatch = jsResult.provider === pythonResult.provider;

  return {
    match: amountMatch && capMatch && providerMatch,
    amountDiff: amountDiff,
    amountMatch: amountMatch,
    capMatch: capMatch,
    providerMatch: providerMatch,
    jsResult: jsResult,
    pythonResult: pythonResult
  };
}

/**
 * 테스트 케이스 정의
 */
const testCases = [
  {
    name: '기본 케이스 - HF (서울, 1주택자)',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'HF'
    }
  },
  {
    name: '기본 케이스 - HUG (서울, 1주택자)',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'HUG'
    }
  },
  {
    name: '기본 케이스 - SGI (서울, 1주택자)',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'SGI'
    }
  },
  {
    name: '특별 대상 - HF (배수 4.5배)',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: true,
      provider: 'HF'
    }
  },
  {
    name: '다주택자 케이스 - HF',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 2,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'HF'
    }
  },
  {
    name: '경기도 케이스 - HF',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '경기도',
      hasBenefitBoost: false,
      provider: 'HF'
    }
  },
  {
    name: '기타 지역 케이스 - HF (부산)',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '부산광역시',
      hasBenefitBoost: false,
      provider: 'HF'
    }
  },
  {
    name: '선순위 채권 있는 경우 - HF',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 1,
      priorityDebt: 5000, // 5천만원
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'HF'
    }
  },
  {
    name: '보증금 7억 초과 케이스 - HF (서울)',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 80000, // 8억원
      kbPrice: 90000, // 9억원
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'HF'
    }
  },
  {
    name: '보증금 7억 초과 케이스 - SGI (서울, 제한 없음)',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 80000, // 8억원
      kbPrice: 90000, // 9억원
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'SGI'
    }
  },
  {
    name: '소득 높은 케이스 - HF (최대한도 적용)',
    params: {
      incomeSelf: 10000,
      incomeSpouse: 8000,
      debtSelf: 1000,
      debtSpouse: 500,
      jeonseDeposit: 100000, // 10억원
      kbPrice: 120000, // 12억원
      householdCount: 2,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'HF'
    }
  },
  {
    name: '부채 높은 케이스 - HUG',
    params: {
      incomeSelf: 5000,
      incomeSpouse: 3000,
      debtSelf: 5000,
      debtSpouse: 3000,
      jeonseDeposit: 50000,
      kbPrice: 60000,
      householdCount: 1,
      priorityDebt: 0,
      regionSi: '서울특별시',
      hasBenefitBoost: false,
      provider: 'HUG'
    }
  }
];

/**
 * 메인 테스트 실행
 */
async function runTests() {
  console.log('='.repeat(80));
  console.log('전세대출 계산 로직 비교 테스트 시작');
  console.log('='.repeat(80));
  console.log('');

  const results = [];
  let passCount = 0;
  let failCount = 0;

  for (let i = 0; i < testCases.length; i++) {
    const testCase = testCases[i];
    console.log(`[${i + 1}/${testCases.length}] ${testCase.name}`);
    console.log('  입력:', JSON.stringify(testCase.params, null, 2));

    try {
      // JavaScript 계산
      const jsResult = calculateJeonseLimitJS(testCase.params);
      console.log(`  JS 결과: ${jsResult.provider} - ${(jsResult.amount / 10000).toFixed(2)}만원 (최대: ${(jsResult.cap / 10000).toFixed(1)}만원)`);

      // Python API 호출
      const pythonResult = await callPythonAPI(testCase.params);
      console.log(`  Python 결과: ${pythonResult.provider} - ${(pythonResult.amount / 10000).toFixed(2)}만원 (최대: ${(pythonResult.cap / 10000).toFixed(1)}만원)`);

      // 비교
      const comparison = compareResults(jsResult, pythonResult);
      
      if (comparison.match) {
        console.log('  ✅ 결과 일치');
        passCount++;
      } else {
        console.log('  ❌ 결과 불일치');
        console.log(`    금액 차이: ${(comparison.amountDiff / 10000).toFixed(2)}만원`);
        if (!comparison.amountMatch) {
          console.log(`    JS: ${(comparison.jsResult.amount / 10000).toFixed(2)}만원`);
          console.log(`    Python: ${(comparison.pythonResult.amount / 10000).toFixed(2)}만원`);
        }
        if (!comparison.capMatch) {
          console.log(`    최대한도 불일치: JS=${comparison.jsResult.cap}, Python=${comparison.pythonResult.cap}`);
        }
        if (!comparison.providerMatch) {
          console.log(`    상품 불일치: JS=${comparison.jsResult.provider}, Python=${comparison.pythonResult.provider}`);
        }
        failCount++;
      }

      results.push({
        testCase: testCase.name,
        comparison: comparison,
        pass: comparison.match
      });

    } catch (error) {
      console.log(`  ❌ 오류 발생: ${error.message}`);
      failCount++;
      results.push({
        testCase: testCase.name,
        error: error.message,
        pass: false
      });
    }

    console.log('');
  }

  // 결과 요약
  console.log('='.repeat(80));
  console.log('테스트 결과 요약');
  console.log('='.repeat(80));
  console.log(`총 테스트: ${testCases.length}개`);
  console.log(`✅ 통과: ${passCount}개`);
  console.log(`❌ 실패: ${failCount}개`);
  console.log('');

  // 실패한 테스트 상세
  if (failCount > 0) {
    console.log('실패한 테스트:');
    results.forEach((result, index) => {
      if (!result.pass) {
        console.log(`  ${index + 1}. ${result.testCase}`);
        if (result.error) {
          console.log(`     오류: ${result.error}`);
        } else if (result.comparison) {
          console.log(`     금액 차이: ${(result.comparison.amountDiff / 10000).toFixed(2)}만원`);
        }
      }
    });
  }

  return {
    total: testCases.length,
    pass: passCount,
    fail: failCount,
    results: results
  };
}

// 스크립트 실행
if (require.main === module) {
  runTests()
    .then((summary) => {
      process.exit(summary.fail > 0 ? 1 : 0);
    })
    .catch((error) => {
      console.error('테스트 실행 중 오류:', error);
      process.exit(1);
    });
}

module.exports = {
  calculateJeonseLimitJS,
  callPythonAPI,
  compareResults,
  runTests
};

