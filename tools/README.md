# Tools – 스냅샷 검증 CLI

## snapshot_check.ps1
- 목적: `tests/test_cases.json` 구조 점검 및 케이스 선택 실행(간이)
- 한계: 계산 엔진 미연결 상태에서는 구조/필수필드만 점검

### 사용법(Windows PowerShell)
```
# 프로젝트 루트에서 실행
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\snapshot_check.ps1

# 특정 케이스만
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\snapshot_check.ps1 -CaseId TC08-jeonse-sgi-onehome-2eok
```

### 출력 예시
```
[OK] TC01-mortgage-reg-onehome  (required fields present)
[OK] TC02-mortgage-nonreg-onehome  (required fields present)
...
```

## check_cases.js (Node)
- 목적: 간이 규칙으로 expected vs actual 비교 후 PASS/FAIL 출력
- 필요: Node.js 18+

### 사용법
```
node .\tools\check_cases.js
```

### 출력 예시
```
[PASS] TC01-mortgage-reg-onehome
[PASS] TC02-mortgage-nonreg-onehome
[FAIL] TC03-small-complex-exception
  - exception_applied: expected true got undefined
...
```
