# KB 시세 조회 앱 배포 체크리스트

## 📋 배포 전 체크리스트

### 필수 파일 확인
- [ ] `public/kb/logo.png` - 로고 이미지 존재
- [ ] `public/kb/icon-192.png` - PWA 아이콘 (192x192)
- [ ] `public/kb/icon-512.png` - PWA 아이콘 (512x512)
- [ ] `public/kb/manifest.json` - PWA 매니페스트
- [ ] `public/kb/service-worker.js` - Service Worker
- [ ] `public/kb-lite/manifest.json` - 경량 버전 PWA 매니페스트
- [ ] `public/kb-lite/service-worker.js` - 경량 버전 Service Worker (앱 설치용)
- [ ] `upload/data/kb/KB_YYYYMMDD.csv` - KB 시세 데이터 (최소 1개)

### 코드 확인
- [ ] `server/index.js` - 서버 라우팅 정상
- [ ] `public/kb/index.html` - HTML 파일 정상
- [ ] `public/kb/main.js` - JavaScript 파일 정상
- [ ] `public/kb-lite/index.html` - 경량 버전 HTML 정상
- [ ] `public/kb-lite/main.js` - 경량 버전 JavaScript 정상

### 환경 변수
- [ ] `.env.example` 파일 존재
- [ ] 프로덕션 환경 변수 설정 (플랫폼별)

### 보안 설정
- [ ] 관리자 코드 변경 (프로덕션용)
- [ ] 고객관리 코드 변경 (프로덕션용)
- [ ] 민감한 정보 하드코딩 제거

### 설정 파일
- [ ] `vercel.json` - Vercel 배포 설정 (Vercel 사용 시)
- [ ] `package.json` - 스크립트 및 의존성 확인
- [ ] `.gitignore` - 불필요한 파일 제외 확인

---

## 🚀 배포 단계

### 1. 로컬 테스트
- [ ] `npm install` 성공
- [ ] `npm start` 성공
- [ ] `http://localhost:4000/kb` 접속 가능
- [ ] `http://localhost:4000/kb-lite` 접속 가능
- [ ] KB 시세 조회 기능 정상 작동

### 2. Git 커밋
- [ ] 변경사항 커밋
- [ ] Git 푸시

### 3. 배포 플랫폼 설정
- [ ] 플랫폼 계정 생성/로그인
- [ ] 프로젝트 연결 (GitHub 저장소)
- [ ] 환경 변수 설정
- [ ] 빌드 설정 확인

### 4. 배포 실행
- [ ] 배포 시작
- [ ] 배포 로그 확인
- [ ] 배포 성공 확인

---

## ✅ 배포 후 확인

### 기본 접속
- [ ] 프로덕션 URL 접속 가능
- [ ] HTTPS 설정 확인 (자물쇠 아이콘)
- [ ] 스플래시 스크린 정상 표시
- [ ] 메인 화면 정상 로드

### PWA 기능 (kb 및 kb-lite)
- [ ] Manifest 파일 로드 확인
- [ ] Service Worker 등록 확인 (kb, kb-lite 각각)
- [ ] 아이콘 표시 확인
- [ ] **kb-lite** `https://도메인/kb-lite/` 접속 후 "앱 설치" 또는 "홈 화면에 추가" 테스트

### 기능 테스트
- [ ] KB 시세 조회 정상 작동
- [ ] 경량 버전 (`/kb-lite`) 정상 작동
- [ ] 에러 처리 정상

### 모바일 테스트
- [ ] 실제 스마트폰에서 접속
- [ ] "홈 화면에 추가" 기능 테스트
- [ ] 전체화면 모드 확인
- [ ] 터치 인터랙션 정상

---

## 🔧 문제 해결 체크리스트

### Service Worker 에러
- [ ] HTTPS 환경 확인
- [ ] 브라우저 캐시 삭제
- [ ] Service Worker 재등록

### 아이콘 404 에러
- [ ] 파일 경로 확인
- [ ] 파일 존재 확인
- [ ] 파일 권한 확인

### KB CSV 로드 실패
- [ ] CSV 파일 존재 확인
- [ ] 파일명 형식 확인 (`KB_YYYYMMDD.csv`)
- [ ] 서버 로그 확인

---

## 📝 배포 정보 기록

### 배포 정보
- 배포 날짜: ___________
- 배포 플랫폼: ___________
- **프로덕션 도메인**: `www.smilebank.ai.kr`
- **KB 앱 URL**: `https://www.smilebank.ai.kr/kb`
- **KB 경량 앱 URL**: `https://www.smilebank.ai.kr/kb-lite/` (PWA 설치 가능)
- **호스팅**: 가비아
- 배포 버전: ___________

### 담당자
- 배포 담당자: ___________
- 테스트 담당자: ___________

### 비고
- ___________
- ___________

---

**체크리스트 완료 후 배포 진행**

