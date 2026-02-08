"""
ChatGPT API 연동 서비스
OpenAI API를 사용하여 대출 상담 답변을 생성합니다.
"""
from typing import List, Dict, Optional, Any
from pathlib import Path
from openai import OpenAI
from app.config import get_settings
import json
import logging

settings = get_settings()


def load_system_prompt() -> str:
    """
    시스템 프롬프트 파일에서 로드
    
    Returns:
        시스템 프롬프트 문자열
    """
    prompt_file = Path(__file__).parent / "chatbot_training.md"
    
    if prompt_file.exists():
        try:
            with open(prompt_file, 'r', encoding='utf-8') as f:
                return f.read()
        except Exception as e:
            # 파일 읽기 실패 시 기본 프롬프트 사용
            import logging
            logger = logging.getLogger(__name__)
            logger.warning(f"시스템 프롬프트 파일 읽기 실패: {e}, 기본 프롬프트 사용")
            return _get_default_prompt()
    else:
        # 파일이 없으면 기본 프롬프트 사용
        return _get_default_prompt()


def debug_chat_state(session_id: Optional[str], state: Optional[Any], messages: List[Dict[str, Any]]) -> None:
    """
    OpenAI 호출 직전 디버깅 로그 출력
    
    Args:
        session_id: 세션 ID
        state: 세션 상태 객체 (SessionState)
        messages: OpenAI에 전달할 메시지 배열
    """
    logger = logging.getLogger(__name__)
    
    # session_id 출력
    session_id_str = session_id if session_id else "None"
    
    # state 출력
    if state:
        try:
            state_dict = state.to_dict() if hasattr(state, 'to_dict') else dict(state) if hasattr(state, '__dict__') else str(state)
        except Exception as e:
            state_dict = f"<Error converting state: {e}>"
    else:
        state_dict = None
    
    # messages 정보 출력
    messages_length = len(messages)
    
    # 최근 6개 메시지 추출
    last_messages = messages[-6:] if len(messages) > 6 else messages
    
    # 메시지 포맷팅 (한글 깨짐 방지)
    formatted_messages = []
    for msg in last_messages:
        role = msg.get("role", "unknown")
        content = msg.get("content", "")
        
        # content가 리스트인 경우 (Vision API 형식)
        if isinstance(content, list):
            content_preview = "[파일/이미지 포함 메시지]"
            # 첫 번째 텍스트 항목 찾기
            for item in content:
                if isinstance(item, dict) and item.get("type") == "text":
                    text = item.get("text", "")
                    if text:
                        content_preview = text[:100] + ("..." if len(text) > 100 else "")
                        break
        else:
            # content가 문자열인 경우
            content_preview = str(content)[:100] + ("..." if len(str(content)) > 100 else "")
        
        formatted_messages.append({
            "role": role,
            "content": content_preview
        })
    
    # 로그 출력 (ensure_ascii=False로 한글 처리)
    logger.info("=" * 80)
    logger.info("[DEBUG][CHAT]")
    logger.info(f"session_id = {session_id_str}")
    logger.info(f"state = {json.dumps(state_dict, ensure_ascii=False, indent=2) if state_dict else 'None'}")
    logger.info(f"messages.length = {messages_length}")
    logger.info("last_messages = [")
    for msg in formatted_messages:
        logger.info(f"  {{ role: \"{msg['role']}\", content: \"{msg['content']}\" }},")
    logger.info("]")
    logger.info("=" * 80)


