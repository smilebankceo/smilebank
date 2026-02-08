const fs = require('fs');
const path = require('path');

/**
 * post_code_index.csv 자동 생성 스크립트
 * 
 * Units 데이터와 KB 시세 데이터를 스캔하여 우편번호별 인덱스를 생성합니다.
 * 
 * 사용법:
 *   node tools/build_post_code_index.js
 * 
 * 출력:
 *   public/units/indexes/post_code_index.csv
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
  
  // KB CSV 헤더가 2줄로 나뉘어진 경우 처리
  let headerLine = lines[0];
  let dataStart = 1;
  
  if (lines.length >= 2 && headerLine.includes('"구 평형') && lines[1].includes('(주택형*0.3025)')) {
    // 헤더가 두 줄로 나뉘어진 경우 합치기
    const h1 = headerLine.trim();
    const h2 = lines[1].trim();
    headerLine = h1.replace(/,\s*"구 평형\s*$/, '') + ',구 평형(주택형*0.3025),kb_price_1F,kb_price,kb_price_side';
    dataStart = 2;
  }
  
  const headers = parseCSVLine(headerLine);
  const rows = lines.slice(dataStart).map(line => {
    const cols = parseCSVLine(line);
    const row = {};
    headers.forEach((h, i) => {
      let val = (cols[i] || '').trim();
      // 따옴표 제거 (CSV에서 따옴표는 필드 구분용이므로)
      if (val.startsWith('"') && val.endsWith('"')) {
        val = val.slice(1, -1).replace(/""/g, '"');
      }
      row[h] = val;
    });
    return row;
  });
  
  return { headers, rows };
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Units 데이터에서 post_code 인덱스 생성
 */
