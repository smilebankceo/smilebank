# KB 시세 조회 앱 빠른 배포 가이드

## 🎯 배포 목표

- **도메인**: `https://www.smilebank.ai.kr/kb`
- **호스팅**: 가비아
- ⚠️ **경량 버전**: 보류 (당분간)

---

## 🚀 빠른 배포 (Vercel)

### 방법 1: Vercel 웹 대시보드 (추천 ⭐)

#### 1단계: Vercel 계정 생성
1. https://vercel.com 접속
2. GitHub 계정으로 로그인

#### 2단계: 프로젝트 배포
1. Vercel 대시보드에서 **"New Project"** 클릭
2. GitHub 저장소 선택 (`smilebank`)
3. 프로젝트 설정:
   - **Framework Preset**: `Other`
   - **Root Directory**: `./`
   - **Build Command**: (비워두기)
   - **Output Directory**: (비워두기)
   - **Install Command**: `npm install`
4. **Environment Variables** (선택사항):
   - `NODE_ENV` = `production`
5. **"Deploy"** 클릭

#### 3단계: 도메인 연결
1. 배포 완료 후 → **Settings** → **Domains**
2. **"Add Domain"** 클릭
3. `www.smilebank.ai.kr` 입력
4. **"Add"** 클릭
5. DNS 설정 안내 확인:
   - **Type**: `CNAME`
   - **Name**: `www`
   - **Value**: `cname.vercel-dns.com` (Vercel이 제공하는 값)

#### 4단계: DNS 설정
도메인 제공업체(가비아, 후이즈 등)에 접속하여:

```
호스트: www
타입: CNAME
값: cname.vercel-dns.com (또는 Vercel이 제공하는 값)
TTL: 3600
```

#### 5단계: 확인
- DNS 전파 대기 (5분~48시간)
- `https://www.smilebank.ai.kr/kb` 접속 확인
- SSL 인증서 자동 발급 확인 (5~10분)

---

### 방법 2: Vercel CLI 사용

#### 1단계: Vercel CLI 설치
```bash
npm install -g vercel
```

#### 2단계: 로그인
```bash
vercel login
```

#### 3단계: 배포
```bash
# 프로젝트 루트에서
vercel --prod
```

#### 4단계: 도메인 연결
- Vercel 대시보드 → Settings → Domains
- `www.smilebank.ai.kr` 추가
- DNS 설정 (위와 동일)

---

### 방법 3: 배포 스크립트 사용

#### Windows (PowerShell)
```powershell
.\deploy.ps1
```

#### Linux/Mac
```bash
chmod +x deploy.sh
./deploy.sh
```

---

## ✅ 배포 전 체크리스트

### 필수 파일 확인
- [ ] `public/kb/logo.png` 존재
- [ ] `public/kb/icon-192.png` 존재
- [ ] `public/kb/icon-512.png` 존재
- [ ] `public/kb/manifest.json` 존재
- [ ] `upload/data/kb/KB_YYYYMMDD.csv` 최소 1개 파일 존재

### 코드 확인
- [ ] `server/index.js` - `/kb` 라우팅 확인
- [ ] `vercel.json` - 배포 설정 확인

---

## 🔍 배포 후 확인

### 접속 확인
- [ ] `https://www.smilebank.ai.kr/kb` 접속 가능
- [ ] HTTPS 자물쇠 아이콘 표시
- [ ] 스플래시 스크린 정상 표시

### 기능 테스트
- [ ] KB 시세 조회 기능 정상 작동
- [ ] 에러 처리 정상

### PWA 기능 확인
- [ ] Manifest 파일 로드 확인
- [ ] Service Worker 등록 확인
- [ ] "홈 화면에 추가" 기능 테스트

---

## 🐛 문제 해결

### 배포 실패
1. Vercel 대시보드 → Deployments → 로그 확인
2. `package.json` 의존성 확인
3. `vercel.json` 설정 확인

### 도메인 연결 실패
1. DNS 설정 확인
2. DNS 전파 대기 (최대 48시간)
3. Vercel 대시보드에서 도메인 상태 확인

### 404 에러
1. 서버 라우팅 확인 (`/kb` 경로)
2. Vercel 대시보드 → Settings → Routes 확인

---

## 📞 추가 도움말

- **가비아 호스팅 가이드**: `docs/GABIA_DEPLOYMENT.md` ⭐ (가비아 사용 시)
- **상세 배포 가이드**: `docs/DEPLOYMENT_KB_APP.md`
- **도메인 설정 가이드**: `docs/DOMAIN_SETUP.md`
- **배포 체크리스트**: `DEPLOY_CHECKLIST.md`

---

**배포 완료 후**: `https://www.smilebank.ai.kr/kb` 접속하여 확인하세요! 🎉

