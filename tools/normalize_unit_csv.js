const fs = require('fs');
const path = require('path');

/**
 * UNIT CSV 파일들을 gaepo_dong 형식으로 정규화
 * - post_code 컬럼을 우편번호로 변경
 * - 우편번호를 5자리로 변환 (4자리면 앞에 0 추가)
 */

function normalizeZipCode(zip) {
  if (!zip) return '';
  const s = zip.toString().trim();
  if (!s) return '';
  // 이미 5자리면 그대로 반환
  if (s.length === 5) return s;
  // 4자리면 앞에 0 추가
  if (s.length === 4) return '0' + s;
  // 그 외는 그대로 반환
  return s;
}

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
        // 이스케이프된 따옴표 ("")
        current += '"';
        i++; // 다음 따옴표 건너뛰기
      } else {
        // 따옴표 시작/끝
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      // 따옴표 밖의 쉼표는 필드 구분자
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  // 마지막 필드 추가
  result.push(current.trim());
  return result;
}

// CSV 라인 생성 함수 (필요시 따옴표 추가)
function createCSVLine(cols) {
  return cols.map(col => {
    const s = String(col || '');
    // 쉼표, 따옴표, 개행이 있으면 따옴표로 감싸기
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }).join(',');
}

function processCSVFile(filePath) {
  try {
    // 1. 백업 생성 (안전장치)
    const backupPath = filePath + '.backup';
    if (!fs.existsSync(backupPath)) {
      fs.copyFileSync(filePath, backupPath);
      console.log(`  📦 백업 생성: ${path.basename(backupPath)}`);
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/).filter(Boolean);
    if (lines.length === 0) {
      console.log(`  ⚠️  빈 파일: ${path.basename(filePath)}`);
      return false;
    }

    // 헤더 파싱 (제대로 된 CSV 파서 사용)
    const headers = parseCSVLine(lines[0]);
    
    // 필수 컬럼 검증
    const requiredCols = ['exclusive_area_m2', '건축물대장'];
    const missingCols = requiredCols.filter(col => !headers.some(h => h.trim() === col));
    if (missingCols.length > 0) {
      console.error(`  ✗  필수 컬럼 누락: ${missingCols.join(', ')} - ${path.basename(filePath)}`);
      return false;
    }
    
    // post_code 컬럼 인덱스 찾기
    const postCodeIndex = headers.findIndex(h => h.trim() === 'post_code');
    if (postCodeIndex === -1) {
      // 이미 우편번호 컬럼이 있거나 post_code가 없음
      const hasZip = headers.some(h => h.trim() === '우편번호' || h.trim() === 'zip' || h.trim() === 'postcode');
      if (hasZip) {
        console.log(`  ✓  이미 정규화됨: ${path.basename(filePath)}`);
        return false;
      }
      console.log(`  ⚠️  우편번호 컬럼 없음: ${path.basename(filePath)}`);
      return false;
    }

    // 헤더 수정: post_code -> 우편번호
    const newHeaders = [...headers];
    newHeaders[postCodeIndex] = '우편번호';

    // 데이터 라인 처리 및 검증
    const processedLines = [createCSVLine(newHeaders)];
    let modified = false;
    let errorCount = 0;
    const exclusiveAreaIndex = headers.findIndex(h => h.trim() === 'exclusive_area_m2');
    const buildingIndex = headers.findIndex(h => h.trim() === '건축물대장');

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) {
        processedLines.push('');
        continue;
      }

      // 제대로 된 CSV 파서 사용
      const cols = parseCSVLine(line);
      
      // 컬럼 수가 헤더와 다르면 원본 라인 그대로 사용
      if (cols.length !== headers.length) {
        console.warn(`  ⚠️  컬럼 수 불일치 (헤더: ${headers.length}, 데이터: ${cols.length}): ${path.basename(filePath)} 라인 ${i+1}`);
        processedLines.push(line);
        errorCount++;
        continue;
      }

      // 필수 데이터 검증 (exclusive_area_m2와 건축물대장이 비어있으면 안됨)
      const exclusiveArea = (cols[exclusiveAreaIndex] || '').trim();
      const building = (cols[buildingIndex] || '').trim();
      if (!exclusiveArea || !building) {
        console.warn(`  ⚠️  필수 데이터 누락 (라인 ${i+1}): exclusive_area_m2=${exclusiveArea}, 건축물대장=${building} - ${path.basename(filePath)}`);
        errorCount++;
        // 원본 라인 그대로 사용
        processedLines.push(line);
        continue;
      }

      // 우편번호 정규화
      const oldZip = cols[postCodeIndex] || '';
      const newZip = normalizeZipCode(oldZip);
      
      if (oldZip !== newZip) {
        cols[postCodeIndex] = newZip;
        modified = true;
      }

      processedLines.push(createCSVLine(cols));
    }

    // 오류가 너무 많으면 파일 저장하지 않음
    if (errorCount > lines.length * 0.1) { // 10% 이상 오류
      console.error(`  ✗  오류가 너무 많음 (${errorCount}개): ${path.basename(filePath)} - 파일 저장 취소`);
      return false;
    }

    // 파일 저장
    if (modified || postCodeIndex !== -1) {
      // 임시 파일에 먼저 저장
      const tempPath = filePath + '.tmp';
      fs.writeFileSync(tempPath, processedLines.join('\n'), 'utf8');
      
      // 검증: 임시 파일 읽어서 확인
      const verifyContent = fs.readFileSync(tempPath, 'utf8');
      const verifyLines = verifyContent.split(/\r?\n/).filter(Boolean);
      if (verifyLines.length < 2) {
        console.error(`  ✗  검증 실패: 파일이 너무 짧음 - ${path.basename(filePath)}`);
        fs.unlinkSync(tempPath);
        return false;
      }
      
      // 최종 검증: 첫 데이터 라인 확인
      const verifyHeaders = parseCSVLine(verifyLines[0]);
      const verifyData = parseCSVLine(verifyLines[1]);
      if (verifyData.length !== verifyHeaders.length) {
        console.error(`  ✗  검증 실패: 헤더와 데이터 컬럼 수 불일치 - ${path.basename(filePath)}`);
        fs.unlinkSync(tempPath);
        return false;
      }
      
      // 검증 통과 시 원본 파일 교체
      fs.renameSync(tempPath, filePath);
      console.log(`  ✓  수정 완료: ${path.basename(filePath)}${errorCount > 0 ? ` (경고: ${errorCount}개 라인)` : ''}`);
      return true;
    }

    return false;
  } catch (error) {
    console.error(`  ✗  오류: ${path.basename(filePath)} - ${error.message}`);
    return false;
  }
}

