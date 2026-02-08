# Python API Test Script
# Run: .\test_api.ps1

Write-Host "=== Python FastAPI Test Start ===" -ForegroundColor Green
Write-Host ""

# Test 1: Health Check
Write-Host "[Test 1] Health Check" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri http://localhost:8000/health -Method GET -UseBasicParsing
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    $response.Content | ConvertFrom-Json | ConvertTo-Json
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 2: Calculate API - Mortgage
Write-Host "[Test 2] Calculate API - Mortgage" -ForegroundColor Yellow
$calcBody = @{
    product_type = "mortgage"
    principal = 500000000
    annual_rate = 3.5
    years = 30
    repayment_type = "amortized"
} | ConvertTo-Json

try {
    $response = Invoke-WebRequest -Uri http://localhost:8000/api/loan/calculate -Method POST -Headers @{"Content-Type"="application/json"} -Body $calcBody -UseBasicParsing
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    $result = $response.Content | ConvertFrom-Json
    Write-Host "Monthly Payment: $([math]::Round($result.monthly_payment, 0)) KRW" -ForegroundColor Cyan
    Write-Host "Total Interest: $([math]::Round($result.total_interest, 0)) KRW" -ForegroundColor Cyan
    Write-Host "Total Payment: $([math]::Round($result.total_payment, 0)) KRW" -ForegroundColor Cyan
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.ErrorDetails.Message) {
        Write-Host $_.ErrorDetails.Message -ForegroundColor Red
    }
}
Write-Host ""

# Test 3: Calculate API - Jeonse
Write-Host "[Test 3] Calculate API - Jeonse" -ForegroundColor Yellow
$jeonseBody = @{
    product_type = "jeonse"
    principal = 400000000
    annual_rate = 3.5
    years = 30
    repayment_type = "amortized"
} | ConvertTo-Json

try {
    $response = Invoke-WebRequest -Uri http://localhost:8000/api/loan/calculate -Method POST -Headers @{"Content-Type"="application/json"} -Body $jeonseBody -UseBasicParsing
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    $result = $response.Content | ConvertFrom-Json
    Write-Host "Monthly Payment: $([math]::Round($result.monthly_payment, 0)) KRW" -ForegroundColor Cyan
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 4: ChatGPT Chat API (No Calculation)
Write-Host "[Test 4] ChatGPT Chat API (No Calculation)" -ForegroundColor Yellow
$chatBody1 = @{
    messages = @(
        @{
            role = "user"
            content = "Hello, I want loan consultation."
        }
    )
    calc_params = $null
} | ConvertTo-Json -Depth 10

try {
    $response = Invoke-WebRequest -Uri http://localhost:8000/api/loan/chat -Method POST -Headers @{"Content-Type"="application/json"} -Body $chatBody1 -UseBasicParsing
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    $result = $response.Content | ConvertFrom-Json
    $answerPreview = if ($result.answer.Length -gt 100) { $result.answer.Substring(0, 100) + "..." } else { $result.answer }
    Write-Host "Answer: $answerPreview" -ForegroundColor Cyan
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.ErrorDetails.Message) {
        Write-Host $_.ErrorDetails.Message -ForegroundColor Red
    }
}
Write-Host ""

# Test 5: ChatGPT Chat API (With Calculation)
Write-Host "[Test 5] ChatGPT Chat API (With Calculation)" -ForegroundColor Yellow
$chatBody2 = @{
    messages = @(
        @{
            role = "user"
            content = "Jeonse 400M, rate 3.5%, 30 years, how much monthly?"
        }
    )
    calc_params = @{
        product_type = "jeonse"
        principal = 400000000
        annual_rate = 3.5
        years = 30
        repayment_type = "amortized"
    }
} | ConvertTo-Json -Depth 10

try {
    $response = Invoke-WebRequest -Uri http://localhost:8000/api/loan/chat -Method POST -Headers @{"Content-Type"="application/json"} -Body $chatBody2 -UseBasicParsing
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    $result = $response.Content | ConvertFrom-Json
    $answerPreview = if ($result.answer.Length -gt 150) { $result.answer.Substring(0, 150) + "..." } else { $result.answer }
    Write-Host "Answer: $answerPreview" -ForegroundColor Cyan
    if ($result.calculation) {
        Write-Host "Calculation included: Monthly $([math]::Round($result.calculation.monthly_payment, 0)) KRW" -ForegroundColor Cyan
    }
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.ErrorDetails.Message) {
        Write-Host $_.ErrorDetails.Message -ForegroundColor Red
    }
}
Write-Host ""

# Test 6: Node Proxy Test (Node server must be running)
Write-Host "[Test 6] Node Proxy Test" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri http://localhost:4000/api/loan/calculate -Method POST -Headers @{"Content-Type"="application/json"} -Body $calcBody -TimeoutSec 5 -UseBasicParsing
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    $result = $response.Content | ConvertFrom-Json
    Write-Host "Node proxy calculation successful!" -ForegroundColor Cyan
} catch {
    Write-Host "WARNING: Node server not running or connection failed (this is OK)" -ForegroundColor Yellow
    Write-Host "  To run Node server: cd ..\server && node index.js" -ForegroundColor Gray
}
Write-Host ""

Write-Host "=== Test Complete ===" -ForegroundColor Green
