# 반복 질문 문제 진단 및 해결 가이드

## 🔍 반복 질문 발생 원인 TOP 3

### 1위: 세션/State 관리 부재 (확인됨)
**문제**: 서버에 세션 관리가 없어서 매 요청마다 히스토리가 초기화됨
**확인 방법**: 
- `main.py`에 `get_session()` / `save_session()` 호출이 있는지 확인
- 클라이언트가 `session_id`를 보내는지 확인

### 2위: 클라이언트가 히스토리를 제대로 전송하지 않음
**문제**: 클라이언트가 매번 새로운 `messages` 배열만 보냄
**확인 방법**:
- 클라이언트 코드에서 `messages` 배열이 누적되는지 확인
- 네트워크 탭에서 요청 payload의 `messages` 배열 길이 확인

### 3위: 멀티프로세스/인메모리 세션 유실
**문제**: PM2/cluster 모드에서 인메모리 세션이 프로세스 간 공유 안 됨
**확인 방법**:
- PM2/cluster 사용 여부 확인
- Redis 등 외부 저장소 사용 여부 확인

---

## ✅ 진단 체크리스트

### 1. OpenAI 호출 직전 메시지 확인

**코드 위치**: `chat_service.py` line 267 근처

**추가할 로그 코드**:
```python
# OpenAI 호출 직전
logger.info(f"[DEBUG] 메시지 총 개수: {len(chat_messages)}")
logger.info(f"[DEBUG] 최근 10개 메시지:")
for i, msg in enumerate(chat_messages[-10:], 1):
    role = msg.get('role', 'unknown')
    content_preview = str(msg.get('content', ''))[:100]
    logger.info(f"  {i}. [{role}] {content_preview}")
```

**확인 사항**:
- 메시지가 누적되는가? (첫 요청: 2개, 두 번째: 4개, 세 번째: 6개...)
- 사용자가 이미 답변한 내용이 메시지에 포함되어 있는가?

---

### 2. 세션 ID 확인

**코드 위치**: `main.py` line 180 근처

**추가할 로그 코드**:
```python
session_id = request.session_id or str(uuid.uuid4())
logger.info(f"[DEBUG] 세션 ID: {session_id}")
logger.info(f"[DEBUG] 요청에 포함된 session_id: {request.session_id}")
logger.info(f"[DEBUG] 세션 존재 여부: {get_session(session_id) is not None}")
```

**확인 사항**:
- 매 요청마다 동일한 `session_id`가 전달되는가?
- 세션이 유지되는가?

---

### 3. 서버 메모리 히스토리 확인

**코드 위치**: `main.py` line 180 근처

**추가할 로그 코드**:
```python
session_data = get_session(session_id)
if session_data:
    logger.info(f"[DEBUG] 기존 세션 메시지 수: {len(session_data.get('messages', []))}")
    logger.info(f"[DEBUG] 기존 세션 상태: {session_data.get('state', {})}")
else:
    logger.info(f"[DEBUG] 새 세션 생성")
```

**확인 사항**:
- 세션이 매 요청마다 새로 생성되는가?
- 기존 메시지가 유지되는가?

---

### 4. 멀티프로세스 확인

**확인 방법**:
```bash
# PM2 사용 여부 확인
pm2 list

# 프로세스 수 확인
ps aux | grep python | grep -v grep

# 환경 변수 확인
echo $PM2_HOME
```

**문제**: PM2/cluster 모드 사용 시 인메모리 세션이 프로세스 간 공유 안 됨
**해결**: Redis 사용 (아래 참고)

---

### 5. 모델 응답 vs 서버 템플릿 확인

**확인 방법**:
- 로그에서 "다음으로 확인할 사항은..." 문장이 나오는 위치 확인
- `chat_service.py`에서 해당 문장이 하드코딩되어 있는지 확인

**예상 원인**: 모델이 규정을 제대로 따르지 않음

---

### 6. State 저장/갱신 확인

**코드 위치**: `main.py` line 180 근처

**추가할 로그 코드**:
```python
# 상태 업데이트 전
logger.info(f"[DEBUG] 상태 업데이트 전: {state.to_dict()}")

# 상태 업데이트 후
state = update_state_from_user_message(user_text, state)
logger.info(f"[DEBUG] 상태 업데이트 후: {state.to_dict()}")

# 다음 필드 확인
next_field = next_missing_field(state)
logger.info(f"[DEBUG] 다음 확인할 필드: {next_field}")
```

**확인 사항**:
- `property_type`, `need_amount` 등이 제대로 저장되는가?
- 다음 턴에 유지되는가?

---

### 7. State 초기화 확인

