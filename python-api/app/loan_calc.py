"""
대출 계산 로직 모듈
전세대출, 주담대(담보대출) 계산을 수행합니다.
"""
from typing import Dict, Any, List, Optional
import math

# 전세대출 상수
JEONSE_LIMITS = {
    'HF': 440000000,   # 4.4억원
    'HUG': 400000000,  # 4억원
    'SGI': 500000000   # 5억원
}
ONE_HOUSE_LIMIT = 200000000  # 2억원 (1주택자 최대대출한도)
SEOUL_GYEONGGI_MAX_DEPOSIT = 700000000  # 7억원 (서울, 경기권 최대보증금)
DEFAULT_HUG_SGI_RATE = 4.0  # 기본 금리 (%)


def calc_loan(
    product_type: str,
    principal: float,
    annual_rate: float,
    years: int,
    repayment_type: str
) -> Dict[str, Any]:
    """
    대출 계산 메인 함수
    
    Args:
        product_type: 상품 타입 ('jeonse', 'mortgage', 'credit')
        principal: 대출원금 (원)
        annual_rate: 연 이자율 (%)
        years: 대출기간 (년)
        repayment_type: 상환방식 ('amortized', 'principal')
    
    Returns:
        계산 결과 딕셔너리:
        {
            'monthly_payment': float,
            'total_interest': float,
            'total_payment': float,
            'schedule': List[Dict] (선택사항)
        }
    """
    # 상품 타입에 따라 분기
    if product_type == 'jeonse':
        return calc_jeonse(principal, annual_rate, years, repayment_type)
    elif product_type == 'mortgage':
        return calc_mortgage(principal, annual_rate, years, repayment_type)
    elif product_type == 'credit':
        return calc_credit(principal, annual_rate, years, repayment_type)
    else:
        raise ValueError(f"지원하지 않는 상품 타입: {product_type}")


def calc_jeonse(
    principal: float,
    annual_rate: float,
    years: int,
    repayment_type: str,
    # 전세대출 추가 파라미터 (선택사항)
    income_self: Optional[float] = None,
    income_spouse: Optional[float] = None,
    debt_self: Optional[float] = None,
    debt_spouse: Optional[float] = None,
    jeonse_deposit: Optional[float] = None,
    kb_price: Optional[float] = None,
    household_count: Optional[int] = None,
    priority_debt: Optional[float] = None,
    region_si: Optional[str] = None,
    has_benefit_boost: bool = False,
    provider: str = 'HF'  # 'HF', 'HUG', 'SGI'
) -> Dict[str, Any]:
    """
    전세대출 계산 (HF/HUG/SGI)
    
    Args:
        principal: 대출원금 (원) - 이미 계산된 한도
        annual_rate: 연 이자율 (%)
        years: 대출기간 (년)
        repayment_type: 상환방식
        income_self: 본인 연소득 (만원 단위, 선택)
        income_spouse: 배우자 연소득 (만원 단위, 선택)
        debt_self: 본인 부채 (만원 단위, 선택)
        debt_spouse: 배우자 부채 (만원 단위, 선택)
        jeonse_deposit: 전세보증금 (만원 단위, 선택)
        kb_price: KB시세 (만원 단위, 선택)
        household_count: 주택보유수 (선택)
        priority_debt: 선순위 채권최고액 (만원 단위, 선택)
        region_si: 시/도 정보 (선택)
        has_benefit_boost: 특별 대상 여부 (HF 배수 증가)
        provider: 상품 타입 ('HF', 'HUG', 'SGI')
    
    Returns:
        계산 결과 딕셔너리
    """
    # 추가 파라미터가 없으면 기본 계산만 수행
    if income_self is None and income_spouse is None:
        return _calc_basic(principal, annual_rate, years, repayment_type)
    
    # 전세대출 한도 계산 (HF/HUG/SGI)
    loan_limit = calc_jeonse_limit(
        income_self=income_self or 0,
        income_spouse=income_spouse or 0,
        debt_self=debt_self or 0,
        debt_spouse=debt_spouse or 0,
        jeonse_deposit=jeonse_deposit or 0,
        kb_price=kb_price or 0,
        household_count=household_count or 0,
        priority_debt=priority_debt or 0,
        region_si=region_si or '',
        has_benefit_boost=has_benefit_boost,
        provider=provider
    )
    
    # 계산된 한도를 principal로 사용
    actual_principal = min(principal, loan_limit['amount'])
    
    # 기본 상환 계산
    result = _calc_basic(actual_principal, annual_rate, years, repayment_type)
    
    # 전세대출 한도 정보 추가
    result['jeonse_limit'] = loan_limit
    
    return result


