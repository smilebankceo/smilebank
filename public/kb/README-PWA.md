# PWA 앱 배포 가이드

## 완료된 작업

1. ✅ `manifest.json` - PWA 설정 파일 생성
2. ✅ `service-worker.js` - 오프라인 지원 및 캐싱
3. ✅ 스플래시 스크린 구현 - 앱 실행 시 회사 로고 화면 표시
4. ✅ `index.html` - PWA 메타 태그 및 manifest 링크 추가

## 필요한 작업

### 1. 아이콘 이미지 준비

현재 SVG 파일이 생성되어 있습니다:
- `icon-192.svg`
- `icon-512.svg`

**PNG 파일로 변환 방법:**

**방법 1: 브라우저에서 변환 (권장)**
1. `http://localhost:4000/kb/convert-svg-to-png.html` 접속
2. "192x192 PNG 다운로드" 버튼 클릭
3. "512x512 PNG 다운로드" 버튼 클릭
4. 다운로드된 파일을 `public/kb/` 디렉토리에 배치

**방법 2: 실제 회사 로고 사용**
1. 회사 로고 이미지를 192x192, 512x512 크기로 준비
2. `icon-192.png`, `icon-512.png` 파일명으로 저장
3. `public/kb/` 디렉토리에 배치

**방법 3: 온라인 도구 사용**
1. https://convertio.co/svg-png/ 접속
2. `icon-192.svg` 업로드 → PNG로 변환 → 다운로드
3. `icon-512.svg` 업로드 → PNG로 변환 → 다운로드
4. 다운로드된 파일을 `public/kb/` 디렉토리에 배치

### 2. 스플래시 스크린 로고 변경 (선택사항)

현재 스플래시 스크린에는 "KB" 텍스트가 표시됩니다.

**회사 로고 이미지로 변경하려면:**

1. `public/kb/index.html` 파일 열기
2. 스플래시 스크린 부분 수정:
```html
<div id="splash-screen" class="splash-screen">
  <div class="splash-content">
    <img src="./logo.png" alt="로고" class="splash-logo-img" />
    <div class="splash-title">KB아파트 시세 조회</div>
  </div>
</div>
```

3. `public/kb/styles.css`에 이미지 스타일 추가:
```css
.splash-logo-img {
  width: 120px;
  height: 120px;
  margin-bottom: 16px;
  animation: fadeInUp 0.6s ease;
}
```

### 3. HTTPS 설정 (배포 시 필수)

PWA는 HTTPS 환경에서만 정상 작동합니다.

**개발 환경:**
- `http://localhost:4000` - 개발 중에는 localhost에서도 작동

**배포 환경:**
- HTTPS 인증서 필요
- 도메인 설정 필요

**배포 방법:**
1. 호스팅 서비스 선택 (예: Vercel, Netlify, AWS, Azure)
2. HTTPS 설정
3. 도메인 연결
4. 앱 배포

### 4. 앱 설치 안내

**Android:**
1. Chrome 브라우저에서 `https://yourdomain.com/kb/` 접속
2. 주소창의 "설치" 버튼 또는 메뉴에서 "홈 화면에 추가" 클릭
3. 앱이 홈 화면에 추가됨

**iOS:**
1. Safari 브라우저에서 `https://yourdomain.com/kb/` 접속
2. 공유 버튼 (□↑) 클릭
3. "홈 화면에 추가" 선택
4. 앱이 홈 화면에 추가됨

## 테스트 방법

1. 서버 실행: `npm start` 또는 `node server/index.js`
2. 브라우저에서 `http://localhost:4000/kb/` 접속
3. 개발자 도구 (F12) → Application 탭 → Manifest 확인
4. Service Worker 등록 확인
5. 스플래시 스크린 동작 확인 (페이지 새로고침)

## 문제 해결

**Service Worker가 등록되지 않음:**
- HTTPS 환경인지 확인
- `service-worker.js` 파일 경로 확인
- 브라우저 콘솔에서 에러 확인

**아이콘이 표시되지 않음:**
- `icon-192.png`, `icon-512.png` 파일이 `public/kb/` 디렉토리에 있는지 확인
- 파일 권한 확인

**스플래시 스크린이 표시되지 않음:**
- 브라우저 콘솔에서 JavaScript 에러 확인
- CSS 파일 로드 확인

## 참고 사항

- PWA는 모바일 브라우저에서 가장 잘 작동합니다
- 데스크톱 브라우저에서는 일부 기능이 제한될 수 있습니다
- Service Worker는 캐시를 관리하므로, 업데이트 시 캐시를 지워야 할 수 있습니다

