const fs = require('fs');
const path = require('path');

function restore(filePath){
  const backup = filePath + '.backup';
  if (!fs.existsSync(backup)){
    console.error('Backup not found:', backup);
    process.exit(2);
  }
  const data = fs.readFileSync(backup);
  fs.writeFileSync(filePath, data);
  console.log('RESTORED', filePath);
}

function main(){
  const dir = process.argv[2];
  const pattern = process.argv[3] || '';
  if (!dir){
    console.error('Usage: node tools/restore_from_backup.js <dir> [namePattern]');
    process.exit(1);
  }
  const items = fs.readdirSync(dir);
  let count = 0;
  for (const it of items){
    if (!it.endsWith('.csv')) continue;
    if (pattern && !it.includes(pattern)) continue;
    const full = path.join(dir, it);
    restore(full);
    count++;
  }
  console.log('FILES', count);
}

if (require.main === module){
  main();
}