**코드 위치**: `main.py` line 180 근처

**확인 사항**:
- 매 요청마다 `SessionState()`가 새로 생성되는가?
- `get_session()`에서 기존 state를 로드하는가?

---

## 🛠️ 적용된 해결책

### (A) State 기반 가드 추가

**구현 위치**: `session_manager.py`, `chat_service.py`

**동작 방식**:
1. `update_state_from_user_message()`: 사용자 메시지에서 상태 추출
2. `next_missing_field()`: 다음에 확인할 필드 결정
3. 시스템 프롬프트에 "확인된 정보"와 "다음 확인할 항목" 포함
4. 모델에게 "확인된 정보는 다시 물어보지 말라"고 지시

---

### (B) OpenAI 호출 messages에 state 삽입

**구현 위치**: `chat_service.py` line 102-115

**동작 방식**:
- 시스템 프롬프트에 현재 상태 요약 추가
- "확인된 정보: 물건지: 아파트, 필요 자금: 3억원..."
- "다음에 확인할 항목: household_count"
- "중요: 확인된 정보는 다시 물어보지 마세요"

---

### (C) 서버가 모델 응답 차단 (미구현, 필요시 추가)

**구현 예시**:
```python
# 모델 응답 후 검증
if "아파트" in answer.lower() and state.property_type == "apartment":
    logger.warning("이미 확인된 정보를 다시 물어봄 - 응답 수정 필요")
    # 필요시 응답 수정 로직 추가
```

---

## 📋 사용 예시

### 클라이언트 코드 (Node.js/Express 예시)

```javascript
// 세션 관리
let chatSessionId = null;
let chatMessages = [];

async function sendChatMessage(userMessage) {
  // 메시지 추가
  chatMessages.push({
    role: 'user',
    content: userMessage
  });
  
  // API 호출
  const response = await fetch('/api/loan/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: chatMessages,  // 전체 히스토리 전송
      session_id: chatSessionId  // 세션 ID 전송
    })
  });
  
  const data = await response.json();
  
  // 응답 메시지 추가
  chatMessages.push({
    role: 'assistant',
    content: data.answer
  });
  
  // 세션 ID 저장 (첫 응답 시)
  if (!chatSessionId && data.session_id) {
    chatSessionId = data.session_id;
  }
  
  return data.answer;
}
```

---

## 🔧 추가 개선 사항

### Redis 사용 (프로덕션 권장)

**현재**: 인메모리 세션 저장 (`_sessions` 딕셔너리)
**문제**: 서버 재시작 시 세션 유실, 멀티프로세스에서 공유 안 됨

**해결**: Redis 사용

```python
# requirements.txt에 추가
# redis==5.0.0

# session_manager.py 수정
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

## 📊 로그 확인 방법

### 1. 세션 관련 로그
```bash
grep "세션" python-api/logs/app.log
grep "DEBUG.*세션" python-api/logs/app.log
```

### 2. 메시지 히스토리 로그
```bash
grep "메시지 총 개수" python-api/logs/app.log
grep "최근 10개 메시지" python-api/logs/app.log
```

### 3. 상태 업데이트 로그
```bash
grep "상태:" python-api/logs/app.log
grep "다음 확인할 필드" python-api/logs/app.log
```

---

## ✅ 테스트 시나리오

1. **첫 요청**: "나는 무주택이고 어머니가 1주택이면 대출이 얼마나 나와?"
   - 세션 생성 확인
   - 상태: `household_count=0` (무주택), 추가 정보 필요

2. **두 번째 요청**: "동일 세대구성원이야"
   - 동일 세션 ID 사용 확인
   - 상태: `is_same_household=True` 업데이트
   - "아파트인가요?" 같은 이미 답변한 질문이 나오지 않아야 함

3. **세 번째 요청**: "3억"
   - 상태: `need_amount=300000000` 업데이트
   - "필요 자금" 같은 이미 답변한 질문이 나오지 않아야 함

---

## 🚨 문제 지속 시 확인 사항

1. **클라이언트가 session_id를 보내는가?**
   - 네트워크 탭에서 요청 payload 확인

2. **클라이언트가 전체 messages를 보내는가?**
   - 매 요청마다 messages 배열이 누적되는지 확인

3. **서버 로그에서 메시지가 누적되는가?**
   - 첫 요청: 2개, 두 번째: 4개, 세 번째: 6개...

4. **시스템 프롬프트에 상태 정보가 포함되는가?**
   - 로그에서 "현재 확인된 정보" 확인

5. **모델이 시스템 프롬프트를 따르는가?**
   - 응답에서 "확인된 정보"를 언급하는지 확인

















