# Node Proxy Test Script
# Run: .\test_node_proxy.ps1

Write-Host "=== Node Proxy Test ===" -ForegroundColor Green
Write-Host ""

# Test 1: Calculate API through Node Proxy
Write-Host "[Test 1] Calculate API via Node Proxy" -ForegroundColor Yellow
$calcBody = @{
    product_type = "mortgage"
    principal = 500000000
    annual_rate = 3.5
    years = 30
    repayment_type = "amortized"
} | ConvertTo-Json

try {
    $response = Invoke-WebRequest -Uri http://localhost:4000/api/loan/calculate -Method POST -Headers @{"Content-Type"="application/json"} -Body $calcBody -UseBasicParsing
    Write-Host "SUCCESS: $($response.StatusCode)" -ForegroundColor Green
    $result = $response.Content | ConvertFrom-Json
    Write-Host "Monthly Payment: $([math]::Round($result.monthly_payment, 0)) KRW" -ForegroundColor Cyan
    Write-Host "Total Interest: $([math]::Round($result.total_interest, 0)) KRW" -ForegroundColor Cyan
} catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.ErrorDetails.Message) {
        Write-Host $_.ErrorDetails.Message -ForegroundColor Red
    }
}
Write-Host ""

# Test 2: Chat API through Node Proxy
Write-Host "[Test 2] Chat API via Node Proxy" -ForegroundColor Yellow
$chatBody = @{
    messages = @(
        @{
            role = "user"
            content = "Hello, I want loan consultation."
        }
    )
    calc_params = $null
} | ConvertTo-Json -Depth 10

try {
    $response = Invoke-WebRequest -Uri http://localhost:4000/api/loan/chat -Method POST -Headers @{"Content-Type"="application/json"} -Body $chatBody -UseBasicParsing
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

Write-Host "=== Node Proxy Test Complete ===" -ForegroundColor Green




























