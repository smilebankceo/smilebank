# SmileBank - 대출 조건 조회 시스템

본 리포지터리는 국내 자산가 대상 자산관리 앱의 MVP 문서/룰/스키마를 포함합니다. 코딩 없이 제품 기획, 계산 규칙, 와이어프레임, 알림, 리포트, 보안/운영 기준을 제공합니다.

## 🚀 빠른 시작

### 로컬 개발
```bash
npm install
npm start
```

서버가 실행되면:
- **사용자 페이지**: http://localhost:4000
- **관리자 페이지**: http://localhost:4000/admin.html
- **KB 시세 조회**: http://localhost:4000/kb
- ⚠️ **KB 시세 조회 (경량)**: 보류 (당분간)

### 프로덕션 배포
```bash
# Vercel CLI 설치 (최초 1회)
npm install -g vercel

# 배포
npm run deploy
```

**프로덕션 URL**:
- **KB 시세 조회**: https://www.smilebank.ai.kr/kb
- **호스팅**: 가비아
- ⚠️ **경량 버전**: 보류 (당분간)

**배포 가이드**:
- **가비아 호스팅**: [`docs/GABIA_DEPLOYMENT.md`](docs/GABIA_DEPLOYMENT.md) ⭐
- **빠른 배포**: [`QUICK_DEPLOY.md`](QUICK_DEPLOY.md)

### 관리자 접근
- 관리자 코드: `smilebank2025`
- 관리자 페이지에서 금융기관별 대출 조건을 실시간으로 관리할 수 있습니다.

## 📋 주요 기능

### 사용자 페이지
- **프로필 입력**: 근무형태, 소득수준 등 개인정보 입력
- **부동산 정보**: 주소 검색, 아파트 정보, KB 시세 조회
- **대출 정보**: 기존 대출 현황 입력
- **대출 조건 조회**: 각 금융기관별 맞춤 대출 조건 확인

### 관리자 페이지
- **금융기관 관리**: 은행별 대출 상품 및 조건 설정
- **대출규칙 관리**: LTV/DTI/DSR 규칙 실시간 업데이트
- **데이터 관리**: KB 시세, 단지 정보 CSV 업로드
- **변경 이력**: 모든 설정 변경사항 추적

## 🏗️ 시스템 구조

### 프론트엔드
- `app/index.html`: 사용자 메인 페이지
- `app/admin.html`: 관리자 페이지
- `app/app.js`: 사용자 페이지 로직
- `app/admin.js`: 관리자 페이지 로직
- `app/styles.css`: 공통 스타일
- `app/admin.css`: 관리자 전용 스타일

### 백엔드
- `server/index.js`: Express 서버 및 API
- `rules/`: YAML 형식의 금융기관별 규칙 파일
- `upload/`: CSV 데이터 파일 저장소

### API 엔드포인트
- `GET /api/loan-conditions`: 사용자별 대출 조건 조회
- `GET /api/admin/banks`: 금융기관 정보 조회
- `POST /api/admin/banks`: 금융기관 정보 저장
- `GET /api/admin/rules`: 대출규칙 조회
- `POST /api/admin/rules`: 대출규칙 저장
- `POST /api/admin/upload/kb`: KB 시세 데이터 업로드
- `POST /api/admin/upload/units`: 단지 정보 업로드

## 📊 데이터 구조

### 금융기관 설정 (rules/banks.yaml)
```yaml
banks:
  - code: kb
    name: KB국민은행
    dti_applies: false
    dsr_cap: 0.40
    product_rules:
      mortgage:
        spread_bps: 80
      jeonse_hug:
        supports: true
```

### 대출규칙 설정 (rules/ltv_dti_dsr.yaml)
```yaml
ltv:
  regulated:
    purchase:
      one_home: 0.50
      two_plus: 0.30
    living: 0.40
caps:
  dti: 0.40
  dsr: 0.40
```

## 🔧 관리자 기능 상세

### 1. 금융기관 관리
- 새 금융기관 추가/편집/삭제
- DTI/DSR 상한 설정
- 상품별 특별 조건 설정 (가산금리, 조기상환 수수료 등)

### 2. 대출규칙 관리
- LTV 규칙: 규제지역/비규제지역별 차등 적용
- DTI/DSR 상한: 전국 통일 기준
- 예외규칙: 소형단지 등 특별 케이스

### 3. 데이터 관리
- KB 시세 CSV 업로드 (자동 날짜 형식 적용)
- 단지 정보 CSV 업로드 (전용면적 데이터)
- 실시간 데이터 상태 확인

### 4. 변경 이력
- 모든 설정 변경사항 자동 기록
- 타임스탬프 및 변경 내용 추적
- 최근 100개 변경사항 유지

## 🎯 사용 시나리오

### 관리자 시나리오
1. **새 금융기관 추가**: 신규 은행의 대출 조건을 시스템에 등록
2. **규칙 업데이트**: 정부 정책 변경에 따른 LTV/DTI 기준 수정
3. **데이터 업데이트**: 최신 KB 시세 및 단지 정보 반영

### 사용자 시나리오
1. **프로필 입력**: 개인 소득 및 근무 정보 입력
2. **부동산 등록**: 보유 부동산 정보 및 KB 시세 확인
3. **대출 현황**: 기존 대출 정보 입력
4. **조건 조회**: 각 금융기관별 맞춤 대출 조건 확인

## 📁 구성
- `docs/PRD.md`: 제품 요구사항(화면/흐름/기능)
- `docs/CalculationLogic.md`: 계산 로직(담보/전세/HF·HUG·SGI/DSR/DTI/LTV)
- `docs/Wireframes.md`: ASCII 와이어프레임(핵심 화면)
- `docs/Alerts.md`: 알림 트리거 매트릭스
- `docs/ReportTemplate.md`: 리포트 2p 템플릿 카피
- `docs/DoD_LaunchChecklist.md`: 완료 정의 & 출시 체크리스트
- `docs/AdminConsole.md`: 관리자 콘솔(룰/데이터/감사)
- `rules/*.yaml`: 정부규제/은행별/전세 파라미터(버전 관리)
- `schemas/*.json`: 데이터 스키마(Profiles/Assets/Liabilities 등)

## 🔒 보안/정책(요약)
- 생체+2FA, 문서 암호화(AES-256), 감사로그 5년
- 룰 변경은 Draft → Review(2인) → Publish, 롤백 지원

문의: 제품 기획/룰 변경 요청은 `docs/AdminConsole.md` 절차 참조


