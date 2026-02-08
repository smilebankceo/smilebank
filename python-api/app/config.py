"""
설정 관리 모듈
환경변수를 로드하고 설정 객체를 제공합니다.
"""
import os
from pathlib import Path
from typing import Optional
from pydantic_settings import BaseSettings
from dotenv import load_dotenv

# 프로젝트 루트 경로 찾기 (python-api/ 기준으로 상위 디렉토리)
ROOT_DIR = Path(__file__).parent.parent.parent
PYTHON_API_DIR = Path(__file__).parent.parent

# 환경변수 파일 로드 순서
# 1. 프로젝트 루트 .env (공통 설정)
# 2. python-api/.env (Python 전용 설정, 우선순위 높음)
load_dotenv(ROOT_DIR / ".env")
load_dotenv(PYTHON_API_DIR / ".env", override=True)


class Settings(BaseSettings):
    """애플리케이션 설정"""
    
    # OpenAI 설정
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"  # 기본 모델 (gpt-4o-mini 또는 gpt-4o)
    
    # Python API 서버 설정
    PYTHON_API_HOST: str = "0.0.0.0"
    PYTHON_API_PORT: int = 8000
    PYTHON_API_RELOAD: bool = True  # 개발 모드에서 자동 리로드
    
    # 로깅 설정
    PYTHON_LOG_LEVEL: str = "INFO"
    
    # CORS 설정
    CORS_ORIGINS: list[str] = ["http://localhost:4000", "http://localhost:3000"]
    
    # Node.js 서버 주소 (내부 통신용)
    NODE_SERVER_URL: str = "http://localhost:4000"
    
    class Config:
        env_file = ".env"
        case_sensitive = True


# 전역 설정 인스턴스
settings = Settings()


def get_settings() -> Settings:
    """설정 객체 반환"""
    return settings

































