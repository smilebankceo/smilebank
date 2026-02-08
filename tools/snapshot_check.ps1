Param(
  [string]$CaseId
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $root
$casesPath = Join-Path (Join-Path $repo "tests") "test_cases.json"

if (-not (Test-Path $casesPath)) {
  Write-Error "test_cases.json not found: $casesPath"
  exit 1
}

try {
  $json = Get-Content $casesPath -Raw | ConvertFrom-Json
} catch {
  Write-Error "Failed to parse JSON: $_"
  exit 1
}

function Test-Case($case) {
  $id = $case.id
  $ok = $true
  if (-not $id) { $ok = $false }
  if (-not ($case.profile)) { $ok = $false }
  # at least one of assets/liabilities/jeonse/insurance present
  if (-not ($case.assets -or $case.liabilities -or $case.jeonse -or $case.insurance)) { $ok = $false }
  if (-not ($case.expected)) { $ok = $false }
  if ($ok) {
    Write-Host "[OK] $id  (required fields present)"
  } else {
    Write-Host "[FAIL] $id  (missing required structures)"
  }
}

if ($CaseId) {
  $sel = $json | Where-Object { $_.id -eq $CaseId }
  if (-not $sel) { Write-Error "Case not found: $CaseId"; exit 1 }
  Test-Case $sel
} else {
  foreach ($c in $json) { Test-Case $c }
}