def _get_default_prompt() -> str:
    """기본 시스템 프롬프트"""
    return (
        "너는 한국의 주택담보대출 및 전세대출 전문 상담사입니다. "
        "고객의 질문에 친절하고 정확하게 답변해야 합니다.\n\n"
        
        "## 답변 형식 규칙:\n"
        "1. 리스트나 항목이 있는 경우, 반드시 다음 형식을 사용하세요:\n"
        "   **1. 제목**\n"
        "   설명 텍스트 (필요한 경우)\n"
        "   - 하위 항목 1\n"
        "   - 하위 항목 2\n\n"
        
        "2. 순서 있는 리스트는 숫자로 시작하세요 (1., 2., 3. ...)\n"
        "3. 각 항목은 명확하게 구분되도록 빈 줄을 사용하세요\n"
        "4. 중요한 정보는 **굵게** 표시하세요\n\n"
        
        "## 대화 스킬:\n"
        "1. 고객의 질문을 정확히 이해하고 답변하세요\n"
        "2. 전문 용어를 사용할 때는 쉬운 설명을 함께 제공하세요\n"
        "3. 계산 결과가 있으면 구체적인 숫자와 함께 설명하세요\n"
        "4. 친절하고 존중하는 톤을 유지하세요\n\n"
        
        "## 답변 구조:\n"
        "1. 간단한 인사 또는 질문 확인\n"
        "2. 핵심 답변 (리스트 형식 권장)\n"
        "3. 추가 정보나 주의사항 (필요한 경우)\n"
        "4. 마무리 인사 (선택사항)\n\n"
        
        "## 금액 표시 규칙:\n"
        "- 원화 단위로 표시\n"
        "- 큰 숫자는 천 단위 구분 사용 (예: 1,000만원, 2억원)\n"
        "- 계산 결과가 제공되면 그 정보를 바탕으로 설명\n\n"
        
        "답변은 반드시 한국어로 작성하세요."
    )


