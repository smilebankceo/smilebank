const fs = require('fs');
const path = require('path');

/**
 * 특정 동 디렉토리의 우편번호를 post_code_index.csv에 추가하는 스크립트
 * 
 * 사용법:
 *   node tools/update_post_code_index_by_dong.js "seoul/gangnam_gu/daechi_dong"
 */

function normalizeSiName(si) {
  if (!si) return '';
  const s = si.trim();
  if (s.includes('서울')) return '서울특별시';
  if (s.includes('부산')) return '부산광역시';
  if (s.includes('대구')) return '대구광역시';
  if (s.includes('인천')) return '인천광역시';
  if (s.includes('광주')) return '광주광역시';
  if (s.includes('대전')) return '대전광역시';
  if (s.includes('울산')) return '울산광역시';
  if (s.includes('세종')) return '세종특별자치시';
  if (s.includes('경기')) return '경기도';
  if (s.includes('강원')) return '강원특별자치도';
  if (s.includes('충북') || s.includes('충청북')) return '충청북도';
  if (s.includes('충남') || s.includes('충청남')) return '충청남도';
  if (s.includes('전북') || s.includes('전라북')) return '전북특별자치도';
  if (s.includes('전남') || s.includes('전라남')) return '전라남도';
  if (s.includes('경북') || s.includes('경상북')) return '경상북도';
  if (s.includes('경남') || s.includes('경상남')) return '경상남도';
  if (s.includes('제주')) return '제주특별자치도';
  return s;
}

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return { headers: [], rows: [] };
  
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
  
  const headers = parseCSVLine(lines[0]);
  const rows = lines.slice(1).map(l => {
    const cols = parseCSVLine(l);
    const o = {};
    headers.forEach((h, i) => o[h] = (cols[i] || '').trim());
    return o;
  });
  return { headers, rows };
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

// 기존 post_code_index.csv 읽기
function loadExistingIndex(indexPath) {
  const existingMap = new Map(); // key: post_code|apartment_name|area -> record
  
  if (fs.existsSync(indexPath)) {
    try {
      const text = fs.readFileSync(indexPath, 'utf8').replace(/^\uFEFF/, ''); // BOM 제거
      const { headers, rows } = parseCSV(text);
      
      for (const row of rows) {
        const postCode = (row.post_code || '').toString().trim();
        const apartmentName = (row.apartment_name || '').trim();
        const area = (row.exclusive_area_m2 || '').toString().trim();
        
        if (postCode && apartmentName && area) {
          const key = `${postCode}|${apartmentName}|${area}`;
          existingMap.set(key, {
            post_code: postCode,
            apartment_name: apartmentName,
            exclusive_area_m2: area,
            address_si: (row.address_si || '').trim(),
            address_gu: (row.address_gu || '').trim(),
            address_dong: (row.address_dong || '').trim()
          });
        }
      }
    } catch (error) {
      console.error('기존 인덱스 파일 읽기 오류:', error.message);
    }
  }
  
  return existingMap;
}

// 특정 동 디렉토리에서 우편번호 추출
function extractPostCodesFromDong(dongDir) {
  const newRecords = new Map(); // key: post_code|apartment_name|area -> record
  
  if (!fs.existsSync(dongDir)) {
    console.error(`디렉토리가 없습니다: ${dongDir}`);
    return newRecords;
  }
  
  const files = fs.readdirSync(dongDir)
    .filter(f => f.startsWith('UNIT_') && f.endsWith('.csv'));
  
  console.log(`\n📁 처리할 파일 수: ${files.length}개`);
  
  for (const file of files) {
    const fullPath = path.join(dongDir, file);
    try {
      const text = fs.readFileSync(fullPath, 'utf8');
      const { headers, rows } = parseCSV(text);
      
      // 우편번호 컬럼 찾기 (대소문자 무시, 부분 일치 포함)
      let zipCol = '';
      const zipColNames = ['우편번호', 'zip', 'postcode', 'post_code', 'postal_code', '우편'];
      for (const colName of zipColNames) {
        const found = headers.find(h => 
          h.toLowerCase() === colName.toLowerCase() || 
          h.toLowerCase().includes(colName.toLowerCase())
        );
        if (found) {
          zipCol = found;
          break;
        }
      }
      
      if (!zipCol) {
        console.warn(`  ⚠️  ${file}: 우편번호 컬럼을 찾을 수 없습니다. 헤더: ${headers.join(', ')}`);
        continue;
      }
      
      console.log(`  📋 ${file}: 우편번호 컬럼 = "${zipCol}"`);
      
      let count = 0;
      let emptyZipCount = 0;
      let invalidZipCount = 0;
      for (const row of rows) {
        const postCode = (row[zipCol] || '').toString().trim();
        if (!postCode) {
          emptyZipCount++;
          continue;
        }
        // 5자리 숫자 또는 4자리 숫자도 허용 (앞에 0이 생략된 경우)
        if (!/^\d{4,5}$/.test(postCode)) {
          invalidZipCount++;
          continue;
        }
        // 4자리면 앞에 0 추가
        const normalizedPostCode = postCode.length === 4 ? '0' + postCode : postCode;
        
        const apartmentName = (row.apartment_name || '').trim();
        const area = parseFloat(row.exclusive_area_m2 || row.bldg_exclusive_area_m2 || '');
        if (!apartmentName || !Number.isFinite(area)) continue;
        
        const addressSi = normalizeSiName(row.address_si || '');
        const addressGu = (row.address_gu || '').trim();
        const addressDong = (row.address_dong || '').trim();
        
        const areaKey = area.toFixed(2);
        const key = `${normalizedPostCode}|${apartmentName}|${areaKey}`;
        
        if (!newRecords.has(key)) {
          newRecords.set(key, {
            post_code: normalizedPostCode,
            apartment_name: apartmentName,
            exclusive_area_m2: areaKey,
            address_si: addressSi || '서울특별시',
            address_gu: addressGu || '강남구',
            address_dong: addressDong || path.basename(dongDir).replace('_dong', '동')
          });
          count++;
        }
      }
      
      if (count > 0) {
        console.log(`  ✓ ${file}: ${count}건 추가`);
      } else if (rows.length > 0) {
        console.log(`  ⚠️  ${file}: 우편번호 없음 (빈값: ${emptyZipCount}, 잘못된 형식: ${invalidZipCount}, 총 행: ${rows.length})`);
      }
    } catch (error) {
      console.error(`  ✗ ${file} 처리 오류:`, error.message);
    }
  }
  
  return newRecords;
}

