"""
Pydantic 스키마 모델
요청/응답 데이터 검증 및 직렬화를 담당합니다.
"""
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, field_validator


# ============================================
# 대출 계산 요청/응답 스키마
# ============================================

class LoanCalculateRequest(BaseModel):
    """대출 계산 요청 스키마"""
    product_type: str = Field(..., description="상품 타입: 'jeonse', 'mortgage', 'credit' 등")
    principal: float = Field(..., gt=0, description="대출원금 (원 단위)")
    annual_rate: float = Field(..., ge=0, le=100, description="연 이자율 (%)")
    years: int = Field(..., gt=0, le=50, description="대출기간 (년)")
    repayment_type: str = Field(..., description="상환방식: 'amortized'(원리금균등), 'principal'(원금균등)")
    
    # 전세대출 상세 계산 파라미터 (선택사항)
    income_self: Optional[float] = Field(None, ge=0, description="본인 연소득 (만원 단위)")
    income_spouse: Optional[float] = Field(None, ge=0, description="배우자 연소득 (만원 단위)")
    debt_self: Optional[float] = Field(None, ge=0, description="본인 부채 (만원 단위)")
    debt_spouse: Optional[float] = Field(None, ge=0, description="배우자 부채 (만원 단위)")
    jeonse_deposit: Optional[float] = Field(None, ge=0, description="전세보증금 (만원 단위)")
    kb_price: Optional[float] = Field(None, ge=0, description="KB시세 (만원 단위)")
    household_count: Optional[int] = Field(None, ge=0, description="주택보유수 (부부 합산)")
    priority_debt: Optional[float] = Field(None, ge=0, description="선순위 채권최고액 (만원 단위)")
    region_si: Optional[str] = Field(None, description="시/도 정보 (예: '서울특별시', '경기도')")
    has_benefit_boost: Optional[bool] = Field(None, description="특별 대상 여부 (HF 배수 증가)")
    provider: Optional[str] = Field(None, description="전세대출 상품 타입: 'HF', 'HUG', 'SGI'")
    
    @field_validator('product_type')
    @classmethod
    def validate_product_type(cls, v: str) -> str:
        allowed = ['jeonse', 'mortgage', 'credit']
        if v.lower() not in allowed:
            raise ValueError(f"product_type은 {allowed} 중 하나여야 합니다.")
        return v.lower()
    
    @field_validator('repayment_type')
    @classmethod
    def validate_repayment_type(cls, v: str) -> str:
        allowed = ['amortized', 'principal']
        if v.lower() not in allowed:
            raise ValueError(f"repayment_type은 {allowed} 중 하나여야 합니다.")
        return v.lower()
    
    @field_validator('provider')
    @classmethod
    def validate_provider(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            allowed = ['HF', 'HUG', 'SGI']
            if v.upper() not in allowed:
                raise ValueError(f"provider는 {allowed} 중 하나여야 합니다.")
            return v.upper()
        return v


class ScheduleItem(BaseModel):
    """상환 스케줄 항목"""
    month: int = Field(..., description="월차")
    principal_payment: float = Field(..., description="원금 상환액 (원)")
    interest_payment: float = Field(..., description="이자 상환액 (원)")
    remaining_principal: float = Field(..., description="잔여 원금 (원)")


class JeonseLimitResult(BaseModel):
    """전세대출 한도 계산 결과"""
    provider: str = Field(..., description="상품 타입: 'HF', 'HUG', 'SGI'")
    amount: float = Field(..., description="계산된 한도 (원)")
    cap: float = Field(..., description="최대 한도 (원)")
    multiplier: Optional[float] = Field(None, description="HF 배수 (HF만 해당)")
    formula: Optional[str] = Field(None, description="계산 공식")


class LoanCalculateResponse(BaseModel):
    """대출 계산 응답 스키마"""
    monthly_payment: float = Field(..., description="월 납입금 (원)")
    total_interest: float = Field(..., description="총 이자 (원)")
    total_payment: float = Field(..., description="총 상환액 (원)")
    schedule: Optional[List[ScheduleItem]] = Field(None, description="상환 스케줄 (선택사항)")
    jeonse_limit: Optional[JeonseLimitResult] = Field(None, description="전세대출 한도 계산 결과 (전세대출인 경우)")


# ============================================
# ChatGPT 상담 요청/응답 스키마
# ============================================

class FileData(BaseModel):
    """파일 데이터 스키마"""
    data: str = Field(..., description="Base64 인코딩된 파일 데이터")
    mimeType: str = Field(..., description="MIME 타입 (예: image/png, application/pdf)")
    name: str = Field(..., description="파일명")


class ChatMessage(BaseModel):
    """ChatGPT 메시지 스키마"""
    role: str = Field(..., description="역할: 'system', 'user', 'assistant'")
    content: str = Field(..., description="메시지 내용")
    files: Optional[List[FileData]] = Field(None, description="첨부 파일 (이미지/PDF)")
    
    @field_validator('role')
    @classmethod
    def validate_role(cls, v: str) -> str:
        allowed = ['system', 'user', 'assistant']
        if v.lower() not in allowed:
            raise ValueError(f"role은 {allowed} 중 하나여야 합니다.")
        return v.lower()


class LoanCalcParams(BaseModel):
    """대출 계산 파라미터 (선택사항)"""
    product_type: str
    principal: float = Field(..., gt=0)
    annual_rate: float = Field(..., ge=0, le=100)
    years: int = Field(..., gt=0, le=50)
    repayment_type: str


class LoanChatRequest(BaseModel):
    """대출 상담 요청 스키마"""
    messages: List[ChatMessage] = Field(..., min_length=1, description="대화 내역 배열")
    calc_params: Optional[LoanCalcParams] = Field(None, description="대출 계산 파라미터 (선택사항)")
    session_id: Optional[str] = Field(None, description="세션 ID (선택사항, 세션 관리용)")


class LoanChatResponse(BaseModel):
    """대출 상담 응답 스키마"""
    answer: str = Field(..., description="ChatGPT가 생성한 한국어 상담 답변")
    calculation: Optional[Dict[str, Any]] = Field(None, description="계산 결과 (calc_params가 제공된 경우)")
    session_id: Optional[str] = Field(None, description="세션 ID (다음 요청 시 포함 필요)")


# ============================================
# 에러 응답 스키마
# ============================================

class ErrorResponse(BaseModel):
    """에러 응답 스키마"""
    error: str = Field(..., description="에러 메시지")
    detail: Optional[str] = Field(None, description="상세 에러 정보")
    internal_error: bool = Field(False, description="내부 서버 에러 여부")






