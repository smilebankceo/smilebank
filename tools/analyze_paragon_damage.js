const fs = require('fs');
const path = require('path');

// CSV 파싱 함수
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

const content = fs.readFileSync(filePath, 'utf8');
const lines = content.split(/\r?\n/).filter(Boolean);

const headers = parseCSVLine(lines[0]);
const exclusiveAreaIndex = headers.findIndex(h => h.trim() === 'exclusive_area_m2');
const buildingIndex = headers.findIndex(h => h.trim() === '건축물대장');
const zipIndex = headers.findIndex(h => h.trim() === '우편번호');

console.log(`\n📋 UNIT_강남파라곤.csv 손상 분석\n`);
console.log(`필수 컬럼 인덱스:`);
console.log(`  exclusive_area_m2: [${exclusiveAreaIndex}]`);
console.log(`  건축물대장: [${buildingIndex}]`);
console.log(`  우편번호: [${zipIndex}]\n`);

let totalLines = 0;
let missingExclusiveArea = 0;
let missingBuilding = 0;
let missingZip = 0;
let missingAll = 0;

const damagedLines = [];

for (let i = 1; i < lines.length; i++) {
  const line = lines[i];
  if (!line.trim()) continue;
  
  totalLines++;
  const cols = parseCSVLine(line);
  
  if (cols.length !== headers.length) {
    damagedLines.push({ line: i+1, issue: `컬럼 수 불일치: ${cols.length}개 (헤더: ${headers.length}개)` });
    continue;
  }
  
  const exclusiveArea = (cols[exclusiveAreaIndex] || '').trim();
  const building = (cols[buildingIndex] || '').trim();
  const zip = (cols[zipIndex] || '').trim();
  
  const issues = [];
  if (!exclusiveArea) {
    missingExclusiveArea++;
    issues.push('전용면적없음');
  }
  if (!building) {
    missingBuilding++;
    issues.push('건축물대장없음');
  }
  if (!zip) {
    missingZip++;
    issues.push('우편번호없음');
  }
  
  if (issues.length > 0) {
    if (!exclusiveArea && !building && !zip) {
      missingAll++;
    }
    damagedLines.push({ 
      line: i+1, 
      issues,
      exclusiveArea,
      building,
      zip,
      sample: cols.slice(0, 3).join(',')
    });
  }
}

console.log(`📊 손상 통계:`);
console.log(`  총 데이터 라인: ${totalLines}개`);
console.log(`  전용면적 없음: ${missingExclusiveArea}개`);
console.log(`  건축물대장 없음: ${missingBuilding}개`);
console.log(`  우편번호 없음: ${missingZip}개`);
console.log(`  모두 없음: ${missingAll}개`);
console.log(`  손상된 라인: ${damagedLines.length}개\n`);

if (damagedLines.length > 0) {
  console.log(`❌ 손상된 라인 샘플 (처음 20개):`);
  damagedLines.slice(0, 20).forEach(({ line, issues, exclusiveArea, building, zip }) => {
    console.log(`  라인 ${line}: ${issues.join(', ')} | 전용면적='${exclusiveArea}', 건축물대장='${building}', 우편번호='${zip}'`);
  });
  
  if (damagedLines.length > 20) {
    console.log(`  ... 외 ${damagedLines.length - 20}개 라인 손상됨`);
  }
}





























