# 파일 업로드 기능 구현 가이드

## ✅ 완료된 작업

### 1. 프론트엔드 (Frontend)
- ✅ 파일 업로드 UI 추가 (`calculator/index.html`)
- ✅ 파일 선택 및 표시 기능 (`calculator/calculator.js`)
- ✅ Base64 변환 기능
- ✅ 파일 삭제 기능

### 2. 백엔드 (Backend)
- ✅ 파일 데이터 스키마 추가 (`python-api/app/schemas.py`)
- ✅ Vision API 지원 (`python-api/app/chat_service.py`)

## 📋 현재 상태

### 지원되는 기능
- ✅ 이미지 파일 업로드 및 표시
- ✅ PDF 파일 업로드 (UI만, 분석은 추후 구현)
- ✅ 파일 Base64 변환
- ✅ OpenAI Vision API 연동 준비

### 제한사항
- ⚠️ PDF 파일 내용 분석은 아직 구현되지 않음
- ⚠️ Vision API는 `gpt-4o` 또는 `gpt-4-turbo` 모델 필요
- ⚠️ 파일 크기 제한 없음 (서버에서 제한 필요할 수 있음)

## 🔧 추가 구현 필요 사항

### 1. PDF 파일 분석 기능
PDF 파일을 텍스트로 추출하려면 다음 라이브러리 필요:

```bash
pip install pypdf2  # 또는 pdfplumber
```

그리고 `chat_service.py`에 PDF 파싱 로직 추가:

```python
import PyPDF2
from io import BytesIO
import base64

def extract_pdf_text(base64_data: str) -> str:
    """PDF 파일에서 텍스트 추출"""
    pdf_bytes = base64.b64decode(base64_data)
    pdf_reader = PyPDF2.PdfReader(BytesIO(pdf_bytes))
    text = ""
    for page in pdf_reader.pages:
        text += page.extract_text() + "\n"
    return text
```

### 2. 파일 크기 제한
프론트엔드와 백엔드 모두에서 파일 크기 제한 추가:

**프론트엔드 (`calculator.js`):**
```javascript
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

if (file.size > MAX_FILE_SIZE) {
  alert(`파일 크기가 너무 큽니다. (최대 10MB)`);
  return;
}
```

**백엔드 (`python-api/app/main.py`):**
```python
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
```

### 3. 모델 확인
`.env` 파일에서 OpenAI 모델이 Vision API를 지원하는지 확인:

```env
OPENAI_MODEL=gpt-4o  # 또는 gpt-4-turbo
```

## 🚀 사용 방법

1. 브라우저에서 `http://localhost:4000/calculator` 접속
2. 전세대출 섹션 선택
3. "1. AI 상담 (ChatGPT)" 섹션으로 이동
4. "📎 파일 첨부" 버튼 클릭하여 이미지/PDF 선택
5. 질문 입력 후 "전송" 버튼 클릭

## 📝 참고사항

- 이미지 파일: JPG, PNG, GIF 등 지원
- PDF 파일: 업로드는 가능하지만 내용 분석은 추후 구현 예정
- 파일은 Base64로 인코딩되어 전송됨
- 여러 파일 동시 업로드 가능




























