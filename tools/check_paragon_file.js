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

const filePath = path.join(__dirname, '..', 'upload', 'data', 'units', 'seoul', 'gangnam_gu', 'nonhyeon_dong', 'UNIT_강남파라곤.csv');

if (!fs.existsSync(filePath)) {
  console.log('❌ 파일이 없습니다.');
  process.exit(1);
}

const content = fs.readFileSync(filePath, 'utf8');
const lines = content.split(/\r?\n/).filter(Boolean);

console.log(`\n📋 UNIT_강남파라곤.csv 상세 검사\n`);
console.log(`총 라인 수: ${lines.length}\n`);

// 헤더 확인
const headers = parseCSVLine(lines[0]);
console.log('헤더 컬럼:');
headers.forEach((h, i) => {
  console.log(`  [${i}] ${h}`);
});

console.log(`\n헤더 컬럼 수: ${headers.length}\n`);

// 데이터 라인 검사
let errorCount = 0;
const errors = [];
const exclusiveAreaIndex = headers.findIndex(h => h.trim() === 'exclusive_area_m2');
const buildingIndex = headers.findIndex(h => h.trim() === '건축물대장');
const zipIndex = headers.findIndex(h => h.trim() === '우편번호');

console.log(`필수 컬럼 인덱스:`);
console.log(`  exclusive_area_m2: ${exclusiveAreaIndex}`);
console.log(`  건축물대장: ${buildingIndex}`);
console.log(`  우편번호: ${zipIndex}\n`);

console.log('데이터 라인 검사:');
for (let i = 1; i < lines.length; i++) {
  const line = lines[i];
  if (!line.trim()) continue;
  
  const cols = parseCSVLine(line);
  
  if (cols.length !== headers.length) {
    console.log(`❌ 라인 ${i+1}: 컬럼 수 불일치 (헤더: ${headers.length}, 데이터: ${cols.length})`);
    errorCount++;
    errors.push({ line: i+1, issue: `컬럼 수 불일치: ${cols.length}개` });
    continue;
  }
  
  const exclusiveArea = (cols[exclusiveAreaIndex] || '').trim();
  const building = (cols[buildingIndex] || '').trim();
  const zip = (cols[zipIndex] || '').trim();
  
  const issues = [];
  if (!exclusiveArea && !building) {
    issues.push('전용면적+건축물대장 모두 없음');
  } else if (!exclusiveArea) {
    issues.push('전용면적 없음 (건축물대장만 있음)');
  } else if (!building) {
    issues.push('건축물대장 없음');
  }
  if (!zip) {
    issues.push('우편번호 없음');
  }
  
  if (issues.length > 0) {
    if (i <= 5 || i > lines.length - 5) {
      console.log(`⚠️  라인 ${i+1}: ${issues.join(', ')}`);
      console.log(`    데이터: ${cols.slice(0, 5).join(', ')}...`);
    }
    errorCount++;
    errors.push({ line: i+1, issues });
  }
}

console.log(`\n📊 결과:`);
console.log(`  총 데이터 라인: ${lines.length - 1}개`);
console.log(`  오류 라인: ${errorCount}개`);
console.log(`  정상 라인: ${lines.length - 1 - errorCount}개\n`);

if (errors.length > 0 && errors.length <= 20) {
  console.log('오류 상세:');
  errors.forEach(({ line, issue, issues }) => {
    console.log(`  라인 ${line}: ${issue || issues.join(', ')}`);
  });
} else if (errors.length > 20) {
  console.log(`오류가 너무 많습니다 (${errors.length}개). 처음 10개만 표시:`);
  errors.slice(0, 10).forEach(({ line, issue, issues }) => {
    console.log(`  라인 ${line}: ${issue || issues.join(', ')}`);
  });
}





























