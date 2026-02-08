const fs = require('fs');
const path = require('path');

function parseCsv(text) {
  const lines = text.split(/\r?\n/);
  if (!lines.length) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map((s) => s.trim());
  const rows = lines
    .slice(1)
    .filter(Boolean)
    .map((line) => {
      const cols = line.split(',');
      const row = {};
      headers.forEach((h, i) => {
        row[h] = (cols[i] || '').trim();
      });
      return row;
  });
  return { headers, rows };
}

function toCsv(headers, rows) {
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => (row[h] ?? '').toString()).join(','));
  }
  return lines.join('\n');
}

function parseExcel(filePath) {
  try {
    const XLSX = require('xlsx');
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
    
    if (!data.length) return { headers: [], rows: [] };
    
    const headers = data[0].map((s) => (s || '').toString().trim());
    const rows = data.slice(1).map((row) => {
      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = (row[i] || '').toString().trim();
      });
      return obj;
    });
    
    return { headers, rows, workbook, sheetName, worksheet };
  } catch (error) {
    throw new Error(`Excel 파일 읽기 실패: ${error.message}`);
  }
}

function toExcel(headers, rows, originalWorkbook, sheetName) {
  try {
    const XLSX = require('xlsx');
    const data = [headers];
    for (const row of rows) {
      data.push(headers.map((h) => (row[h] ?? '').toString()));
    }
    
    const worksheet = XLSX.utils.aoa_to_sheet(data);
    const workbook = originalWorkbook || XLSX.utils.book_new();
    
    if (originalWorkbook) {
      workbook.Sheets[sheetName] = worksheet;
    } else {
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName || 'Sheet1');
    }
    
    return workbook;
  } catch (error) {
    throw new Error(`Excel 파일 쓰기 실패: ${error.message}`);
  }
}

function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error('Usage: node tools/fill_test_csv.js <file_path>');
    process.exit(1);
  }

  const ext = path.extname(filePath).toLowerCase();
  const isExcel = ['.xlsx', '.xls'].includes(ext);
  
  let raw, headers, rows, workbook, sheetName;
  
  if (isExcel) {
    try {
      const result = parseExcel(filePath);
      headers = result.headers;
      rows = result.rows;
      workbook = result.workbook;
      sheetName = result.sheetName;
    } catch (error) {
      console.error(`Excel 파일 읽기 실패: ${error.message}`);
      process.exit(2);
    }
  } else {
    raw = fs.readFileSync(filePath, 'utf8');
    const parsed = parseCsv(raw);
    headers = parsed.headers;
    rows = parsed.rows;
  }
  
  const colA = 'A';
  const colB = 'B';
  
  if (!headers.includes(colA) || !headers.includes(colB)) {
    console.error('파일은 A, B 헤더를 포함해야 합니다.');
    process.exit(2);
  }

  // ============================================
  // Define B -> A rules (non-accumulative, global)
  // 이 객체만 수정해서 규칙을 바꾼다.
  // 예시:
  // const rules = { '114.48': '114.48', '124.57': '124.57', '124.58': '124.57' };
  // ============================================
  // 2025-12-16 새 규칙 - [디에이치아너힐즈] (단지/동 무시, test.csv 기준 전역 규칙)
  // B값일 경우 > A 값을, B열의 바로 좌측의 공란(A2부터)에 입력
  // C 헤드/열 생성 금지
  //
  // B  >  A
  // 49.4 > 49.4
  // 59.74, 59.87, 59.8 > 59.74
  // 76.17 > 76.17
  // 84.35, 84.63 > 84.35
  // 94.28 > 94.28
  // 94.84(128.15A) > 94.84
  // 94.84(128.15B) > 94.84
  // 106.98, 106.91, 106.66 > 106.98
  // 109.96 > 109.96
  // 124.24 > 124.24
  // 130.02 > 130.02
  // 131.32 > 131.32
  // 136.99 > 136.99
  // 148.26 > 148.26
  const rules = {
    '49.4': '49.4',
    '59.74': '59.74',
    '59.87': '59.74',
    '59.8': '59.74',
    '76.17': '76.17',
    '84.35': '84.35',
    '84.63': '84.35',
    '94.28': '94.28',
    '94.84': '94.84', // (128.15A/B는 sale_area 정보로 구분되지만, A/B 모두 94.84로 통일
    '106.98': '106.98',
    '106.91': '106.98',
    '106.66': '106.98',
    '109.96': '109.96',
    '124.24': '124.24',
    '130.02': '130.02',
    '131.32': '131.32',
    '136.99': '136.99',
    '148.26': '148.26',
  };
  // ============================================

  // Overwrite column A based on column B according to the rules
  // B값일 경우 > A 값을, B열의 바로 좌측의 공란(A2부터)에 입력
  if (!rules || Object.keys(rules).length === 0) {
    console.error('rules 객체가 비어 있습니다. fill_test_csv.js 안에서 B→A 규칙을 먼저 정의하세요.');
    process.exit(2);
  }
  
  let changed = 0;
  for (const row of rows) {
    const valB = (row[colB] || '').trim();
    if (!valB) continue;

    // A열이 이미 값이 있으면 건드리지 않는다 (공란만 채움)
    const currentA = (row[colA] || '').trim();
    if (currentA) continue;

    const targetValue = rules[valB];
    if (!targetValue) continue;

    row[colA] = targetValue;
    changed++;
  }
  
  if (changed > 0) {
    if (isExcel) {
      // Excel 파일 백업
      const backupPath = filePath + '.backup';
      fs.copyFileSync(filePath, backupPath);
      
      // Excel 파일 저장
      const updatedWorkbook = toExcel(headers, rows, workbook, sheetName);
      const XLSX = require('xlsx');
      XLSX.writeFile(updatedWorkbook, filePath);
    } else {
      // CSV 파일 백업 및 저장
      fs.writeFileSync(filePath + '.backup', raw, 'utf8');
      fs.writeFileSync(filePath, toCsv(headers, rows), 'utf8');
    }
  }
  console.log(`CHANGED=${changed}`);
}

if (require.main === module) {
  main();
}
