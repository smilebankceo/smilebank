# 다음 단계 작업 가이드

## 현재까지 완료된 작업 ✅

### 1. Python FastAPI 서버 구축 완료
- 위치: `python-api/app/`
- 주요 파일:
  - `main.py`: FastAPI 엔트리포인트
  - `config.py`: 환경변수 관리
  - `schemas.py`: Pydantic 모델 (전세대출 상세 파라미터 포함)
  - `loan_calc.py`: 대출 계산 로직 (전세대출 HF/HUG/SGI 로직 포함)
  - `chat_service.py`: ChatGPT API 연동

### 2. Node.js 프록시 연동 완료
- 위치: `server/index.js`
- 프록시 엔드포인트:
  - `POST /api/loan/calculate` → Python API로 프록시
  - `POST /api/loan/chat` → Python API로 프록시
  - `GET /api/python/health` → Python API 헬스 체크

### 3. API 스키마 확장 완료
- `LoanCalculateRequest`에 전세대출 상세 파라미터 추가 (모두 선택사항):
  - `income_self`, `income_spouse`: 연소득 (만원)
  - `debt_self`, `debt_spouse`: 부채 (만원)
  - `jeonse_deposit`: 전세보증금 (만원)
  - `kb_price`: KB시세 (만원)
  - `household_count`: 주택보유수
  - `priority_debt`: 선순위 채권 (만원)
  - `region_si`: 시/도 정보
  - `has_benefit_boost`: 특별 대상 여부
  - `provider`: 상품 타입 ('HF', 'HUG', 'SGI')

## 다음 단계: 3단계 - 전세대출 상세 계산 로직 테스트

### 목적
HF/HUG/SGI 한도 계산이 제대로 작동하는지 검증

### 작업 내용

#### 1. 전세대출 상세 파라미터로 API 테스트
Swagger UI (`http://localhost:8000/docs`) 또는 테스트 스크립트로 다음 요청 테스트:

```json
POST /api/loan/calculate
{
  "product_type": "jeonse",
  "principal": 400000000,
  "annual_rate": 3.5,
  "years": 30,
  "repayment_type": "amortized",
  "income_self": 5000,
  "income_spouse": 3000,
  "debt_self": 1000,
  "debt_spouse": 500,
  "jeonse_deposit": 50000,
  "kb_price": 60000,
  "household_count": 1,
  "priority_debt": 0,
  "region_si": "서울특별시",
  "has_benefit_boost": false,
  "provider": "HF"
}
```

#### 2. JavaScript 계산 결과와 비교
- 기존 JavaScript 계산 로직: `calculator/calculator.js`의 `calculateJeonseLimits()` 함수
- Python 계산 결과와 JavaScript 계산 결과 비교
- HF/HUG/SGI 각각의 한도 계산이 일치하는지 확인

#### 3. 테스트 케이스 작성
다양한 시나리오로 테스트:
- 서울/경기권 vs 기타 지역
- 1주택자 vs 다주택자
- 특별 대상 여부
- 선순위 채권 있는 경우
- 보증금/KB시세 80% 제한 적용

### 참고 파일
- 전세대출 계산 로직: `python-api/app/loan_calc.py`
  - `calc_jeonse()`: 전세대출 계산 메인 함수
  - `calc_jeonse_limit()`: 한도 계산 함수
  - `_calc_jeonse_hf()`, `_calc_jeonse_hug()`, `_calc_jeonse_sgi()`: 상품별 계산
- 기존 JavaScript 로직: `calculator/calculator.js` (684-908줄)
- 문서: `docs/JeonseLoanLimits.md`

## 서버 실행 방법

### Python 서버
```bash
cd python-api
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### Node 서버
```bash
cd server
node index.js
```

## 테스트 스크립트

### Python API 직접 테스트
```powershell
cd python-api
.\test_api.ps1
```

### Node 프록시 테스트
```powershell
cd python-api
.\test_node_simple.ps1
```

## 환경 설정

### Python 환경변수
- 파일: `python-api/.env`
- 필수: `OPENAI_API_KEY` (이미 설정됨)

### Node 환경변수
- `PYTHON_API_URL`: 기본값 `http://localhost:8000` (변경 불필요)

## 주요 API 엔드포인트

### Python API (직접)
- `GET http://localhost:8000/health`: 헬스 체크
- `POST http://localhost:8000/api/loan/calculate`: 대출 계산
- `POST http://localhost:8000/api/loan/chat`: ChatGPT 상담

### Node 프록시 (프론트엔드에서 사용)
- `POST http://localhost:4000/api/loan/calculate`: 대출 계산
- `POST http://localhost:4000/api/loan/chat`: ChatGPT 상담

## 전체 작업 순서

1. ✅ Node 프록시 테스트 (완료)
2. ✅ API 스키마 확장 (완료)
3. ⏭️ **전세대출 상세 계산 로직 테스트** (다음 작업)
4. 담보대출 계산 로직 포팅 (LTV/DTI/DSR 계산 추가)
5. 프론트엔드 연동 (calculator.js에서 Python API 호출)
6. 시각화 작업 (계산 결과를 UI에 표시)
7. 에러 처리 개선 (사용자 친화적 에러 메시지)
8. 최종 통합 테스트 (전체 플로우 검증)

## 4단계 상세: 담보대출 계산 로직 포팅

### 목적
LTV/DTI/DSR 계산을 Python으로 포팅

### 작업 내용
- `calc_mortgage()` 함수에 LTV/DTI/DSR 계산 추가
- 기존 JavaScript 로직 참고 (`calculator/calculator.js`)
- 규제지역/비규제지역 구분 로직 추가
- 참고 파일: `rules/ltv_dti_dsr.yaml`, `docs/CalculationLogic.md`

### 예상 시간
약 1시간

## 다른 채팅방에서 시작하는 방법

1. 이 파일(`NEXT_STEPS.md`)을 참고
2. 현재 프로젝트 구조 설명:
   - Python FastAPI 서버: `python-api/` 디렉토리
   - Node.js 서버: `server/index.js`
   - 프론트엔드: `calculator/calculator.js`
3. 다음 작업: 전세대출 상세 계산 로직 테스트
4. 주요 파일 위치 안내

