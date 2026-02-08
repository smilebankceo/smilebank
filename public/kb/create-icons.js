// 간단한 아이콘 생성 스크립트 (Node.js 환경에서 실행)
// 사용법: node create-icons.js

const fs = require('fs');
const path = require('path');

// 간단한 SVG 아이콘 생성 (KB 로고 스타일)
function createSVGIcon(size) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="#2563eb" rx="${size * 0.2}"/>
  <text x="50%" y="50%" font-family="Arial, sans-serif" font-size="${size * 0.4}" font-weight="bold" fill="#ffffff" text-anchor="middle" dominant-baseline="middle">KB</text>
</svg>`;
}

// SVG를 HTML Canvas로 변환하여 PNG로 저장하는 방법
// Node.js에서는 canvas 라이브러리가 필요하므로, 
// 대신 브라우저에서 실행하거나 온라인 SVG to PNG 변환 도구 사용

// 여기서는 SVG 파일만 생성하고, 
// 실제 PNG는 브라우저에서 SVG를 열어서 스크린샷을 찍거나
// 온라인 도구를 사용하거나, 또는 sharp/canvas 라이브러리를 사용해야 합니다.

const iconDir = __dirname;
const sizes = [192, 512];

console.log('아이콘 SVG 파일 생성 중...');
sizes.forEach(size => {
  const svg = createSVGIcon(size);
  const svgPath = path.join(iconDir, `icon-${size}.svg`);
  fs.writeFileSync(svgPath, svg, 'utf8');
  console.log(`✓ icon-${size}.svg 생성 완료`);
});

console.log('\n📝 다음 단계:');
console.log('1. SVG 파일을 PNG로 변환 (온라인 도구 사용: https://convertio.co/svg-png/)');
console.log('2. 또는 실제 회사 로고 이미지를 사용');
console.log('3. icon-192.png, icon-512.png 파일을 public/kb/ 디렉토리에 배치');

