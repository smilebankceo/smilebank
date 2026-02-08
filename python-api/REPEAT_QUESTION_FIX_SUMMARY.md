# 반복 질문 문제 해결 요약

## 🔍 원인 분석 결과

### 1위: 세션/State 관리 부재 (확인됨 ✅)
- **문제**: 서버에 세션 관리가 없어서 매 요청마다 히스토리가 초기화됨
- **증상**: 같은 질문을 반복함 ("아파트인가요?", "필요 자금은?")
- **해결**: 세션 관리 모듈 추가 (`session_manager.py`)

### 2위: 클라이언트 히스토리 전송 문제 (확인 필요)
- **문제**: 클라이언트가 매번 새로운 `messages` 배열만 보냄
- **확인 방법**: 네트워크 탭에서 요청 payload 확인
- **해결**: 클라이언트 코드 수정 필요 (아래 예시 참고)

### 3위: 멀티프로세스 세션 유실 (확인 필요)
- **문제**: PM2/cluster 모드에서 인메모리 세션이 프로세스 간 공유 안 됨
- **확인 방법**: `pm2 list` 실행
- **해결**: Redis 사용 권장 (프로덕션)

---

## ✅ 적용된 해결책

### 1. 세션 관리 모듈 추가 (`session_manager.py`)

**주요 기능**:
- `get_session(session_id)`: 세션 조회
- `save_session(session_id, messages, state)`: 세션 저장
- `SessionState`: 상태 추적 클래스
  - `property_type`: 물건지 (아파트 등)
  - `need_amount`: 필요 자금
  - `household_count`: 주택보유수
  - `is_same_household`: 동일 세대구성원 여부
  - `bank_name`: 금융사명
  - `is_employee`: 근로소득자 여부
  - `use_reported_income`: 신고소득 사용 여부

**상태 추출 함수**:
- `update_state_from_user_message()`: 사용자 메시지에서 상태 정보 추출
- `next_missing_field()`: 다음에 확인할 필드 결정
- `get_state_summary()`: 상태 요약 문자열 생성

---

### 2. API 엔드포인트 수정 (`main.py`)

**변경 사항**:
1. `LoanChatRequest`에 `session_id` 필드 추가
2. `LoanChatResponse`에 `session_id` 필드 추가 (다음 요청 시 사용)
3. 세션 조회/생성 로직 추가
4. 상태 업데이트 로직 추가
5. 메시지 히스토리 병합 로직 추가

**동작 흐름**:
```
1. 요청 수신 → session_id 확인/생성
2. 세션 조회 → 기존 메시지/상태 로드
3. 사용자 메시지에서 상태 추출
4. 기존 메시지 + 새 메시지 병합
5. OpenAI API 호출 (상태 정보 포함)
6. 응답 메시지 추가
7. 세션 저장
8. session_id 반환
```

---

### 3. 시스템 프롬프트에 상태 정보 포함 (`chat_service.py`)

**추가 내용**:
```
## 현재 확인된 정보
물건지: 아파트, 필요 자금: 3억원, ...

## 다음에 확인할 항목
household_count

**중요**: 위에 나열된 '확인된 정보'에 있는 내용은 이미 고객이 답변한 것이므로 
절대 다시 물어보지 마세요. 이미 확인된 정보를 활용하여 다음 단계로 진행하세요.
```

---

### 4. 디버깅 로그 추가

**추가된 로그**:
- 세션 ID 확인
- 기존 세션 존재 여부
- 상태 업데이트 전/후
- 다음 확인할 필드
- 메시지 히스토리 (최근 5개)
- OpenAI 호출 직전 메시지 수 및 내용

---

## 📋 클라이언트 코드 수정 필요

### 현재 문제
클라이언트가 매번 새로운 `messages` 배열만 보내면, 서버는 히스토리를 관리하지만 클라이언트가 보낸 메시지가 중복될 수 있습니다.

### 해결 방법

**옵션 1: 클라이언트가 전체 히스토리 전송 (권장)**
```javascript
// 클라이언트에서 전체 히스토리 관리
let chatMessages = [];
let sessionId = null;

async function sendChatMessage(userMessage) {
  // 사용자 메시지 추가
  chatMessages.push({
    role: 'user',
    content: userMessage
  });
  
  // API 호출
  const response = await fetch('/api/loan/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: chatMessages,  // 전체 히스토리
      session_id: sessionId    // 세션 ID
    })
  });
  
  const data = await response.json();
  
  // 응답 메시지 추가
  chatMessages.push({
    role: 'assistant',
    content: data.answer
  });
  
  // 세션 ID 저장
  if (data.session_id) {
    sessionId = data.session_id;
  }
  
  return data.answer;
}
```

