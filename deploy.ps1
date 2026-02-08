# KB 시세 조회 앱 배포 스크립트 (PowerShell)
# 도메인: www.smilebank.ai.kr/kb

Write-Host "🚀 KB 시세 조회 앱 배포 시작..." -ForegroundColor Green
Write-Host "도메인: https://www.smilebank.ai.kr/kb" -ForegroundColor Cyan
Write-Host ""

# Vercel CLI 설치 확인
$vercelInstalled = Get-Command vercel -ErrorAction SilentlyContinue
if (-not $vercelInstalled) {
    Write-Host "⚠️  Vercel CLI가 설치되어 있지 않습니다." -ForegroundColor Yellow
    Write-Host "설치 중..." -ForegroundColor Yellow
    npm install -g vercel
}

# 프로젝트 루트 확인
if (-not (Test-Path "package.json")) {
    Write-Host "❌ package.json을 찾을 수 없습니다. 프로젝트 루트에서 실행해주세요." -ForegroundColor Red
    exit 1
}

# 의존성 설치
Write-Host "📦 의존성 설치 중..." -ForegroundColor Cyan
npm install

# 배포 전 체크
Write-Host ""
Write-Host "✅ 배포 전 체크리스트:" -ForegroundColor Green
Write-Host "  [ ] public/kb/logo.png 존재 확인"
Write-Host "  [ ] public/kb/icon-192.png 존재 확인"
Write-Host "  [ ] public/kb/icon-512.png 존재 확인"
Write-Host "  [ ] upload/data/kb/KB_*.csv 파일 존재 확인"
Write-Host ""

# Vercel 배포
Write-Host "🚀 Vercel에 배포 중..." -ForegroundColor Cyan
vercel --prod

Write-Host ""
Write-Host "✅ 배포 완료!" -ForegroundColor Green
Write-Host "📱 접속 URL: https://www.smilebank.ai.kr/kb" -ForegroundColor Cyan
Write-Host ""
Write-Host "⚠️  도메인 연결이 안 되어 있다면:" -ForegroundColor Yellow
Write-Host "   1. Vercel 대시보드 → Settings → Domains"
Write-Host "   2. 'www.smilebank.ai.kr' 도메인 추가"
Write-Host "   3. DNS 설정 (CNAME 레코드)"
Write-Host ""