def calc_jeonse_limit(
    income_self: float,
    income_spouse: float,
    debt_self: float,
    debt_spouse: float,
    jeonse_deposit: float,
    kb_price: float,
    household_count: int,
    priority_debt: float,
    region_si: str,
    has_benefit_boost: bool,
    provider: str
) -> Dict[str, Any]:
    """
    전세대출 한도 계산 (HF/HUG/SGI)
    
    Args:
        income_self: 본인 연소득 (만원)
        income_spouse: 배우자 연소득 (만원)
        debt_self: 본인 부채 (만원)
        debt_spouse: 배우자 부채 (만원)
        jeonse_deposit: 전세보증금 (만원)
        kb_price: KB시세 (만원)
        household_count: 주택보유수
        priority_debt: 선순위 채권최고액 (만원)
        region_si: 시/도 정보
        has_benefit_boost: 특별 대상 여부
        provider: 상품 타입 ('HF', 'HUG', 'SGI')
    
    Returns:
        한도 계산 결과
    """
    # 원화 단위로 변환
    total_income_won = (income_self + income_spouse) * 10000
    total_debt_won = (debt_self + debt_spouse) * 10000
    jeonse_deposit_won = jeonse_deposit * 10000
    kb_price_won = kb_price * 10000
    priority_debt_won = priority_debt * 10000
    
    # 보증금/KB시세 80% 계산
    deposit80_percent = jeonse_deposit_won * 0.8 if jeonse_deposit_won > 0 else 0
    kb_price80_percent = kb_price_won * 0.8 if kb_price_won > 0 else 0
    
    collateral80_percent = float('inf')
    if deposit80_percent > 0 and kb_price80_percent > 0:
        collateral80_percent = min(deposit80_percent, kb_price80_percent)
    elif deposit80_percent > 0:
        collateral80_percent = deposit80_percent
    elif kb_price80_percent > 0:
        collateral80_percent = kb_price80_percent
    
    # 지역 판단
    is_seoul_gyeonggi = _is_seoul_or_gyeonggi(region_si)
    is_one_house = household_count == 1
    
    # 상품별 계산
    if provider == 'HF':
        return _calc_jeonse_hf(
            total_income_won, total_debt_won, jeonse_deposit_won,
            collateral80_percent, priority_debt_won,
            is_seoul_gyeonggi, is_one_house, has_benefit_boost
        )
    elif provider == 'HUG':
        return _calc_jeonse_hug(
            total_income_won, total_debt_won,
            collateral80_percent, priority_debt_won,
            is_seoul_gyeonggi, is_one_house
        )
    elif provider == 'SGI':
        return _calc_jeonse_sgi(
            total_income_won, total_debt_won,
            collateral80_percent, priority_debt_won,
            is_one_house
        )
    else:
        raise ValueError(f"지원하지 않는 전세대출 상품: {provider}")