**옵션 2: 클라이언트가 마지막 메시지만 전송 (서버가 히스토리 관리)**
```javascript
// 클라이언트는 마지막 메시지만 전송
let sessionId = null;

async function sendChatMessage(userMessage) {
  const response = await fetch('/api/loan/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{  // 마지막 메시지만
        role: 'user',
        content: userMessage
      }],
      session_id: sessionId
    })
  });
  
  const data = await response.json();
  
  // 세션 ID 저장
  if (data.session_id) {
    sessionId = data.session_id;
  }
  
  return data.answer;
}
```

**현재 구현**: 옵션 1과 옵션 2 모두 지원 (서버가 히스토리 병합)

---

## 🔧 추가 개선 사항

### 1. Redis 사용 (프로덕션 권장)

**현재**: 인메모리 세션 저장 (`_sessions` 딕셔너리)
**문제**: 
- 서버 재시작 시 세션 유실
- 멀티프로세스에서 공유 안 됨

**해결**: `session_manager.py`에서 Redis 사용하도록 수정

```python
# requirements.txt에 추가
redis==5.0.0

# session_manager.py 수정 예시
import redis
redis_client = redis.Redis(host='localhost', port=6379, db=0)

def get_session(session_id: str):
    data = redis_client.get(f"session:{session_id}")
    if data:
        return json.loads(data)
    return None

def save_session(session_id: str, messages, state):
    data = {
        'messages': messages,
        'state': state.to_dict(),
        'last_access': time.time()
    }
    redis_client.setex(
        f"session:{session_id}",
        SESSION_EXPIRY_SECONDS,
        json.dumps(data)
    )
```

---

### 2. 상태 추출 정확도 개선

**현재**: 정규식 기반 간단한 추출
**개선**: NLP 모델 사용 또는 더 정교한 규칙 추가

---

## 📊 테스트 방법

### 1. 로그 확인
```bash
# 세션 관련 로그
grep "\[DEBUG\]" python-api/logs/app.log | grep "세션"

# 상태 업데이트 로그
grep "상태:" python-api/logs/app.log

# 메시지 히스토리 로그
grep "총 메시지 수" python-api/logs/app.log
```

### 2. 테스트 시나리오

**시나리오 1: 기본 흐름**
1. 첫 요청: "나는 무주택이고 어머니가 1주택이면 대출이 얼마나 나와?"
   - 세션 생성 확인
   - 상태: `household_count=0` 추출
   - 다음 질문: "동일 세대구성원인가요?"

2. 두 번째 요청: "동일 세대구성원이야"
   - 동일 세션 ID 사용
   - 상태: `is_same_household=True` 업데이트
   - "아파트인가요?" 같은 이미 답변한 질문이 나오지 않아야 함

3. 세 번째 요청: "3억"
   - 상태: `need_amount=300000000` 업데이트
   - "필요 자금" 같은 이미 답변한 질문이 나오지 않아야 함

**시나리오 2: 반복 질문 방지 확인**
- "아파트입니다" → "필요 자금은?" → "3억" → "아파트인가요?" (반복 발생 ❌)
- "아파트입니다" → "필요 자금은?" → "3억" → "주택보유수는?" (정상 진행 ✅)

---

## 🚨 문제 지속 시 확인 사항

1. **클라이언트가 session_id를 보내는가?**
   - 네트워크 탭에서 요청 payload 확인
   - `session_id` 필드가 있는지 확인

2. **서버 로그에서 메시지가 누적되는가?**
   - 첫 요청: 2개 (system + user)
   - 두 번째: 4개 (system + user + assistant + user)
   - 세 번째: 6개...

3. **시스템 프롬프트에 상태 정보가 포함되는가?**
   - 로그에서 "현재 확인된 정보" 확인
   - OpenAI 호출 직전 메시지 확인

4. **모델이 시스템 프롬프트를 따르는가?**
   - 응답에서 "확인된 정보"를 언급하는지 확인
   - 이미 답변한 내용을 다시 물어보는지 확인

---

## 📝 변경된 파일 목록

1. `python-api/app/session_manager.py` (신규)
   - 세션 관리 및 상태 추적

2. `python-api/app/main.py` (수정)
   - 세션 조회/생성 로직 추가
   - 상태 업데이트 로직 추가
   - 디버깅 로그 추가

3. `python-api/app/chat_service.py` (수정)
   - 시스템 프롬프트에 상태 정보 포함
   - 디버깅 로그 추가

4. `python-api/app/schemas.py` (수정)
   - `LoanChatRequest`에 `session_id` 필드 추가
   - `LoanChatResponse`에 `session_id` 필드 추가

5. `python-api/DEBUG_REPEAT_QUESTIONS.md` (신규)
   - 진단 체크리스트 및 해결 가이드

6. `python-api/REPEAT_QUESTION_FIX_SUMMARY.md` (신규)
   - 해결 요약 문서

---

## ✅ 다음 단계

1. **서버 재시작**: 변경사항 적용
2. **클라이언트 수정**: `session_id` 전송 및 히스토리 관리
3. **테스트**: 반복 질문이 발생하지 않는지 확인
4. **로그 확인**: 디버깅 로그로 문제 진단
5. **프로덕션 배포**: Redis 사용 고려

