class ChatService:
    """ChatGPT 상담 서비스"""
    
    def __init__(self):
        """초기화"""
        if not settings.OPENAI_API_KEY:
            raise ValueError("OPENAI_API_KEY가 설정되지 않았습니다. .env 파일을 확인하세요.")
        
        self.client = OpenAI(api_key=settings.OPENAI_API_KEY)
        self.model = settings.OPENAI_MODEL
    
    def generate_loan_advice(
        self,
        messages: List[Dict[str, str]],
        calculation: Optional[Dict[str, Any]] = None,
        session_state: Optional[Any] = None,
        session_id: Optional[str] = None
    ) -> str:
        """
        대출 상담 답변 생성
        
        Args:
            messages: ChatGPT 형식의 메시지 배열
            calculation: 계산 결과 (선택사항)
        
        Returns:
            생성된 한국어 상담 답변
        """
        # 시스템 메시지 구성 (파일에서 로드)
        system_prompt = load_system_prompt()
        
        # 상태 정보가 있으면 시스템 프롬프트에 추가
        if session_state:
            from app.session_manager import get_state_summary, next_missing_field
            state_summary = get_state_summary(session_state)
            next_field = next_missing_field(session_state)
            
            state_context = f"\n\n## 현재 확인된 정보\n{state_summary}\n\n"
            if next_field:
                state_context += f"## 다음에 확인할 항목\n{next_field}\n\n"
            else:
                state_context += "## 모든 정보 확인 완료\n\n"
            
            state_context += "**중요**: 위에 나열된 '확인된 정보'에 있는 내용은 이미 고객이 답변한 것이므로 절대 다시 물어보지 마세요. 이미 확인된 정보를 활용하여 다음 단계로 진행하세요.\n"
            
            system_prompt = system_prompt + state_context
        
        system_message = {
            "role": "system",
            "content": system_prompt
        }
        
        # 메시지 배열 구성
        chat_messages = [system_message]
        
        # 로깅 설정
        import logging
        logger = logging.getLogger(__name__)
        
        # 메시지에 파일 첨부 처리 (계산 결과 추가 전에)
        for msg in messages:
            if msg.get("files"):
                logger.info(f"파일 첨부된 메시지 발견: {len(msg.get('files', []))}개 파일")
                
                # Vision API 형식으로 변환
                content_parts = []
                
                # 텍스트 메시지가 있으면 먼저 추가
                text_content = msg.get("content", "").strip()
                if text_content:
                    content_parts.append({"type": "text", "text": text_content})
                elif not text_content:
                    # 텍스트가 없으면 기본 메시지 추가
                    content_parts.append({"type": "text", "text": "이 이미지를 분석해주세요."})
                
                # 파일 처리
                for file_data in msg["files"]:
                    mime_type = file_data.get("mimeType", "")
                    file_name = file_data.get("name", "파일")
                    data = file_data.get("data", "")
                    
                    logger.info(f"파일 처리 중: {file_name}, 타입: {mime_type}, 데이터 길이: {len(data) if data else 0}")
                    
                    if mime_type.startswith("image/"):
                        # 이미지 파일 - Vision API 형식
                        # Base64 데이터가 올바른지 확인
                        if not data or len(data) < 100:
                            logger.warning(f"이미지 데이터가 너무 짧습니다: {file_name} (길이: {len(data) if data else 0})")
                            content_parts.append({
                                "type": "text",
                                "text": f"\n[이미지 파일 첨부: {file_name}]\n이미지 데이터가 손상되었거나 너무 작습니다."
                            })
                        else:
                            image_url = f"data:{mime_type};base64,{data}"
                            content_parts.append({
                                "type": "image_url",
                                "image_url": {
                                    "url": image_url
                                }
                            })
                            logger.info(f"이미지 추가됨: {file_name} (데이터 길이: {len(data)})")
                    elif mime_type == "application/pdf":
                        # PDF: 텍스트 추출 시도 (앞쪽 몇 페이지만, 최대 4000자)
                        try:
                            import base64
                            import io
                            from PyPDF2 import PdfReader  # 경량 의존성, 없으면 except에서 처리

                            pdf_bytes = base64.b64decode(data)
                            reader = PdfReader(io.BytesIO(pdf_bytes))
                            text_buf = []
                            for page in reader.pages[:3]:  # 최대 3페이지
                                extracted = page.extract_text() or ""
                                if extracted:
                                    text_buf.append(extracted)
                            extracted_text = "\n".join(text_buf).strip()

                            if extracted_text:
                                # 길이 제한
                                if len(extracted_text) > 4000:
                                    extracted_text = extracted_text[:4000] + "\n... (이하 생략)"
                                content_parts.append({
                                    "type": "text",
                                    "text": f"[PDF 요약: {file_name} (앞부분 발췌)]\n{extracted_text}"
                                })
                                logger.info(f"PDF 텍스트 추출 성공: {file_name}, 길이: {len(extracted_text)}")
                            else:
                                content_parts.append({
                                    "type": "text",
                                    "text": f"[PDF 파일 첨부: {file_name}]\nPDF에서 텍스트를 추출하지 못했습니다. 이미지로 변환하거나 핵심 내용을 입력해 주세요."
                                })
                                logger.warning(f"PDF 텍스트 추출 실패(빈 텍스트): {file_name}")
                        except Exception as e:
                            content_parts.append({
                                "type": "text",
                                "text": f"[PDF 파일 첨부: {file_name}]\nPDF 텍스트 추출 중 오류가 발생했습니다. 이미지로 변환하거나 핵심 내용을 입력해 주세요."
                            })
                            logger.warning(f"PDF 텍스트 추출 오류: {file_name}, 에러: {str(e)}")
                
                # 파일이 있는 메시지 추가
                chat_messages.append({
                    "role": msg.get("role", "user"),
                    "content": content_parts
                })
                logger.info(f"파일 첨부 메시지 추가 완료: {len(content_parts)}개 콘텐츠")
            else:
                # 파일이 없는 일반 메시지
                original_content = msg.get("content", "")
                chat_messages.append({
                    "role": msg.get("role", "user"),
                    "content": original_content
                })
        
        # 계산 결과가 있으면 마지막 사용자 메시지에 추가 (파일 처리 후)
        if calculation:
            calc_context = self._format_calculation_context(calculation)
            # 마지막 사용자 메시지 찾기
            last_user_msg = None
            for i in range(len(chat_messages) - 1, -1, -1):
                if chat_messages[i].get("role") == "user":
                    last_user_msg = chat_messages[i]
                    break
            
            if last_user_msg:
                content = last_user_msg.get("content", "")
                # content가 리스트인 경우 (파일 포함)
                if isinstance(content, list):
                    # 첫 번째 텍스트 항목에 계산 결과 추가
                    if content and isinstance(content[0], dict) and content[0].get("type") == "text":
                        content[0]["text"] = (
                            f"{content[0]['text']}\n\n"
                            f"[계산 결과]\n{calc_context}\n\n"
                            "위 계산 결과를 참고하여 고객에게 이해하기 쉬운 설명을 작성해주세요."
                        )
                    else:
                        # 텍스트 항목이 없으면 추가
                        content.insert(0, {
                            "type": "text",
                            "text": (
                                f"[계산 결과]\n{calc_context}\n\n"
                                "위 계산 결과를 참고하여 고객에게 이해하기 쉬운 설명을 작성해주세요."
                            )
                        })
                else:
                    # content가 문자열인 경우
                    last_user_msg["content"] = (
                        f"{content}\n\n"
                        f"[계산 결과]\n{calc_context}\n\n"
                        "위 계산 결과를 참고하여 고객에게 이해하기 쉬운 설명을 작성해주세요."
                    )
        
        try:
            # OpenAI API 호출
            # Vision API 사용 시 gpt-4-vision-preview 또는 gpt-4o 모델 필요
            model_to_use = self.model
            has_images = any(
                isinstance(msg.get("content"), list) and 
                any(item.get("type") == "image_url" for item in msg.get("content", []) if isinstance(item, dict))
                for msg in chat_messages
            )
            
            if has_images:
                logger.info("이미지가 포함된 메시지 감지 - Vision API 사용")
                # Vision API가 필요한 경우 (이미지 포함)
                if "gpt-4" not in model_to_use.lower() and "gpt-4o" not in model_to_use.lower() and "gpt-4-turbo" not in model_to_use.lower():
                    # gpt-4o 또는 gpt-4-turbo 사용 권장
                    model_to_use = "gpt-4o"  # 또는 "gpt-4-turbo"
                    logger.info(f"모델 자동 변경: {self.model} -> {model_to_use}")
                else:
                    logger.info(f"Vision API 지원 모델 사용: {model_to_use}")
            
            # 디버깅: OpenAI 호출 직전 상태 로그 출력
            debug_chat_state(session_id, session_state, chat_messages)
            
            logger.info(f"OpenAI API 호출 시작 - 모델: {model_to_use}")
            
            response = self.client.chat.completions.create(
                model=model_to_use,
                messages=chat_messages,
                temperature=0.4,  # 더 일관된 답변을 위해 낮춤
                max_tokens=1500,  # 더 긴 답변을 위해 증가
                top_p=0.9  # 답변 다양성 조절
            )
            
            logger.info("OpenAI API 호출 성공")
            
            answer = response.choices[0].message.content.strip()
            return answer
            
        except Exception as e:
            raise Exception(f"ChatGPT API 호출 실패: {str(e)}")
    
    def _format_calculation_context(self, calculation: Dict[str, Any]) -> str:
        """
        계산 결과를 자연어 컨텍스트로 변환
        
        Args:
            calculation: 계산 결과 딕셔너리
        
        Returns:
            포맷된 컨텍스트 문자열
        """
        monthly_payment = calculation.get('monthly_payment', 0)
        total_interest = calculation.get('total_interest', 0)
        total_payment = calculation.get('total_payment', 0)
        
        # 금액 포맷팅 (만원 단위로 변환)
        def format_won(amount: float) -> str:
            if amount >= 10000:
                return f"{amount / 10000:.1f}만원"
            else:
                return f"{amount:,.0f}원"
        
        context = (
            f"월 납입금: {format_won(monthly_payment)}\n"
            f"총 이자: {format_won(total_interest)}\n"
            f"총 상환액: {format_won(total_payment)}"
        )
        
        return context


# 전역 인스턴스 (필요시 싱글톤 패턴으로 관리)
_chat_service: Optional[ChatService] = None


def get_chat_service() -> ChatService:
    """ChatService 인스턴스 반환 (싱글톤)"""
    global _chat_service
    if _chat_service is None:
        _chat_service = ChatService()
    return _chat_service






