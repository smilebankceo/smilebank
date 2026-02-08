# KB 시세 조회 앱 배포 가이드

## 📋 배포 전 체크리스트

### 필수 파일 확인
- [x] `public/kb/logo.png` - 로고 이미지
- [x] `public/kb/icon-192.png` - PWA 아이콘 (192x192)
- [x] `public/kb/icon-512.png` - PWA 아이콘 (512x512)
- [x] `public/kb/manifest.json` - PWA 매니페스트
- [x] `public/kb/service-worker.js` - Service Worker
- [x] `upload/data/kb/KB_YYYYMMDD.csv` - KB 시세 데이터 (최소 1개 파일)

### 환경 변수 확인
- [ ] `PORT` - 서버 포트 (기본값: 4000)
- [ ] `NODE_ENV` - 환경 설정 (production 권장)
- [ ] `PYTHON_API_URL` - Python API URL (챗봇 기능 사용 시)

### 보안 설정
- [ ] 관리자 코드 변경 (`smilebank2025` → 프로덕션용 코드)
- [ ] 고객관리 코드 변경 (`customer2025` → 프로덕션용 코드)
- [ ] HTTPS 설정 (PWA 필수)

---

## 🚀 배포 방법

### 방법 1: Vercel 배포 (추천 ⭐)

#### 장점
- ✅ 무료 플랜 제공
- ✅ 자동 HTTPS
- ✅ 자동 배포 (Git 연동)
- ✅ 빠른 CDN
- ✅ 간단한 설정

#### 단계별 가이드

**1단계: Vercel CLI 설치 (선택사항)**
```bash
npm install -g vercel
```

**2단계: Vercel 계정 생성**
1. https://vercel.com 접속
2. GitHub 계정으로 로그인

**3단계: 프로젝트 배포**

**옵션 A: Vercel 웹 대시보드 사용**
1. Vercel 대시보드에서 "New Project" 클릭
2. GitHub 저장소 선택
3. 프로젝트 설정:
   - Framework Preset: **Other**
   - Root Directory: `./`
   - Build Command: (비워두기)
   - Output Directory: (비워두기)
   - Install Command: `npm install`
4. Environment Variables (선택사항):
   - `NODE_ENV` = `production`
   - `PORT` = `4000` (또는 비워두기)
5. "Deploy" 클릭

**옵션 B: Vercel CLI 사용**
```bash
# 프로젝트 루트에서
vercel

# 프로덕션 배포
vercel --prod
```

**4단계: 도메인 설정**
- Vercel 대시보드 → Settings → Domains
- 기본 도메인: `your-project.vercel.app`
- **커스텀 도메인 추가**: `www.smilebank.ai.kr`
  - "Add Domain" 클릭
  - `www.smilebank.ai.kr` 입력
  - DNS 설정 안내에 따라 도메인 제공업체에서 DNS 레코드 추가
    - Type: `CNAME`
    - Name: `www`
    - Value: `cname.vercel-dns.com` (Vercel이 제공하는 값)

**5단계: 배포 확인**
- ✅ **프로덕션 URL**: `https://www.smilebank.ai.kr/kb`
- ⚠️ **경량 버전**: 보류 (당분간)

---

### 방법 2: Railway 배포

#### 장점
- ✅ 무료 플랜 제공 ($5 크레딧/월)
- ✅ 자동 HTTPS
- ✅ 간단한 설정

#### 단계별 가이드

**1단계: Railway 계정 생성**
1. https://railway.app 접속
2. GitHub 계정으로 로그인

**2단계: 프로젝트 배포**
1. "New Project" 클릭
2. "Deploy from GitHub repo" 선택
3. 저장소 선택
4. 자동으로 배포 시작

**3단계: 환경 변수 설정**
- Railway 대시보드 → Variables
- `NODE_ENV` = `production`
- `PORT` = (Railway가 자동 설정)

**4단계: 도메인 설정**
- Railway 대시보드 → Settings → Generate Domain
- **커스텀 도메인 추가**: `www.smilebank.ai.kr`
  - "Custom Domain" 클릭
  - `www.smilebank.ai.kr` 입력
  - DNS 설정 안내에 따라 CNAME 레코드 추가

---

### 방법 3: Render 배포

#### 장점
- ✅ 무료 플랜 제공
- ✅ 자동 HTTPS
- ✅ 쉬운 설정

#### 단계별 가이드

**1단계: Render 계정 생성**
1. https://render.com 접속
2. GitHub 계정으로 로그인

