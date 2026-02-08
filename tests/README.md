# Tests – 샘플 케이스

- 위치: `tests/test_cases.json`
- 구성: 각 케이스는 입력(input)과 기대 출력(expected)을 포함
- 목적: 계산 일관성 점검(담보/LTV·DTI·DSR, 전세 HF·HUG·SGI, 보장지수)

## 필드 개요
- profile: 직군/소득/주택수/거주지
- assets: 부동산(시세/규제), 금융자산
- liabilities: 대출(용도/잔액/금리/만기)
- insurance: 담보 요약
- expected: KPI/한도/경보/리포트 하이라이트

## 사용
- 수동 점검: 케이스별 expected와 비교
- 자동화 계획: 차후 계산 엔진 연결 시 스냅샷 테스트로 전환
