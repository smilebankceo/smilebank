"""
FastAPI 메인 애플리케이션
대출 계산 및 ChatGPT 상담 API 엔드포인트를 제공합니다.
"""
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
import logging
from typing import Dict, Any

from app.config import get_settings
from app.schemas import (
    LoanCalculateRequest,
    LoanCalculateResponse,
    LoanChatRequest,
    LoanChatResponse,
    ErrorResponse,
    ScheduleItem,
    JeonseLimitResult
)
from app.loan_calc import calc_loan, calc_jeonse
from app.chat_service import get_chat_service
from app.session_manager import (
    get_session,
    save_session,
    create_session,
    update_state_from_user_message,
    next_missing_field,
    get_state_summary,
    SessionState
)
import uuid

# 설정 로드
settings = get_settings()

# 로깅 설정
logging.basicConfig(
    level=getattr(logging, settings.PYTHON_LOG_LEVEL),
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# FastAPI 앱 생성
app = FastAPI(
    title="SmileBank 대출 계산 API",
    description="대출 계산 및 ChatGPT 기반 상담 서비스",
    version="1.0.0"
)

# CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================
# 예외 처리 핸들러
# ============================================

@app.exception_handler(ValidationError)
async def validation_exception_handler(request: Request, exc: ValidationError):
    """Pydantic 검증 에러 처리"""
    return JSONResponse(
        status_code=422,
        content={
            "error": "입력 데이터 검증 실패",
            "detail": exc.errors(),
            "internal_error": False
        }
    )


@app.exception_handler(Exception)
async def general_exception_handler(request: Request, exc: Exception):
    """일반 예외 처리"""
    logger.error(f"예상치 못한 에러 발생: {str(exc)}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={
            "error": "서버 내부 오류가 발생했습니다.",
            "detail": str(exc) if settings.PYTHON_LOG_LEVEL == "DEBUG" else None,
            "internal_error": True
        }
    )


# ============================================
# 헬스 체크 엔드포인트
# ============================================

@app.get("/")
async def root():
    """루트 엔드포인트"""
    return {
        "service": "SmileBank 대출 계산 API",
        "version": "1.0.0",
        "status": "running"
    }


@app.get("/health")
async def health_check():
    """헬스 체크"""
    return {"status": "healthy"}


# ============================================
# 대출 계산 API
# ============================================

@app.post("/api/loan/calculate", response_model=LoanCalculateResponse)
async def calculate_loan(request: LoanCalculateRequest) -> LoanCalculateResponse:
    """
    대출 계산 API
    
    순수 계산만 수행하며, ChatGPT 상담은 포함되지 않습니다.
    """
    try:
        # 계산 수행
        # 전세대출인 경우 상세 파라미터 전달
        if request.product_type == 'jeonse' and request.income_self is not None:
            result = calc_jeonse(
                principal=request.principal,
                annual_rate=request.annual_rate,
                years=request.years,
                repayment_type=request.repayment_type,
                # 전세대출 상세 파라미터
                income_self=request.income_self,
                income_spouse=request.income_spouse or 0,
                debt_self=request.debt_self or 0,
                debt_spouse=request.debt_spouse or 0,
                jeonse_deposit=request.jeonse_deposit or 0,
                kb_price=request.kb_price or 0,
                household_count=request.household_count or 0,
                priority_debt=request.priority_debt or 0,
                region_si=request.region_si or '',
                has_benefit_boost=request.has_benefit_boost or False,
                provider=request.provider or 'HF'
            )
        else:
            # 기본 계산 (기존 로직)
            result = calc_loan(
                product_type=request.product_type,
                principal=request.principal,
                annual_rate=request.annual_rate,
                years=request.years,
                repayment_type=request.repayment_type
            )
        
        # 스케줄 변환 (선택사항)
        schedule = None
        if result.get('schedule'):
            schedule = [
                ScheduleItem(**item) for item in result['schedule']
            ]
        
        # 전세대출 한도 결과 변환 (선택사항)
        jeonse_limit = None
        if result.get('jeonse_limit'):
            jeonse_limit = JeonseLimitResult(**result['jeonse_limit'])
        
        return LoanCalculateResponse(
            monthly_payment=result['monthly_payment'],
            total_interest=result['total_interest'],
            total_payment=result['total_payment'],
            schedule=schedule,
            jeonse_limit=jeonse_limit
        )
        
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"대출 계산 실패: {str(e)}", exc_info=True)
        # 개발 환경에서는 상세 오류 메시지 포함
        error_detail = f"대출 계산 중 오류가 발생했습니다: {str(e)}"
        raise HTTPException(status_code=500, detail=error_detail)


# ============================================
# ChatGPT 상담 API
# ============================================

