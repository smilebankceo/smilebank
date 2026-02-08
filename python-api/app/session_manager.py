"""
세션 및 상태 관리 모듈
대화 히스토리와 상태를 관리합니다.
"""
from typing import Dict, List, Optional, Any
import json
import time
import logging
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

# 인메모리 세션 저장소 (프로덕션에서는 Redis 사용 권장)
_sessions: Dict[str, Dict[str, Any]] = {}

# 세션 만료 시간 (초) - 30분
SESSION_EXPIRY_SECONDS = 1800


class SessionState:
    """세션 상태 클래스"""
    def __init__(self):
        self.property_type: Optional[str] = None  # 'apartment' or None
        self.need_amount: Optional[float] = None  # 필요 자금 (원)
        self.household_count: Optional[int] = None  # 주택보유수
        self.is_same_household: Optional[bool] = None  # 동일 세대구성원 여부
        self.bank_name: Optional[str] = None  # 금융사명
        self.is_employee: Optional[bool] = None  # 근로소득자 여부
        self.use_reported_income: Optional[bool] = None  # 신고소득 사용 여부
        
    def to_dict(self) -> Dict[str, Any]:
        """딕셔너리로 변환"""
        return {
            'property_type': self.property_type,
            'need_amount': self.need_amount,
            'household_count': self.household_count,
            'is_same_household': self.is_same_household,
            'bank_name': self.bank_name,
            'is_employee': self.is_employee,
            'use_reported_income': self.use_reported_income
        }
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> 'SessionState':
        """딕셔너리에서 생성"""
        state = cls()
        state.property_type = data.get('property_type')
        state.need_amount = data.get('need_amount')
        state.household_count = data.get('household_count')
        state.is_same_household = data.get('is_same_household')
        state.bank_name = data.get('bank_name')
        state.is_employee = data.get('is_employee')
        state.use_reported_income = data.get('use_reported_income')
        return state


def get_session(session_id: str) -> Optional[Dict[str, Any]]:
    """
    세션 조회
    
    Args:
        session_id: 세션 ID
        
    Returns:
        세션 데이터 (messages, state, created_at) 또는 None
    """
    if session_id not in _sessions:
        return None
    
    session = _sessions[session_id]
    
    # 만료 확인
    if time.time() - session.get('last_access', 0) > SESSION_EXPIRY_SECONDS:
        logger.info(f"세션 만료: {session_id}")
        del _sessions[session_id]
        return None
    
    # 마지막 접근 시간 업데이트
    session['last_access'] = time.time()
    return session


def save_session(session_id: str, messages: List[Dict[str, str]], state: SessionState) -> None:
    """
    세션 저장
    
    Args:
        session_id: 세션 ID
        messages: 대화 메시지 배열
        state: 세션 상태
    """
    _sessions[session_id] = {
        'messages': messages,
        'state': state.to_dict(),
        'created_at': _sessions.get(session_id, {}).get('created_at', time.time()),
        'last_access': time.time()
    }
    logger.info(f"세션 저장 완료: {session_id}, 메시지 수: {len(messages)}, 상태: {state.to_dict()}")


def create_session(session_id: str) -> Dict[str, Any]:
    """새 세션 생성"""
    state = SessionState()
    _sessions[session_id] = {
        'messages': [],
        'state': state.to_dict(),
        'created_at': time.time(),
        'last_access': time.time()
    }
    logger.info(f"새 세션 생성: {session_id}")
    return _sessions[session_id]


def update_state_from_user_message(user_text: str, state: SessionState) -> SessionState:
    """
    사용자 메시지에서 상태 정보 추출
    
    Args:
        user_text: 사용자 메시지 텍스트
        state: 현재 상태
        
    Returns:
        업데이트된 상태
    """
    text_lower = user_text.lower()
    
    # 물건지 확인
    if '아파트' in text_lower or 'apartment' in text_lower:
        state.property_type = 'apartment'
    
    # 필요 자금 추출 (숫자 + "억" 또는 숫자만)
    import re
    amount_match = re.search(r'(\d+(?:\.\d+)?)\s*억', text_lower)
    if amount_match:
        state.need_amount = float(amount_match.group(1)) * 100000000  # 원 단위로 변환
    else:
        # 숫자만 있는 경우 (억 단위로 가정)
        num_match = re.search(r'(\d+(?:\.\d+)?)', text_lower)
        if num_match and not state.need_amount:
            amount = float(num_match.group(1))
            if amount >= 1:  # 1 이상이면 억 단위로 가정
                state.need_amount = amount * 100000000
    
    # 주택보유수 추출
    if '무주택' in text_lower or '주택 없' in text_lower:
        state.household_count = 0
    elif '1주택' in text_lower or '한 채' in text_lower:
        state.household_count = 1
    
    # 세대구성원 확인
    if '동일 세대' in text_lower or '같은 세대' in text_lower or '세대구성원' in text_lower:
        state.is_same_household = True
    elif '다른 세대' in text_lower or '별도 세대' in text_lower:
        state.is_same_household = False
    
    # 금융사 확인
    banks = ['신한', '기업', '하나', '농협', 'KB', '국민']
    for bank in banks:
        if bank in text_lower:
            state.bank_name = bank
            break
    
    # 근로소득자 확인
    if '근로소득' in text_lower or '직장인' in text_lower:
        state.is_employee = True
    
    # 신고소득 확인
    if '신고소득' in text_lower:
        state.use_reported_income = True
    
    return state


def next_missing_field(state: SessionState) -> Optional[str]:
    """
    다음에 확인해야 할 필드 반환
    
    Returns:
        다음 질문할 필드명 또는 None (모두 확인 완료)
    """
    # 1단계: 물건지 확인
    if not state.property_type:
        return 'property_type'
    
    # 2단계: 필요 자금 확인
    if not state.need_amount:
        return 'need_amount'
    
    # 3단계: 주택보유수 확인
    if state.household_count is None:
        return 'household_count'
    
    # 4단계: 세대구성원 확인 (주택보유수가 있고, 부모/자녀가 있는 경우)
    if state.household_count is not None and state.is_same_household is None:
        return 'is_same_household'
    
    # 5단계: 금융사 확인 (세대구성원이 있는 경우)
    if state.is_same_household and not state.bank_name:
        return 'bank_name'
    
    # 6단계: 소득 확인
    if state.is_employee is None:
        return 'is_employee'
    
    # 모든 필드 확인 완료
    return None


def get_state_summary(state: SessionState) -> str:
    """상태 요약 문자열 생성"""
    parts = []
    if state.property_type:
        parts.append(f"물건지: {state.property_type}")
    if state.need_amount:
        parts.append(f"필요 자금: {state.need_amount / 100000000:.1f}억원")
    if state.household_count is not None:
        parts.append(f"주택보유수: {state.household_count}주택")
    if state.is_same_household is not None:
        parts.append(f"동일 세대구성원: {'예' if state.is_same_household else '아니오'}")
    if state.bank_name:
        parts.append(f"금융사: {state.bank_name}")
    if state.is_employee is not None:
        parts.append(f"근로소득자: {'예' if state.is_employee else '아니오'}")
    
    return ", ".join(parts) if parts else "확인된 정보 없음"

















