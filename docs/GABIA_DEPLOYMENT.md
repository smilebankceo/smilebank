# 가비아 호스팅 배포 가이드

## 📋 배포 정보

- **도메인**: `www.smilebank.ai.kr`
- **KB 시세 조회 앱**: `https://www.smilebank.ai.kr/kb`
- **호스팅**: 가비아
- **경량 버전**: 보류 (당분간)

---

## 🚀 가비아 호스팅 배포 방법

### 방법 1: 가비아 웹호스팅 (Linux)

#### 1단계: 가비아 웹호스팅 신청
1. 가비아 로그인 (https://www.gabia.com)
2. **웹호스팅** → **웹호스팅 신청**
3. 호스팅 플랜 선택 (Linux 권장)
4. 도메인: `smilebank.ai.kr` 선택 또는 입력

#### 2단계: FTP 접속 정보 확인
가비아 대시보드에서 다음 정보 확인:
- **FTP 호스트**: `ftp.smilebank.ai.kr` (또는 가비아 제공 호스트)
- **FTP 사용자명**: (가비아에서 제공)
- **FTP 비밀번호**: (가비아에서 제공)
- **포트**: `21` (일반) 또는 `22` (SFTP)

#### 3단계: Node.js 지원 확인
가비아 웹호스팅에서 Node.js 지원 여부 확인:
- **Node.js 지원**: 일부 플랜에서 지원
- **Node.js 버전**: v18 이상 권장
- 지원하지 않는 경우: VPS 또는 클라우드 서버 필요

---

### 방법 2: 가비아 VPS/클라우드 서버 (권장 ⭐)

#### 1단계: VPS/클라우드 서버 신청
1. 가비아 로그인
2. **VPS** 또는 **클라우드 서버** 신청
3. OS 선택: **Ubuntu 22.04 LTS** (권장)
4. 사양 선택: 최소 1GB RAM, 1 vCPU

#### 2단계: 서버 초기 설정

**SSH 접속**
```bash
ssh root@서버IP주소
```

**시스템 업데이트**
```bash
sudo apt update
sudo apt upgrade -y
```

**Node.js 설치**
```bash
# Node.js 18.x 설치
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs

# 버전 확인
node --version
npm --version
```

**Git 설치**
```bash
sudo apt install -y git
```

**PM2 설치 (프로세스 관리)**
```bash
sudo npm install -g pm2
```

#### 3단계: 프로젝트 배포

**프로젝트 클론**
```bash
cd /var/www
git clone <your-repo-url> smilebank
cd smilebank
```

**의존성 설치**
```bash
npm install --production
```

**환경 변수 설정**
```bash
nano .env
```

`.env` 파일 내용:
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

#### 4단계: Nginx 설정 (리버스 프록시)

**Nginx 설치**
```bash
sudo apt install -y nginx
```

**Nginx 설정 파일 생성**
```bash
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

**심볼릭 링크 생성**
```bash
sudo ln -s /etc/nginx/sites-available/smilebank /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### 5단계: SSL 인증서 설정 (Let's Encrypt)

**Certbot 설치**
```bash
sudo apt install -y certbot python3-certbot-nginx
```

**SSL 인증서 발급**
```bash
sudo certbot --nginx -d www.smilebank.ai.kr -d smilebank.ai.kr
```

**자동 갱신 설정**
```bash
sudo certbot renew --dry-run
```

---

### 방법 3: 가비아 DNS 설정 (도메인 연결)

#### 1단계: 가비아 DNS 관리
1. 가비아 로그인
2. **도메인 관리** → `smilebank.ai.kr` 선택
3. **DNS 관리** 클릭

#### 2단계: DNS 레코드 설정

**A 레코드 (서버 IP 직접 연결 시)**
```
호스트: www
타입: A
값: 서버IP주소 (예: 123.456.789.0)
TTL: 3600
```

**또는 CNAME 레코드 (Vercel 등 외부 호스팅 시)**
```
호스트: www
타입: CNAME
값: cname.vercel-dns.com (또는 외부 호스팅 제공 값)
TTL: 3600
```

**루트 도메인 리다이렉트 (선택사항)**
```
호스트: @
타입: A
값: 서버IP주소
TTL: 3600
```

#### 3단계: DNS 전파 확인
```bash
# 명령줄에서 확인
nslookup www.smilebank.ai

# 또는 온라인 도구
# https://www.whatsmydns.net/
```

---

## 📁 파일 업로드 (FTP 사용 시)

### FileZilla 사용 예시

1. **FileZilla 다운로드**: https://filezilla-project.org/
2. **FTP 연결**:
   - 호스트: `ftp.smilebank.ai.kr`
   - 사용자명: (가비아 제공)
   - 비밀번호: (가비아 제공)
   - 포트: `21`
3. **파일 업로드**:
   - 로컬: 프로젝트 전체 폴더
   - 원격: `/public_html` 또는 `/www` (가비아 제공 경로)

### 주의사항
- `node_modules` 폴더는 업로드하지 않음 (서버에서 `npm install` 실행)
- `.env` 파일은 업로드하지 않음 (서버에서 직접 생성)
- `upload/data/kb/` 폴더는 업로드 필요

---

## 🔧 서버 관리

### PM2 명령어
```bash
# 서버 상태 확인
pm2 status

# 서버 재시작
pm2 restart smilebank-kb

# 서버 중지
pm2 stop smilebank-kb

# 로그 확인
pm2 logs smilebank-kb

# 모니터링
pm2 monit
```

### Nginx 명령어
```bash
# 설정 테스트
sudo nginx -t

# 재시작
sudo systemctl restart nginx

# 상태 확인
sudo systemctl status nginx
```

### 로그 확인
```bash
# Nginx 로그
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# PM2 로그
pm2 logs smilebank-kb
```

---

## 🔒 보안 설정

### 방화벽 설정 (UFW)
```bash
# UFW 설치
sudo apt install -y ufw

# 기본 규칙 설정
sudo ufw default deny incoming
sudo ufw default allow outgoing

# SSH 허용
sudo ufw allow 22/tcp

# HTTP/HTTPS 허용
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# 방화벽 활성화
sudo ufw enable
sudo ufw status
```

### 관리자 코드 변경
`server/index.js`에서 관리자 코드 변경:
```javascript
// 기존
if (token === 'smilebank2025') {

// 변경 (프로덕션용 강력한 코드)
if (token === 'your-secure-admin-code-here') {
```

---

## 📊 모니터링 및 백업

### PM2 모니터링
```bash
# PM2 모니터링 대시보드
pm2 monit

# PM2 웹 대시보드 (선택사항)
pm2 web
```

### 백업 스크립트
```bash
#!/bin/bash
# backup.sh

BACKUP_DIR="/backup/smilebank"
DATE=$(date +%Y%m%d_%H%M%S)

# 프로젝트 백업
tar -czf $BACKUP_DIR/smilebank_$DATE.tar.gz /var/www/smilebank

# 데이터 백업
tar -czf $BACKUP_DIR/data_$DATE.tar.gz /var/www/smilebank/upload /var/www/smilebank/data

# 오래된 백업 삭제 (30일 이상)
find $BACKUP_DIR -name "*.tar.gz" -mtime +30 -delete
```

---

## ✅ 배포 후 확인

### 접속 확인
- [ ] `https://www.smilebank.ai.kr/kb` 접속 가능
- [ ] HTTPS 자물쇠 아이콘 표시
- [ ] 스플래시 스크린 정상 표시
- [ ] KB 시세 조회 기능 정상 작동

### PWA 기능 확인
- [ ] Manifest 파일 로드 확인
- [ ] Service Worker 등록 확인
- [ ] "홈 화면에 추가" 기능 테스트

### 모바일 테스트
- [ ] 실제 스마트폰에서 접속
- [ ] PWA 설치 테스트
- [ ] 전체화면 모드 확인

---

## 🐛 문제 해결

### 서버 접속 불가
1. 가비아 대시보드에서 서버 상태 확인
2. SSH 접속 확인
3. 방화벽 설정 확인

### Node.js 실행 오류
1. Node.js 버전 확인: `node --version`
2. PM2 로그 확인: `pm2 logs smilebank-kb`
3. 포트 충돌 확인: `netstat -tulpn | grep 4000`

### Nginx 502 에러
1. Node.js 서버 실행 확인: `pm2 status`
2. 포트 확인: `curl http://localhost:4000`
3. Nginx 설정 확인: `sudo nginx -t`

### SSL 인증서 오류
1. DNS 설정 확인
2. Certbot 로그 확인: `sudo certbot certificates`
3. 인증서 갱신: `sudo certbot renew`

---

## 📞 가비아 지원

- **고객센터**: 1588-5820
- **기술지원**: 가비아 대시보드 → 고객지원
- **문서**: https://help.gabia.com/

---

## 📝 체크리스트

### 배포 전
- [ ] 가비아 VPS/클라우드 서버 신청
- [ ] 서버 초기 설정 완료
- [ ] Node.js 설치 완료
- [ ] 프로젝트 클론 완료
- [ ] 환경 변수 설정 완료

### 배포 중
- [ ] PM2로 서버 시작
- [ ] Nginx 설정 완료
- [ ] SSL 인증서 발급 완료
- [ ] DNS 설정 완료

### 배포 후
- [ ] 접속 확인
- [ ] 기능 테스트
- [ ] PWA 기능 확인
- [ ] 모바일 테스트

---

**작성일**: 2025-01-XX  
**도메인**: www.smilebank.ai.kr  
**KB 앱 URL**: https://www.smilebank.ai.kr/kb  
**호스팅**: 가비아

