# Simple Node Proxy Test
Write-Host "Testing Node Server..." -ForegroundColor Yellow

# Test 1: Simple GET request to Node server
Write-Host "[Test 1] Node Server Root" -ForegroundColor Cyan
try {
    $response = Invoke-WebRequest -Uri http://localhost:4000/ -UseBasicParsing -TimeoutSec 5
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 2: Health check through Node proxy
Write-Host "[Test 2] Health Check via Node" -ForegroundColor Cyan
try {
    $response = Invoke-WebRequest -Uri http://localhost:4000/api/python/health -UseBasicParsing -TimeoutSec 5
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    Write-Host "Response: $($response.Content)" -ForegroundColor Cyan
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.ErrorDetails.Message) {
        Write-Host "Details: $($_.ErrorDetails.Message)" -ForegroundColor Red
    }
}
Write-Host ""

# Test 3: Calculate API
Write-Host "[Test 3] Calculate API via Node" -ForegroundColor Cyan
$calcBody = @{
    product_type = "mortgage"
    principal = 500000000
    annual_rate = 3.5
    years = 30
    repayment_type = "amortized"
} | ConvertTo-Json

try {
    $response = Invoke-WebRequest -Uri http://localhost:4000/api/loan/calculate -Method POST -Headers @{"Content-Type"="application/json"} -Body $calcBody -UseBasicParsing -TimeoutSec 15
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    $result = $response.Content | ConvertFrom-Json
    Write-Host "Monthly Payment: $([math]::Round($result.monthly_payment, 0)) KRW" -ForegroundColor Cyan
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Status: $($_.Exception.Response.StatusCode.value__)" -ForegroundColor Yellow
    if ($_.ErrorDetails.Message) {
        Write-Host "Details: $($_.ErrorDetails.Message)" -ForegroundColor Red
    }
}




