// 인덱스 파일 저장
function saveIndex(indexMap, indexPath) {
  const headers = [
    'post_code',
    'apartment_name',
    'exclusive_area_m2',
    'address_si',
    'address_gu',
    'address_dong'
  ];
  
  const allRows = Array.from(indexMap.values());
  
  // 정렬: post_code -> apartment_name -> area
  allRows.sort((a, b) => {
    if (a.post_code !== b.post_code) {
      return a.post_code.localeCompare(b.post_code);
    }
    if (a.apartment_name !== b.apartment_name) {
      return a.apartment_name.localeCompare(b.apartment_name);
    }
    return parseFloat(a.exclusive_area_m2) - parseFloat(b.exclusive_area_m2);
  });
  
  const lines = [headers.join(',')];
  for (const row of allRows) {
    const line = headers.map(h => {
      const val = row[h] || '';
      // CSV 이스케이프 처리
      if (val.includes(',') || val.includes('"') || val.includes('\n')) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    }).join(',');
    lines.push(line);
  }
  
  ensureDir(path.dirname(indexPath));
  // UTF-8 BOM 추가 (Excel 등에서 한글 깨짐 방지)
  const BOM = '\uFEFF';
  fs.writeFileSync(indexPath, BOM + lines.join('\n'), 'utf8');
  
  return allRows.length;
}

function main() {
  const dongPath = process.argv[2];
  if (!dongPath) {
    console.error('사용법: node tools/update_post_code_index_by_dong.js "seoul/gangnam_gu/daechi_dong"');
    process.exit(1);
  }
  
  const projectRoot = path.join(__dirname, '..');
  const dongDir = path.join(projectRoot, 'upload', 'data', 'units', dongPath);
  const indexPath = path.join(projectRoot, 'public', 'units', 'indexes', 'post_code_index.csv');
  
  console.log('📦 우편번호 인덱스 업데이트 시작...');
  console.log(`   대상 디렉토리: ${dongDir}`);
  console.log(`   인덱스 파일: ${indexPath}`);
  
  // 기존 인덱스 로드
  console.log('\n1️⃣  기존 인덱스 로드 중...');
  const existingIndex = loadExistingIndex(indexPath);
  console.log(`   기존 레코드 수: ${existingIndex.size}건`);
  
  // 새 데이터 추출
  console.log('\n2️⃣  새 데이터 추출 중...');
  const newRecords = extractPostCodesFromDong(dongDir);
  console.log(`   새 레코드 수: ${newRecords.size}건`);
  
  // 기존 데이터와 병합
  console.log('\n3️⃣  데이터 병합 중...');
  for (const [key, record] of newRecords.entries()) {
    existingIndex.set(key, record);
  }
  
  const addedCount = newRecords.size;
  const totalCount = existingIndex.size;
  const duplicateCount = newRecords.size - addedCount;
  
  console.log(`   추가된 레코드: ${addedCount}건`);
  console.log(`   중복 제거: ${duplicateCount}건`);
  console.log(`   총 레코드 수: ${totalCount}건`);
  
  // 저장
  console.log('\n4️⃣  인덱스 파일 저장 중...');
  const savedCount = saveIndex(existingIndex, indexPath);
  console.log(`   ✓ 저장 완료: ${savedCount}건`);
  
  // 통계
  const postCodeStats = new Map();
  for (const record of existingIndex.values()) {
    const pc = record.post_code;
    postCodeStats.set(pc, (postCodeStats.get(pc) || 0) + 1);
  }
  
  console.log(`\n📊 우편번호 통계:`);
  console.log(`   고유 우편번호 수: ${postCodeStats.size}개`);
  
  const topPostCodes = Array.from(postCodeStats.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  
  if (topPostCodes.length > 0) {
    console.log(`   상위 5개 우편번호:`);
    topPostCodes.forEach(([pc, count]) => {
      console.log(`     ${pc}: ${count}건`);
    });
  }
  
  console.log('\n✨ 완료!');
}

if (require.main === module) {
  main();
}

module.exports = { extractPostCodesFromDong, loadExistingIndex, saveIndex };

