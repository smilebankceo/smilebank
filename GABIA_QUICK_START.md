# 가비아 호스팅 빠른 시작 가이드

## 🎯 배포 목표

- **도메인**: `https://www.smilebank.ai.kr/kb`
- **호스팅**: 가비아
- **KB 시세 조회 앱**: `https://www.smilebank.ai.kr/kb`

---

## 🚀 빠른 배포 (가비아 VPS/클라우드 서버)

### 1단계: 가비아 VPS 신청
1. 가비아 로그인 (https://www.gabia.com)
2. **VPS** 또는 **클라우드 서버** 신청
3. OS: **Ubuntu 22.04 LTS** 선택
4. 사양: 최소 1GB RAM, 1 vCPU

### 2단계: 서버 초기 설정

**SSH 접속**
```bash
ssh root@서버IP주소
```

**필수 패키지 설치**
```bash
# 시스템 업데이트
sudo apt update && sudo apt upgrade -y

# Node.js 18.x 설치
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs git

# PM2 설치
sudo npm install -g pm2
```

### 3단계: 프로젝트 배포

**프로젝트 클론**
```bash
cd /var/www
git clone <your-repo-url> smilebank
cd smilebank
npm install --production
```

**환경 변수 설정**
```bash
nano .env
```

`.env` 파일:
```
NODE_ENV=production
PORT=4000
```

**PM2로 서버 시작**
```bash
pm2 start server/index.js --name smilebank-kb
pm2 save
pm2 startup
```

### 4단계: Nginx 설정

**Nginx 설치 및 설정**
```bash
sudo apt install -y nginx
sudo nano /etc/nginx/sites-available/smilebank
```

설정 내용:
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

**활성화 및 재시작**
```bash
sudo ln -s /etc/nginx/sites-available/smilebank /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

### 5단계: SSL 인증서 설정

**Let's Encrypt 설치**
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d www.smilebank.ai.kr -d smilebank.ai.kr
```

### 6단계: 가비아 DNS 설정

1. 가비아 로그인 → **도메인 관리** → `smilebank.ai.kr` 선택
2. **DNS 관리** 클릭
3. **A 레코드 추가**:
   ```
   호스트: www
   타입: A
   값: 서버IP주소
   TTL: 3600
   ```

### 7단계: 확인

- DNS 전파 대기 (5분~48시간)
- `https://www.smilebank.ai.kr/kb` 접속 확인
- SSL 인증서 자동 발급 확인 (5~10분)

---

## ✅ 배포 후 확인

- [ ] `https://www.smilebank.ai.kr/kb` 접속 가능
- [ ] HTTPS 자물쇠 아이콘 표시
- [ ] KB 시세 조회 기능 정상 작동
- [ ] PWA 기능 확인

---

## 📞 상세 가이드

자세한 내용은 [`docs/GABIA_DEPLOYMENT.md`](docs/GABIA_DEPLOYMENT.md) 참고

---

**작성일**: 2025-01-XX  
**도메인**: www.smilebank.ai.kr  
**KB 앱 URL**: https://www.smilebank.ai.kr/kb

