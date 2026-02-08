# 배포 가이드

## 📋 배포 전 체크리스트

### 1. 필수 파일 확인
- [ ] `logo.png` 파일이 `public/kb/` 디렉토리에 있는지 확인
- [ ] `icon-192.png`, `icon-512.png` 파일이 있는지 확인 (없으면 생성)
- [ ] 모든 의존성이 `package.json`에 포함되어 있는지 확인

### 2. 환경 변수 설정
- [ ] 포트 번호 확인 (기본값: 4000)
- [ ] 데이터 디렉토리 경로 확인 (`upload/data/kb`, `upload/data/units`)

### 3. 보안 설정
- [ ] 관리자 코드 확인 (`smilebank2025`)
- [ ] 민감한 정보가 코드에 하드코딩되지 않았는지 확인

---

## 🚀 배포 방법

### 방법 1: Vercel 배포 (가장 간단, 추천)

#### 장점
- 무료 플랜 제공
- 자동 HTTPS
- 자동 배포 (Git 연동)
- 빠른 CDN

#### 단계별 가이드

**1단계: Vercel 계정 생성**
1. https://vercel.com 접속
2. GitHub 계정으로 로그인

**2단계: 프로젝트 준비**
```bash
# 프로젝트 루트에 vercel.json 생성
```

**3단계: vercel.json 파일 생성**
```json
{
  "version": 2,
  "builds": [
    {
      "src": "server/index.js",
      "use": "@vercel/node"
    }
  ],
  "routes": [
    {
      "src": "/kb/(.*)",
      "dest": "/server/index.js"
    },
    {
      "src": "/(.*)",
      "dest": "/server/index.js"
    }
  ]
}
```

**4단계: Vercel에 배포**
1. Vercel 대시보드에서 "New Project" 클릭
2. GitHub 저장소 선택
3. 프로젝트 설정:
   - Framework Preset: Other
   - Root Directory: ./
   - Build Command: (비워두기)
   - Output Directory: (비워두기)
4. "Deploy" 클릭

**5단계: 환경 변수 설정 (필요시)**
- Vercel 대시보드 → Settings → Environment Variables
- `PORT` 변수 추가 (선택사항, 기본값 사용 가능)

**6단계: 도메인 설정**
- Vercel 대시보드 → Settings → Domains
- 커스텀 도메인 추가 (선택사항)

---

### 방법 2: Railway 배포

#### 장점
- 무료 플랜 제공
- 자동 HTTPS
- 간단한 설정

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
- `PORT` 변수 추가 (선택사항)

**4단계: 도메인 설정**
- Railway 대시보드 → Settings → Generate Domain
- 또는 커스텀 도메인 추가

---

### 방법 3: Render 배포

#### 장점
- 무료 플랜 제공
- 자동 HTTPS
- 쉬운 설정

#### 단계별 가이드

**1단계: Render 계정 생성**
1. https://render.com 접속
2. GitHub 계정으로 로그인

**2단계: Web Service 생성**
1. "New +" → "Web Service" 클릭
2. GitHub 저장소 선택
3. 설정:
   - Name: smilebank
   - Environment: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Plan: Free

**3단계: 환경 변수 설정**
- Render 대시보드 → Environment
- `PORT` 변수 추가 (Render가 자동으로 설정)

**4단계: 배포**
- "Create Web Service" 클릭
- 자동으로 배포 시작

---

### 방법 4: 자체 서버 배포 (VPS, AWS EC2 등)

#### 장점
- 완전한 제어
- 커스텀 설정 가능

#### 단계별 가이드

**1단계: 서버 준비**
```bash
# Ubuntu/Debian 예시
sudo apt update
sudo apt install -y nodejs npm git
```

**2단계: 프로젝트 클론**
```bash
git clone <your-repo-url>
cd smilebank
npm install
```

**3단계: PM2 설치 (프로세스 관리)**
```bash
npm install -g pm2
```

**4단계: 환경 변수 설정**
```bash
# .env 파일 생성 (선택사항)
PORT=4000
```

**5단계: 서버 시작**
```bash
# PM2로 실행
pm2 start server/index.js --name smilebank

# 또는 직접 실행
npm start
```

**6단계: PM2 자동 시작 설정**
```bash
pm2 startup
pm2 save
```

**7단계: Nginx 설정 (리버스 프록시)**
```nginx
# /etc/nginx/sites-available/smilebank
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

**8단계: SSL 인증서 설정 (Let's Encrypt)**
```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

---

### 방법 5: Docker 배포

#### 장점
- 환경 일관성
- 쉬운 확장

#### 단계별 가이드

**1단계: Dockerfile 생성**
```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 4000

CMD ["node", "server/index.js"]
```

**2단계: .dockerignore 생성**
```
node_modules
npm-debug.log
.git
.gitignore
.env
```

**3단계: Docker 이미지 빌드**
```bash
docker build -t smilebank .
```

**4단계: Docker 컨테이너 실행**
```bash
docker run -d -p 4000:4000 --name smilebank smilebank
```

**5단계: Docker Compose 사용 (권장)**
```yaml
# docker-compose.yml
version: '3.8'
services:
  smilebank:
    build: .
    ports:
      - "4000:4000"
    volumes:
      - ./upload:/app/upload
      - ./data:/app/data
    restart: unless-stopped
```

```bash
docker-compose up -d
```

---

## 🔒 HTTPS 설정 (필수)

PWA는 HTTPS 환경에서만 정상 작동합니다.

### 무료 SSL 인증서 옵션

1. **Let's Encrypt** (자체 서버)
   ```bash
   sudo certbot --nginx -d your-domain.com
   ```

2. **클라우드 플랫폼 자동 HTTPS**
   - Vercel, Railway, Render는 자동으로 HTTPS 제공

---

## 📱 PWA 배포 후 확인사항

### 1. Manifest 확인
- 브라우저 개발자 도구(F12) → Application → Manifest
- 모든 아이콘이 로드되는지 확인

### 2. Service Worker 확인
- Application → Service Workers
- Service Worker가 등록되었는지 확인

### 3. HTTPS 확인
- 주소창에 자물쇠 아이콘 표시 확인
- SSL 인증서 유효성 확인

### 4. 모바일 테스트
- 실제 스마트폰에서 접속
- "홈 화면에 추가" 기능 테스트
- 스플래시 스크린 동작 확인

---

## 🐛 문제 해결

### Service Worker 에러
- HTTPS 환경인지 확인
- 브라우저 캐시 삭제
- Service Worker 재등록

### 아이콘 404 에러
- `icon-192.png`, `icon-512.png` 파일 확인
- 파일 경로 확인 (`public/kb/`)

### 로고 이미지 로드 실패
- `logo.png` 파일 경로 확인
- 브라우저 콘솔에서 에러 확인

---

## 📝 배포 후 체크리스트

- [ ] HTTPS 설정 완료
- [ ] 도메인 연결 완료
- [ ] PWA 설치 가능 확인
- [ ] 스플래시 스크린 동작 확인
- [ ] 모든 기능 정상 작동 확인
- [ ] 모바일 테스트 완료

---

## 💡 추천 배포 방법

**개발/테스트용**: Vercel (가장 간단)
**프로덕션용**: Railway 또는 Render (안정적)
**엔터프라이즈**: 자체 서버 + Docker (완전한 제어)