def _calc_jeonse_hf(
    total_income_won: float,
    total_debt_won: float,
    jeonse_deposit_won: float,
    collateral80_percent: float,
    priority_debt_won: float,
    is_seoul_gyeonggi: bool,
    is_one_house: bool,
    has_benefit_boost: bool
) -> Dict[str, Any]:
    """HF 전세대출 한도 계산"""
    # 배수 결정
    multiplier = 4.5 if has_benefit_boost else 4.0
    hf_debt_rate = 0.27  # 27%
    
    # 기본 공식: ((소득 × 배수) - (부채 × 27%)) ÷ 90%
    hf_raw = ((total_income_won * multiplier) - (total_debt_won * hf_debt_rate)) / 0.9
    hf_amount = max(0, min(JEONSE_LIMITS['HF'], hf_raw))
    
    # 보증금/KB시세 80% 제한 적용
    if collateral80_percent < float('inf'):
        collateral_limit = max(0, collateral80_percent - priority_debt_won)
        hf_amount = min(hf_amount, collateral_limit)
    
    # 서울/경기권 최대보증금 7억 제한
    if is_seoul_gyeonggi and jeonse_deposit_won > SEOUL_GYEONGGI_MAX_DEPOSIT:
        max_deposit_limit = max(0, SEOUL_GYEONGGI_MAX_DEPOSIT * 0.8 - priority_debt_won)
        hf_amount = min(hf_amount, max_deposit_limit)
    
    # 1주택자 최대대출한도 2억 제한
    if is_one_house:
        hf_amount = min(hf_amount, ONE_HOUSE_LIMIT)
    
    # 최대한도 재적용
    hf_amount = min(hf_amount, JEONSE_LIMITS['HF'])
    hf_amount = max(0, hf_amount)
    
    return {
        'provider': 'HF',
        'amount': round(hf_amount, 2),
        'cap': JEONSE_LIMITS['HF'],
        'multiplier': multiplier,
        'formula': f'((소득 × {multiplier}배) - (부채 × 27%)) ÷ 90%'
    }


def _calc_jeonse_hug(
    total_income_won: float,
    total_debt_won: float,
    collateral80_percent: float,
    priority_debt_won: float,
    is_seoul_gyeonggi: bool,
    is_one_house: bool
) -> Dict[str, Any]:
    """HUG 전세대출 한도 계산"""
    rate_decimal = DEFAULT_HUG_SGI_RATE / 100
    hug_debt_rate = 0.055  # 5.5%
    
    # 기본 공식: ((소득 × 40%) - (부채 × 5.5%)) ÷ 금리
    numerator = (total_income_won * 0.4) - (total_debt_won * hug_debt_rate)
    hug_raw = max(0, numerator / rate_decimal)
    hug_amount = min(JEONSE_LIMITS['HUG'], hug_raw)
    
    # 보증금/KB시세 80% 제한 적용
    if collateral80_percent < float('inf'):
        collateral_limit = max(0, collateral80_percent - priority_debt_won)
        hug_amount = min(hug_amount, collateral_limit)
    
    # 서울/경기권 최대보증금 7억 제한 (HUG는 실제로는 제한 없을 수도 있음)
    # 문서에 따르면 7억 제한 있음
    
    # 1주택자 최대대출한도 2억 제한
    if is_one_house:
        hug_amount = min(hug_amount, ONE_HOUSE_LIMIT)
    
    # 최대한도 재적용
    hug_amount = min(hug_amount, JEONSE_LIMITS['HUG'])
    hug_amount = max(0, hug_amount)
    
    return {
        'provider': 'HUG',
        'amount': round(hug_amount, 2),
        'cap': JEONSE_LIMITS['HUG'],
        'formula': f'((소득 × 40%) - (부채 × 5.5%)) ÷ 금리({DEFAULT_HUG_SGI_RATE}%)'
    }


def _calc_jeonse_sgi(
    total_income_won: float,
    total_debt_won: float,
    collateral80_percent: float,
    priority_debt_won: float,
    is_one_house: bool
) -> Dict[str, Any]:
    """SGI 전세대출 한도 계산"""
    rate_decimal = DEFAULT_HUG_SGI_RATE / 100
    sgi_debt_rate = 0.055  # 5.5%
    
    # 기본 공식: ((소득 × 40%) - (부채 × 5.5%)) ÷ 금리
    numerator = (total_income_won * 0.4) - (total_debt_won * sgi_debt_rate)
    sgi_raw = max(0, numerator / rate_decimal)
    sgi_amount = min(JEONSE_LIMITS['SGI'], sgi_raw)
    
    # 보증금/KB시세 80% 제한 적용
    if collateral80_percent < float('inf'):
        collateral_limit = max(0, collateral80_percent - priority_debt_won)
        sgi_amount = min(sgi_amount, collateral_limit)
    
    # SGI는 서울/경기권 최대보증금 제한 없음
    
    # 1주택자 최대대출한도 2억 제한
    if is_one_house:
        sgi_amount = min(sgi_amount, ONE_HOUSE_LIMIT)
    
    # 최대한도 재적용
    sgi_amount = min(sgi_amount, JEONSE_LIMITS['SGI'])
    sgi_amount = max(0, sgi_amount)
    
    return {
        'provider': 'SGI',
        'amount': round(sgi_amount, 2),
        'cap': JEONSE_LIMITS['SGI'],
        'formula': f'((소득 × 40%) - (부채 × 5.5%)) ÷ 금리({DEFAULT_HUG_SGI_RATE}%)'
    }