**2단계: Web Service 생성**
1. "New +" → "Web Service" 클릭
2. GitHub 저장소 선택
3. 설정:
   - Name: `smilebank-kb`
   - Environment: **Node**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Plan: **Free**

**3단계: 환경 변수 설정**
- Render 대시보드 → Environment
- `NODE_ENV` = `production`
- `PORT` = (Render가 자동 설정)

**4단계: 도메인 설정**
- Render 대시보드 → Settings → Custom Domain
- **커스텀 도메인 추가**: `www.smilebank.ai.kr`
  - "Add Custom Domain" 클릭
  - `www.smilebank.ai.kr` 입력
  - DNS 설정 안내에 따라 CNAME 레코드 추가

**5단계: 배포**
- "Create Web Service" 클릭
- 자동으로 배포 시작

---

### 방법 4: 자체 서버 배포 (VPS, AWS EC2 등)

#### 단계별 가이드

**1단계: 서버 준비**
```bash
# Ubuntu/Debian 예시
sudo apt update
sudo apt install -y nodejs npm git nginx
```

**2단계: Node.js 버전 확인**
```bash
node --version  # v18 이상 권장
npm --version
```

**3단계: 프로젝트 클론 및 설치**
```bash
git clone <your-repo-url>
cd smilebank
npm install --production
```

**4단계: PM2 설치 (프로세스 관리)**
```bash
npm install -g pm2
```

**5단계: 환경 변수 설정**
```bash
# .env 파일 생성
cat > .env << EOF
NODE_ENV=production
PORT=4000
EOF
```

**6단계: 서버 시작**
```bash
# PM2로 실행
pm2 start server/index.js --name smilebank-kb

# 자동 시작 설정
pm2 startup
pm2 save
```

**7단계: Nginx 설정 (리버스 프록시)**
```bash
sudo nano /etc/nginx/sites-available/smilebank
```

```nginx
server {
    listen 80;
    server_name www.smilebank.ai.kr smilebank.ai.kr;

    location / {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
# 심볼릭 링크 생성
sudo ln -s /etc/nginx/sites-available/smilebank /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

**8단계: SSL 인증서 설정 (Let's Encrypt)**
```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d www.smilebank.ai.kr -d smilebank.ai.kr
```

---

### 방법 5: Docker 배포

#### Dockerfile 생성
```dockerfile
FROM node:18-alpine

WORKDIR /app

# 패키지 파일 복사
COPY package*.json ./

# 의존성 설치
RUN npm ci --only=production

# 애플리케이션 파일 복사
COPY . .

# 포트 노출
EXPOSE 4000

# 서버 시작
CMD ["node", "server/index.js"]
```

#### .dockerignore 생성
```
node_modules
npm-debug.log
.git
.gitignore
.env
*.md
docs/
```

#### Docker 이미지 빌드 및 실행
```bash
# 이미지 빌드
docker build -t smilebank-kb .

# 컨테이너 실행
docker run -d \
  -p 4000:4000 \
  --name smilebank-kb \
  --restart unless-stopped \
  -v $(pwd)/upload:/app/upload \
  -v $(pwd)/data:/app/data \
  smilebank-kb
```

#### Docker Compose 사용 (권장)
```yaml
# docker-compose.yml
version: '3.8'
services:
  smilebank-kb:
    build: .
    ports:
      - "4000:4000"
    volumes:
      - ./upload:/app/upload
      - ./data:/app/data
    environment:
      - NODE_ENV=production
      - PORT=4000
    restart: unless-stopped
```

```bash
docker-compose up -d
```

---

## 🔒 HTTPS 설정 (필수)

PWA는 **HTTPS 환경에서만** 정상 작동합니다.

### 무료 SSL 인증서 옵션

1. **Let's Encrypt** (자체 서버)
   ```bash
   sudo certbot --nginx -d your-domain.com
   ```

2. **클라우드 플랫폼 자동 HTTPS**
   - Vercel, Railway, Render는 자동으로 HTTPS 제공
   - 별도 설정 불필요

---

## 📱 배포 후 확인사항

### 1. 기본 접속 확인
- [ ] `https://your-domain.com/kb` 접속 가능
- [ ] `https://your-domain.com/kb-lite` 접속 가능 (경량 버전)
- [ ] 스플래시 스크린 정상 표시
- [ ] 메인 화면 정상 로드

