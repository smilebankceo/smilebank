# SmileBank Python API 서버

대출 계산 및 ChatGPT 기반 상담 서비스를 제공하는 FastAPI 서버입니다.

## 프로젝트 구조

```
python-api/
├── app/
│   ├── main.py          # FastAPI 엔트리포인트
│   ├── config.py        # 설정 관리
│   ├── schemas.py       # Pydantic 모델
│   ├── loan_calc.py     # 대출 계산 로직
│   └── chat_service.py  # ChatGPT API 연동
├── .env                 # 환경변수 (gitignore에 추가 필요)
├── .env.example         # 환경변수 템플릿
├── requirements.txt     # Python 패키지 의존성
└── README.md           # 이 파일
```

## 설치 및 실행

### 1. 가상환경 생성 (권장)

```bash
cd python-api
python -m venv venv

# Windows
venv\Scripts\activate

# Linux/Mac
source venv/bin/activate
```

### 2. 패키지 설치

```bash
pip install -r requirements.txt
```

### 3. 환경변수 설정

`.env.example`을 복사하여 `.env` 파일을 생성하고, OpenAI API 키를 설정하세요:

```bash
cp .env.example .env
# .env 파일을 열어서 OPENAI_API_KEY를 설정
```

### 4. 서버 실행

```bash
# 개발 모드 (자동 리로드)
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# 또는 Python 직접 실행
python -m app.main
```

서버가 실행되면 `http://localhost:8000`에서 접근 가능합니다.

## API 엔드포인트

### 1. 대출 계산 API

**POST** `/api/loan/calculate`

요청 예시:
```json
{
  "product_type": "mortgage",
  "principal": 500000000,
  "annual_rate": 3.5,
  "years": 30,
  "repayment_type": "amortized"
}
```

응답 예시:
```json
{
  "monthly_payment": 2245323.45,
  "total_interest": 306000000.00,
  "total_payment": 806000000.00,
  "schedule": [...]
}
```

### 2. 대출 상담 API (ChatGPT)

**POST** `/api/loan/chat`

요청 예시:
```json
{
  "messages": [
    {
      "role": "user",
      "content": "전세 5억에 보증금 1억, 금리 3.5%, 30년이면 월 얼마야?"
    }
  ],
  "calc_params": {
    "product_type": "jeonse",
    "principal": 400000000,
    "annual_rate": 3.5,
    "years": 30,
    "repayment_type": "amortized"
  }
}
```

응답 예시:
```json
{
  "answer": "고객님 상황을 기준으로 보면...",
  "calculation": {
    "monthly_payment": 1800000.0,
    "total_interest": 250000000.0,
    "total_payment": 650000000.0
  }
}
```

## Node.js 서버와의 통합

Node.js 서버(포트 4000)가 Python API(포트 8000)로 프록시 요청을 전달합니다.

프론트엔드는 Node.js 서버만 호출:
- `POST http://localhost:4000/api/loan/calculate`
- `POST http://localhost:4000/api/loan/chat`

Node.js 서버가 내부적으로 Python API를 호출합니다.

## 개발 가이드

### 계산 로직 구현

`app/loan_calc.py`의 다음 함수들을 구현하세요:
- `calc_jeonse()`: 전세대출 계산
- `calc_mortgage()`: 주담대 계산
- `calc_credit()`: 신용대출 계산

현재는 기본 계산 로직(`_calc_basic`)만 구현되어 있습니다.

### 환경변수

- **프로젝트 루트 `.env`**: 공통 설정 (DB, KB 데이터 경로 등)
- **`python-api/.env`**: Python 전용 설정 (OpenAI API 키 등)

Python은 두 파일을 모두 로드하며, `python-api/.env`가 우선순위가 높습니다.

## 주의사항

- `.env` 파일은 절대 Git에 커밋하지 마세요 (민감한 정보 포함)
- OpenAI API 키는 반드시 설정해야 ChatGPT 기능이 동작합니다
- Python 서버는 Node.js 서버와 독립적으로 실행됩니다

