def _is_seoul_or_gyeonggi(region_si: str) -> bool:
    """서울/경기권 판단"""
    if not region_si:
        return False
    normalized = region_si.strip()
    return normalized == '서울특별시' or normalized == '경기도'


def calc_mortgage(
    principal: float,
    annual_rate: float,
    years: int,
    repayment_type: str
) -> Dict[str, Any]:
    """
    주담대(담보대출) 계산
    
    Args:
        principal: 대출원금 (원)
        annual_rate: 연 이자율 (%)
        years: 대출기간 (년)
        repayment_type: 상환방식
    
    Returns:
        계산 결과 딕셔너리
    """
    # TODO: 실제 주담대 계산 로직 구현
    # 현재는 기본 계산 로직으로 대체
    return _calc_basic(principal, annual_rate, years, repayment_type)


def calc_credit(
    principal: float,
    annual_rate: float,
    years: int,
    repayment_type: str
) -> Dict[str, Any]:
    """
    신용대출 계산
    
    Args:
        principal: 대출원금 (원)
        annual_rate: 연 이자율 (%)
        years: 대출기간 (년)
        repayment_type: 상환방식
    
    Returns:
        계산 결과 딕셔너리
    """
    # TODO: 실제 신용대출 계산 로직 구현
    # 현재는 기본 계산 로직으로 대체
    return _calc_basic(principal, annual_rate, years, repayment_type)


def _calc_basic(
    principal: float,
    annual_rate: float,
    years: int,
    repayment_type: str
) -> Dict[str, Any]:
    """
    기본 대출 계산 로직 (원리금균등/원금균등)
    
    Args:
        principal: 대출원금 (원)
        annual_rate: 연 이자율 (%)
        years: 대출기간 (년)
        repayment_type: 상환방식 ('amortized', 'principal')
    
    Returns:
        계산 결과 딕셔너리
    """
    monthly_rate = annual_rate / 100 / 12  # 월 이자율
    total_months = years * 12
    
    if repayment_type == 'amortized':
        # 원리금균등 상환
        if monthly_rate == 0:
            monthly_payment = principal / total_months
        else:
            monthly_payment = principal * (
                monthly_rate * (1 + monthly_rate) ** total_months
            ) / ((1 + monthly_rate) ** total_months - 1)
        
        # 상환 스케줄 생성
        schedule = []
        remaining = principal
        
        for month in range(1, total_months + 1):
            interest_payment = remaining * monthly_rate
            principal_payment = monthly_payment - interest_payment
            remaining -= principal_payment
            
            schedule.append({
                'month': month,
                'principal_payment': round(principal_payment, 2),
                'interest_payment': round(interest_payment, 2),
                'remaining_principal': round(max(0, remaining), 2)
            })
        
        total_payment = monthly_payment * total_months
        total_interest = total_payment - principal
        
    elif repayment_type == 'principal':
        # 원금균등 상환
        monthly_principal = principal / total_months
        schedule = []
        remaining = principal
        total_payment = 0
        
        for month in range(1, total_months + 1):
            interest_payment = remaining * monthly_rate
            monthly_payment = monthly_principal + interest_payment
            remaining -= monthly_principal
            total_payment += monthly_payment
            
            schedule.append({
                'month': month,
                'principal_payment': round(monthly_principal, 2),
                'interest_payment': round(interest_payment, 2),
                'remaining_principal': round(max(0, remaining), 2)
            })
        
        # 첫 달 납입금을 월 납입금으로 표시 (원금균등은 매월 달라짐)
        monthly_payment = schedule[0]['principal_payment'] + schedule[0]['interest_payment']
        total_interest = total_payment - principal
        
    else:
        raise ValueError(f"지원하지 않는 상환방식: {repayment_type}")
    
    return {
        'monthly_payment': round(monthly_payment, 2),
        'total_interest': round(total_interest, 2),
        'total_payment': round(total_payment, 2),
        'schedule': schedule
    }