### 2. PWA 기능 확인
- [ ] **kb-lite** (`/kb-lite/`): 전용 Service Worker·Manifest로 **앱 설치** 가능
- [ ] 브라우저 개발자 도구(F12) → Application → Manifest
  - 모든 아이콘이 로드되는지 확인
  - Manifest 오류 없음
- [ ] Application → Service Workers
  - Service Worker 등록 확인 (kb, kb-lite 각각)
- [ ] 주소창에 자물쇠 아이콘 표시 (HTTPS)
- [ ] 모바일에서 "홈 화면에 추가" 기능 테스트

### 3. 기능 테스트
- [ ] KB 시세 조회 기능 정상 작동
- [ ] CSV 파일 로드 정상
- [ ] 에러 처리 정상

### 4. 모바일 테스트
- [ ] 실제 스마트폰에서 접속
- [ ] "홈 화면에 추가" 기능 테스트
- [ ] 스플래시 스크린 동작 확인
- [ ] 전체화면 모드 확인 (standalone)

---

## 🐛 문제 해결

### Service Worker 에러
**증상**: Service Worker가 등록되지 않음

**해결 방법**:
1. HTTPS 환경인지 확인 (필수)
2. 브라우저 캐시 삭제
3. Service Worker 재등록:
   - 개발자 도구 → Application → Service Workers → Unregister
   - 페이지 새로고침

### 아이콘 404 에러
**증상**: `icon-192.png`, `icon-512.png` 파일을 찾을 수 없음

**해결 방법**:
1. 파일 경로 확인: `public/kb/icon-192.png`
2. 파일이 존재하는지 확인
3. 없으면 생성:
   - `public/kb/convert-svg-to-png.html` 접속
   - 또는 온라인 도구 사용

### 로고 이미지 로드 실패
**증상**: 스플래시 스크린에 로고가 표시되지 않음

**해결 방법**:
1. `public/kb/logo.png` 파일 확인
2. 브라우저 콘솔에서 에러 확인
3. 파일 경로 확인 (`index.html`의 `src` 속성)

### KB CSV 로드 실패
**증상**: "KB 최신 CSV 불러오기 실패" 에러

**해결 방법**:
1. `upload/data/kb/` 디렉토리에 CSV 파일이 있는지 확인
2. 파일명 형식: `KB_YYYYMMDD.csv` (예: `KB_20251030.csv`)
3. 서버 로그 확인

### CORS 에러
**증상**: 브라우저 콘솔에 CORS 관련 에러

**해결 방법**:
1. 서버에서 CORS 헤더 설정 확인
2. `server/index.js`에 CORS 미들웨어 추가 (필요시)

---

## 📊 배포 플랫폼 비교

| 플랫폼 | 무료 플랜 | HTTPS | 자동 배포 | 추천 용도 |
|--------|----------|-------|----------|----------|
| **Vercel** | ✅ | ✅ | ✅ | **개발/프로덕션** ⭐ |
| **Railway** | ✅ ($5/월) | ✅ | ✅ | 프로덕션 |
| **Render** | ✅ | ✅ | ✅ | 프로덕션 |
| **자체 서버** | ❌ | 수동 설정 | 수동 | 엔터프라이즈 |
| **Docker** | ❌ | 수동 설정 | 수동 | 컨테이너 환경 |

---

## 💡 추천 배포 방법

### 개발/테스트용
**Vercel** (가장 간단, 추천 ⭐)
- 무료 플랜
- 자동 HTTPS
- Git 연동 자동 배포

### 프로덕션용
**Railway** 또는 **Render**
- 안정적
- 무료 플랜 제공
- 자동 HTTPS

### 엔터프라이즈
**자체 서버 + Docker**
- 완전한 제어
- 커스텀 설정 가능
- 확장성

---

## 📝 배포 후 체크리스트

- [ ] HTTPS 설정 완료
- [ ] 도메인 연결 완료
- [ ] PWA 설치 가능 확인
- [ ] 스플래시 스크린 동작 확인
- [ ] KB 시세 조회 기능 정상 작동
- [ ] 모바일 테스트 완료
- [ ] 에러 로그 모니터링 설정 (선택사항)

---

## 🔄 업데이트 배포

### Vercel
- Git에 푸시하면 자동 배포
- 또는 `vercel --prod` 명령어 사용

### Railway/Render
- Git에 푸시하면 자동 배포
- 또는 대시보드에서 "Redeploy" 클릭

### 자체 서버
```bash
git pull
npm install --production
pm2 restart smilebank-kb
```

---

**작성일**: 2025-01-XX  
**버전**: 1.0