@app.post("/api/loan/chat", response_model=LoanChatResponse)
async def chat_loan(request: LoanChatRequest) -> LoanChatResponse:
    """
    대출 상담 API (ChatGPT 기반)
    
    사용자의 자연어 질문을 받아서:
    1) calc_params가 제공되면 대출 계산 수행
    2) 계산 결과를 포함한 한국어 상담 답변 생성
    3) 세션 관리 및 상태 추적
    """
    try:
        # 세션 ID 확인 또는 생성
        session_id = request.session_id or str(uuid.uuid4())
        logger.info(f"[DEBUG] 세션 ID: {session_id}")
        logger.info(f"[DEBUG] 요청에 포함된 session_id: {request.session_id}")
        
        # 세션 조회 또는 생성
        session_data = get_session(session_id)
        if session_data:
            logger.info(f"[DEBUG] 기존 세션 발견 - 메시지 수: {len(session_data.get('messages', []))}")
            logger.info(f"[DEBUG] 기존 세션 상태: {session_data.get('state', {})}")
        else:
            logger.info(f"[DEBUG] 새 세션 생성")
            session_data = create_session(session_id)
        
        # 상태 로드
        state = SessionState.from_dict(session_data['state'])
        existing_messages = session_data['messages'].copy()
        
        # 메시지 형식 변환 (파일 포함)
        new_messages = []
        for msg in request.messages:
            message_dict = {
                "role": msg.role,
                "content": msg.content
            }
            if msg.files:
                message_dict["files"] = [
                    {
                        "data": f.data,
                        "mimeType": f.mimeType,
                        "name": f.name
                    }
                    for f in msg.files
                ]
            new_messages.append(message_dict)
        
        # 사용자 메시지에서 상태 업데이트
        user_messages = [msg for msg in new_messages if msg.get("role") == "user"]
        logger.info(f"[DEBUG] 상태 업데이트 전: {state.to_dict()}")
        for user_msg in user_messages:
            user_text = user_msg.get("content", "")
            if user_text:
                state = update_state_from_user_message(user_text, state)
        logger.info(f"[DEBUG] 상태 업데이트 후: {state.to_dict()}")
        next_field = next_missing_field(state)
        logger.info(f"[DEBUG] 다음 확인할 필드: {next_field}")
        
        # 상태 요약 로그
        state_summary = get_state_summary(state)
        logger.info(f"[세션 {session_id}] 상태: {state_summary}")
        
        # 기존 메시지와 새 메시지 병합 (중복 제거)
        all_messages = existing_messages.copy()
        # 새 메시지 중 마지막 사용자 메시지만 추가 (중복 방지)
        if new_messages:
            last_new_msg = new_messages[-1]
            # 기존 메시지와 동일한지 확인
            if not existing_messages or existing_messages[-1].get("content") != last_new_msg.get("content"):
                all_messages.extend(new_messages)
        
        # 메시지 히스토리 로그
        logger.info(f"[세션 {session_id}] 총 메시지 수: {len(all_messages)}")
        logger.info(f"[세션 {session_id}] 최근 5개 메시지: {[msg.get('role', 'unknown') + ': ' + str(msg.get('content', ''))[:50] for msg in all_messages[-5:]]}")
        
        calculation = None
        
        # 계산 파라미터가 제공된 경우 계산 수행
        if request.calc_params:
            calc_result = calc_loan(
                product_type=request.calc_params.product_type,
                principal=request.calc_params.principal,
                annual_rate=request.calc_params.annual_rate,
                years=request.calc_params.years,
                repayment_type=request.calc_params.repayment_type
            )
            calculation = {
                'monthly_payment': calc_result['monthly_payment'],
                'total_interest': calc_result['total_interest'],
                'total_payment': calc_result['total_payment']
            }
        
        # ChatGPT 서비스로 상담 답변 생성
        try:
            chat_service = get_chat_service()
            
            # 상태 정보를 시스템 메시지에 포함하여 전달
            answer = chat_service.generate_loan_advice(
                messages=all_messages,
                calculation=calculation,
                session_state=state,  # 상태 정보 전달
                session_id=session_id  # 세션 ID 전달 (디버깅용)
            )
            
            # 응답을 메시지에 추가
            all_messages.append({
                "role": "assistant",
                "content": answer
            })
            
            # 세션 저장
            save_session(session_id, all_messages, state)
        except ValueError as ve:
            # API 키 미설정 등 초기화 오류
            logger.error(f"ChatGPT 서비스 초기화 실패: {str(ve)}")
            raise HTTPException(
                status_code=500,
                detail=f"ChatGPT 서비스 설정 오류: {str(ve)}"
            )
        except Exception as ce:
            # OpenAI API 호출 오류
            logger.error(f"ChatGPT API 호출 실패: {str(ce)}", exc_info=True)
            raise HTTPException(
                status_code=500,
                detail=f"ChatGPT API 호출 실패: {str(ce)}"
            )
        
        # 응답 직전 디버그 로그
        logger.info(f"[DEBUG] 응답 session_id 반환: {session_id}")
        
        response = LoanChatResponse(
            answer=answer,
            calculation=calculation,
            session_id=session_id  # 세션 ID 반환
        )
        
        # 응답 객체 검증 로그
        logger.info(f"[DEBUG] 응답 객체 session_id 필드 확인: {response.session_id}")
        
        return response
        
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"상담 답변 생성 실패: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="상담 답변 생성 중 오류가 발생했습니다.")


# ============================================
# 서버 실행 (개발용)
# ============================================

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=settings.PYTHON_API_HOST,
        port=settings.PYTHON_API_PORT,
        reload=settings.PYTHON_API_RELOAD
    )






