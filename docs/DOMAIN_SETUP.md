# 도메인 설정 가이드: www.smilebank.ai.kr.kr

## 📋 도메인 정보

- **프로덕션 도메인**: `www.smilebank.ai.kr.kr`
- **KB 시세 조회 앱**: `https://www.smilebank.ai.kr.kr/kb`
- ⚠️ **경량 버전**: 보류 (당분간)

---

## 🚀 Vercel 도메인 연결 (추천)

### 1단계: Vercel 대시보드에서 도메인 추가

1. Vercel 대시보드 접속
2. 프로젝트 선택
3. **Settings** → **Domains** 클릭
4. **Add Domain** 클릭
5. `www.smilebank.ai.kr.kr` 입력
6. **Add** 클릭

### 2단계: DNS 설정

Vercel이 제공하는 DNS 설정 정보를 확인합니다:

**CNAME 레코드 추가**
- **Type**: `CNAME`
- **Name**: `www`
- **Value**: `cname.vercel-dns.com` (또는 Vercel이 제공하는 값)
- **TTL**: `3600` (또는 기본값)

### 3단계: 도메인 제공업체에서 DNS 설정

도메인 제공업체(예: 가비아, 후이즈, Cloudflare 등)에 접속하여 DNS 레코드를 추가합니다.

**예시: 가비아 DNS 설정**
1. 가비아 로그인 → 도메인 관리
2. `smilebank.ai.kr` 선택 → DNS 관리
3. DNS 레코드 추가:
   ```
   호스트: www
   타입: CNAME
   값: cname.vercel-dns.com
   TTL: 3600
   ```
4. 저장

### 4단계: DNS 전파 확인

DNS 전파는 보통 **5분~48시간** 소요됩니다.

**확인 방법**:
```bash
# 명령 프롬프트 또는 터미널에서
nslookup www.smilebank.ai.kr

# 또는 온라인 도구 사용
# https://www.whatsmydns.net/
```

### 5단계: SSL 인증서 자동 발급

Vercel은 DNS 설정이 완료되면 **자동으로 SSL 인증서를 발급**합니다.
- 보통 **5~10분** 소요
- Vercel 대시보드에서 "Validating" → "Valid" 상태 확인

### 6단계: 배포 확인

- ✅ `https://www.smilebank.ai.kr.kr/kb` 접속 확인
- ✅ HTTPS 자물쇠 아이콘 확인
- ✅ PWA 기능 테스트

---

## 🌐 Railway 도메인 연결

### 1단계: Railway 대시보드에서 도메인 추가

1. Railway 대시보드 접속
2. 프로젝트 선택
3. **Settings** → **Domains** 클릭
4. **Custom Domain** 클릭
5. `www.smilebank.ai.kr` 입력
6. **Add Domain** 클릭

### 2단계: DNS 설정

Railway가 제공하는 DNS 설정 정보를 확인합니다.

**CNAME 레코드 추가**
- **Type**: `CNAME`
- **Name**: `www`
- **Value**: Railway가 제공하는 값 (예: `xxx.railway.app`)
- **TTL**: `3600`

### 3단계: DNS 전파 및 확인

위와 동일한 절차로 DNS 설정 및 확인

---

## 🌐 Render 도메인 연결

### 1단계: Render 대시보드에서 도메인 추가

1. Render 대시보드 접속
2. Web Service 선택
3. **Settings** → **Custom Domains** 클릭
4. **Add Custom Domain** 클릭
5. `www.smilebank.ai.kr.kr` 입력
6. **Save** 클릭

### 2단계: DNS 설정

Render가 제공하는 DNS 설정 정보를 확인합니다.

**CNAME 레코드 추가**
- **Type**: `CNAME`
- **Name**: `www`
- **Value**: Render가 제공하는 값
- **TTL**: `3600`

### 3단계: DNS 전파 및 확인

위와 동일한 절차로 DNS 설정 및 확인

---

## 🖥️ 자체 서버 도메인 연결

### 1단계: DNS A 레코드 설정

도메인 제공업체에서 DNS 레코드를 추가합니다.

**A 레코드 추가**
- **Type**: `A`
- **Name**: `www` (또는 `@` for root domain)
- **Value**: 서버 IP 주소 (예: `123.456.789.0`)
- **TTL**: `3600`

**또는 CNAME 레코드**
- **Type**: `CNAME`
- **Name**: `www`
- **Value**: 서버 도메인 (예: `server.smilebank.ai.kr.kr`)

### 2단계: Nginx 설정

```nginx
server {
    listen 80;
    server_name www.smilebank.ai.kr.kr smilebank.ai.kr.kr;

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

### 3단계: SSL 인증서 설정

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d www.smilebank.ai.kr.kr -d smilebank.ai.kr.kr
```

### 4단계: Nginx 재시작

```bash
sudo nginx -t
sudo systemctl restart nginx
```

---

## 🔍 DNS 설정 확인

### 온라인 도구 사용
- https://www.whatsmydns.net/
- https://dnschecker.org/

### 명령줄 확인
```bash
# Windows
nslookup www.smilebank.ai.kr

# Linux/Mac
dig www.smilebank.ai.kr
```

### 예상 결과
```
www.smilebank.ai.kr.kr → CNAME → cname.vercel-dns.com (또는 배포 플랫폼 값)
```

---

## ⚠️ 주의사항

### 1. DNS 전파 시간
- **일반**: 5분 ~ 1시간
- **최대**: 48시간
- DNS 캐시 클리어 후 재확인

### 2. SSL 인증서 발급
- Vercel, Railway, Render: **자동 발급** (5~10분)
- 자체 서버: Let's Encrypt 사용 (수동 설정)

### 3. www vs non-www
- `www.smilebank.ai.kr.kr`와 `smilebank.ai.kr.kr` 모두 설정 권장
- Nginx에서 두 도메인 모두 처리하도록 설정

### 4. HTTPS 필수
- PWA는 HTTPS 환경에서만 정상 작동
- HTTP → HTTPS 자동 리다이렉트 설정 권장

---

## ✅ 배포 후 확인

### 접속 확인
- [ ] `https://www.smilebank.ai.kr.kr/kb` 접속 가능
- [ ] HTTPS 자물쇠 아이콘 표시
- [ ] SSL 인증서 유효성 확인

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

### DNS 전파가 안 됨
1. DNS 설정이 올바른지 확인
2. TTL 값 확인 (너무 길면 변경)
3. DNS 캐시 클리어
4. 24시간 후 재확인

### SSL 인증서 발급 실패
1. DNS 설정이 완료되었는지 확인
2. 도메인이 올바르게 연결되었는지 확인
3. 배포 플랫폼 로그 확인

### 404 에러
1. 서버 라우팅 확인 (`/kb` 경로)
2. 배포 플랫폼 설정 확인
3. 서버 로그 확인

---

**작성일**: 2025-01-XX  
**도메인**: www.smilebank.ai.kr.kr  
**KB 앱 URL**: https://www.smilebank.ai.kr.kr/kb