function processDirectory(dirPath) {
  if (!fs.existsSync(dirPath)) {
    console.log(`⚠️  디렉토리 없음: ${dirPath}`);
    return;
  }

  console.log(`\n📁 처리 중: ${dirPath}`);
  const items = fs.readdirSync(dirPath);
  let count = 0;

  for (const item of items) {
    const fullPath = path.join(dirPath, item);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      processDirectory(fullPath);
    } else if (item.startsWith('UNIT_') && item.endsWith('.csv')) {
      if (processCSVFile(fullPath)) {
        count++;
      }
    }
  }

  if (count > 0) {
    console.log(`  📊 총 ${count}개 파일 수정됨`);
  }
}

// 메인 실행
const targetDirs = [
  path.join(__dirname, '..', 'upload', 'data', 'units', 'seoul', 'gangnam_gu', 'dogok_dong')
];

console.log('🚀 UNIT CSV 파일 정규화 시작...\n');
console.log('대상 디렉토리:');
targetDirs.forEach(dir => console.log(`  - ${dir}`));

let totalModified = 0;
for (const dir of targetDirs) {
  const items = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.startsWith('UNIT_') && f.endsWith('.csv')) : [];
  for (const file of items) {
    const filePath = path.join(dir, file);
    if (processCSVFile(filePath)) {
      totalModified++;
    }
  }
}

console.log(`\n✅ 완료! 총 ${totalModified}개 파일이 수정되었습니다.`);