function buildPostCodeIndexFromUnits(unitsDir, outputPath) {
  const indexMap = new Map(); // key: post_code -> Set of records
  
  function scanDir(dir) {
    if (!fs.existsSync(dir)) return;
    const items = fs.readdirSync(dir);
    
    for (const item of items) {
      const fullPath = path.join(dir, item);
      const stat = fs.statSync(fullPath);
      
      if (stat.isDirectory()) {
        scanDir(fullPath);
      } else if (item.startsWith('UNIT_') && item.endsWith('.csv')) {
        try {
          const text = fs.readFileSync(fullPath, 'utf8');
          const { headers, rows } = parseCSV(text);
          
          // post_code 컬럼 찾기
          const zipCol = headers.find(h => 
            ['우편번호', 'zip', 'postcode', 'post_code', 'postal_code'].includes(h)
          ) || '';
          
          for (const row of rows) {
            const postCode = (row[zipCol] || '').toString().trim();
            if (!postCode || !/^\d{5}$/.test(postCode)) continue;
            
            const apartmentName = (row.apartment_name || '').trim();
            const area = parseFloat(row.exclusive_area_m2 || row.bldg_exclusive_area_m2 || '');
            if (!apartmentName || !Number.isFinite(area)) continue;
            
            const addressSi = normalizeSiName(row.address_si || '');
            const addressGu = (row.address_gu || '').trim();
            const addressDong = (row.address_dong || '').trim();
            const dong = (row.dong || '').trim();
            const ho = (row.ho || '').trim();
            
            const lotMain = (row.lot_main_no || '').toString().trim();
            const lotSub = (row.lot_sub_no || '').toString().trim();
            const lotNo = lotSub && lotSub !== '0' ? `${lotMain}-${lotSub}` : lotMain;
            const roadName = (row.road_name || '').trim();
            const buildingMainNo = (row.building_main_no || '').toString().trim();
            
            // 중복 제거를 위한 키: post_code + apartment_name + area
            const areaKey = area.toFixed(2);
            const uniqueKey = `${postCode}|${apartmentName}|${areaKey}`;
            
            if (!indexMap.has(postCode)) {
              indexMap.set(postCode, new Map()); // 중복 제거를 위해 Map 사용
            }
            
            // 같은 아파트명+면적 조합은 하나만 저장
            if (!indexMap.get(postCode).has(uniqueKey)) {
              indexMap.get(postCode).set(uniqueKey, {
                post_code: postCode,
                apartment_name: apartmentName,
                exclusive_area_m2: areaKey,
                address_si: addressSi,
                address_gu: addressGu,
                address_dong: addressDong
              });
            }
          }
        } catch (error) {
          console.error(`파일 처리 오류: ${fullPath}`, error.message);
        }
      }
    }
  }
  
  scanDir(unitsDir);
  
  // CSV로 변환 (중복 제거된 데이터)
  const headers = [
    'post_code',
    'apartment_name',
    'exclusive_area_m2',
    'address_si',
    'address_gu',
    'address_dong'
  ];
  
  const allRows = [];
  for (const [postCode, uniqueRecords] of indexMap.entries()) {
    for (const record of uniqueRecords.values()) {
      allRows.push(record);
    }
  }
  
  // post_code로 정렬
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
  
  ensureDir(path.dirname(outputPath));
  // UTF-8 BOM 추가 (Excel 등에서 한글 깨짐 방지)
  const BOM = '\uFEFF';
  fs.writeFileSync(outputPath, BOM + lines.join('\n'), 'utf8');
  
  console.log(`✅ post_code_index.csv 생성 완료`);
  console.log(`   위치: ${outputPath}`);
  console.log(`   총 레코드 수: ${allRows.length}`);
  console.log(`   고유 우편번호 수: ${indexMap.size}`);
  
  // 통계 출력
  const stats = {};
  for (const [postCode, uniqueRecords] of indexMap.entries()) {
    stats[postCode] = uniqueRecords.size; // Map의 size 사용
  }
  const top10 = Object.entries(stats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  
  if (top10.length > 0) {
    console.log(`\n   상위 10개 우편번호:`);
    top10.forEach(([code, count]) => {
      console.log(`     ${code}: ${count}건`);
    });
  }
  
  return { totalRecords: allRows.length, uniquePostCodes: indexMap.size };
}

/**
 * KB 시세 데이터에서 post_code 인덱스 생성 (선택사항)
 */
function buildPostCodeIndexFromKB(kbDir, outputPath) {
  const indexMap = new Map();
  
  if (!fs.existsSync(kbDir)) {
    console.log(`⚠️  KB 디렉토리가 없습니다: ${kbDir}`);
    return null;
  }
  
  const files = fs.readdirSync(kbDir)
    .filter(f => /^KB_\d{8}\.csv$/.test(f))
    .sort();
  
  if (files.length === 0) {
    console.log(`⚠️  KB CSV 파일이 없습니다: ${kbDir}`);
    return null;
  }
  
  const latestFile = files[files.length - 1];
  const fullPath = path.join(kbDir, latestFile);
  
  try {
    const text = fs.readFileSync(fullPath, 'utf8');
    const { headers, rows } = parseCSV(text);
    
    const zipCol = headers.find(h => 
      ['우편번호', 'zip', 'postcode', 'post_code', 'postal_code'].includes(h)
    ) || '';
    
    const nameCol = headers.find(h => 
      ['apartment_name', 'apt_name'].includes(h)
    ) || '';
    
    const areaCol = 'exclusive_area_m2';
    
    for (const row of rows) {
      let postCode = (row[zipCol] || '').toString().trim();
      // 4자리 우편번호는 앞에 0을 붙여서 5자리로 변환
      if (/^\d{4}$/.test(postCode)) {
        postCode = '0' + postCode;
      }
      if (!postCode || !/^\d{5}$/.test(postCode)) continue;
      
      const apartmentName = (row[nameCol] || '').trim();
      const area = parseFloat(row[areaCol] || '');
      if (!apartmentName || !Number.isFinite(area)) continue;
      
      // 중복 제거를 위한 키: post_code + apartment_name + area
      const areaKey = area.toFixed(2);
      const uniqueKey = `${postCode}|${apartmentName}|${areaKey}`;
      
      if (!indexMap.has(postCode)) {
        indexMap.set(postCode, new Map()); // 중복 제거를 위해 Map 사용
      }
      
      // 같은 아파트명+면적 조합은 하나만 저장 (최신 시세 우선)
      if (!indexMap.get(postCode).has(uniqueKey)) {
        indexMap.get(postCode).set(uniqueKey, {
          post_code: postCode,
          apartment_name: apartmentName,
          exclusive_area_m2: areaKey,
          kb_price: (row.kb_price || '').trim(),
          kb_price_1F: (row.kb_price_1F || '').trim()
        });
      }
    }
    
    const headers_out = ['post_code', 'apartment_name', 'exclusive_area_m2', 'kb_price', 'kb_price_1F'];
    const allRows = [];
    for (const [postCode, uniqueRecords] of indexMap.entries()) {
      for (const record of uniqueRecords.values()) {
        allRows.push(record);
      }
    }
    
    allRows.sort((a, b) => {
      if (a.post_code !== b.post_code) {
        return a.post_code.localeCompare(b.post_code);
      }
      if (a.apartment_name !== b.apartment_name) {
        return a.apartment_name.localeCompare(b.apartment_name);
      }
      return parseFloat(a.exclusive_area_m2) - parseFloat(b.exclusive_area_m2);
    });
    
    const lines = [headers_out.join(',')];
    for (const row of allRows) {
      const line = headers_out.map(h => {
        const val = row[h] || '';
        if (val.includes(',') || val.includes('"') || val.includes('\n')) {
          return `"${val.replace(/"/g, '""')}"`;
        }
        return val;
      }).join(',');
      lines.push(line);
    }
    
    ensureDir(path.dirname(outputPath));
    // UTF-8 BOM 추가 (Excel 등에서 한글 깨짐 방지)
    const BOM = '\uFEFF';
    fs.writeFileSync(outputPath, BOM + lines.join('\n'), 'utf8');
    
    console.log(`✅ KB post_code_index.csv 생성 완료`);
    console.log(`   위치: ${outputPath}`);
    console.log(`   총 레코드 수: ${allRows.length}`);
    console.log(`   고유 우편번호 수: ${indexMap.size}`);
    
    return { totalRecords: allRows.length, uniquePostCodes: indexMap.size };
  } catch (error) {
    console.error(`KB 파일 처리 오류: ${fullPath}`, error.message);
    return null;
  }
}

function main() {
  const projectRoot = path.join(__dirname, '..');
  const unitsDir = path.join(projectRoot, 'upload', 'data', 'units');
  const kbDir = path.join(projectRoot, 'upload', 'data', 'kb');
  const outputDir = path.join(projectRoot, 'public', 'units', 'indexes');
  
  const unitsOutputPath = path.join(outputDir, 'post_code_index.csv');
  const kbOutputPath = path.join(outputDir, 'kb_post_code_index.csv');
  
  console.log('📦 post_code 인덱스 생성 시작...\n');
  
  // Units 데이터에서 인덱스 생성
  console.log('1️⃣  Units 데이터 스캔 중...');
  const unitsResult = buildPostCodeIndexFromUnits(unitsDir, unitsOutputPath);
  
  // KB 시세 데이터에서 인덱스 생성 (선택사항)
  console.log('\n2️⃣  KB 시세 데이터 스캔 중...');
  const kbResult = buildPostCodeIndexFromKB(kbDir, kbOutputPath);
  
  console.log('\n✨ 완료!');
  if (unitsResult) {
    console.log(`   Units 인덱스: ${unitsResult.totalRecords}건, ${unitsResult.uniquePostCodes}개 우편번호`);
  }
  if (kbResult) {
    console.log(`   KB 인덱스: ${kbResult.totalRecords}건, ${kbResult.uniquePostCodes}개 우편번호`);
  }
}

if (require.main === module) {
  main();
}

module.exports = { buildPostCodeIndexFromUnits, buildPostCodeIndexFromKB };

