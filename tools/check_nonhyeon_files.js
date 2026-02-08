const fs = require('fs');
const path = require('path');

// CSV 파싱 함수 (따옴표 내부 쉼표 처리)
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];
    
    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

const nonhyeonDir = path.join(__dirname, '..', 'upload', 'data', 'units', 'seoul', 'gangnam_gu', 'nonhyeon_dong');

if (!fs.existsSync(nonhyeonDir)) {
  console.log('❌ 논현동 디렉토리가 없습니다.');
  process.exit(1);
}

const files = fs.readdirSync(nonhyeonDir)
  .filter(f => f.startsWith('UNIT_') && f.endsWith('.csv'))
  .sort();

console.log(`\n📋 논현동 UNIT CSV 파일 검사 (총 ${files.length}개)\n`);
console.log('='.repeat(120));
console.log(
  '파일명'.padEnd(35) + 
  '헤더컬럼'.padEnd(8) + 
  '데이터컬럼'.padEnd(10) + 
  '전용면적'.padEnd(10) + 
  '건축물대장'.padEnd(10) + 
  '우편번호'.padEnd(10) + 
  '상태'
);
console.log('='.repeat(120));

let okCount = 0;
let errorCount = 0;
const errors = [];

for (const file of files) {
  const filePath = path.join(nonhyeonDir, file);
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/).filter(Boolean);
    
    if (lines.length < 2) {
      console.log(file.padEnd(35) + '❌ 빈 파일 또는 데이터 없음');
      errorCount++;
      errors.push({ file, issue: '빈 파일 또는 데이터 없음' });
      continue;
    }
    
    const headers = parseCSVLine(lines[0]);
    const firstData = parseCSVLine(lines[1]);
    
    const headerCols = headers.length;
    const dataCols = firstData.length;
    
    const exclusiveAreaIndex = headers.findIndex(h => h.trim() === 'exclusive_area_m2');
    const buildingIndex = headers.findIndex(h => h.trim() === '건축물대장');
    const zipIndex = headers.findIndex(h => h.trim() === '우편번호' || h.trim() === 'post_code');
    
    const exclusiveArea = exclusiveAreaIndex >= 0 ? (firstData[exclusiveAreaIndex] || '').trim() : '';
    const building = buildingIndex >= 0 ? (firstData[buildingIndex] || '').trim() : '';
    const zip = zipIndex >= 0 ? (firstData[zipIndex] || '').trim() : '';
    
    let status = '✅ OK';
    const issues = [];
    
    if (headerCols !== 16) {
      issues.push(`헤더컬럼수:${headerCols}`);
    }
    if (dataCols !== 16) {
      issues.push(`데이터컬럼수:${dataCols}`);
    }
    if (headerCols !== dataCols) {
      issues.push('컬럼수불일치');
    }
    if (exclusiveAreaIndex < 0) {
      issues.push('전용면적컬럼없음');
    }
    if (buildingIndex < 0) {
      issues.push('건축물대장컬럼없음');
    }
    if (!exclusiveArea) {
      issues.push('전용면적데이터없음');
    }
    if (!building) {
      issues.push('건축물대장데이터없음');
    }
    if (zipIndex < 0) {
      issues.push('우편번호컬럼없음');
    }
    
    if (issues.length > 0) {
      status = '❌ ' + issues.join(', ');
      errorCount++;
      errors.push({ file, issues });
    } else {
      okCount++;
    }
    
    console.log(
      file.padEnd(35) +
      String(headerCols).padEnd(8) +
      String(dataCols).padEnd(10) +
      (exclusiveArea || '-').padEnd(10) +
      (building || '-').padEnd(10) +
      (zip || '-').padEnd(10) +
      status
    );
    
  } catch (error) {
    console.log(file.padEnd(35) + `❌ 오류: ${error.message}`);
    errorCount++;
    errors.push({ file, issue: error.message });
  }
}

console.log('='.repeat(120));
console.log(`\n📊 결과: 정상 ${okCount}개, 오류 ${errorCount}개\n`);

if (errors.length > 0) {
  console.log('❌ 오류 파일 상세:');
  errors.forEach(({ file, issues, issue }) => {
    console.log(`  - ${file}`);
    if (issues) {
      console.log(`    문제: ${issues.join(', ')}`);
    } else {
      console.log(`    문제: ${issue}`);
    }
  });
}





























