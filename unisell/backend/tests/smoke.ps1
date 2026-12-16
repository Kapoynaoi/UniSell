# UniSell PHP API smoke test (Week 12).
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File backend/tests/smoke.ps1
#   powershell -ExecutionPolicy Bypass -File backend/tests/smoke.ps1 -BaseUrl http://192.168.1.20:3001
#
# Requires the PHP server and MySQL database to be running, and the seeded
# demo accounts (mika.santos@dorsu.edu.ph / jun.reyes@dorsu.edu.ph, password
# unisell123). The script creates one listing, reserves it, accepts it, marks
# it sold, reviews it, checks the Observer notifications, and deletes it again.

param(
    [string]$BaseUrl = 'http://127.0.0.1:3001',
    [string]$ApiKey = 'unisell-demo-key'
)

$ErrorActionPreference = 'Stop'
$script:Passed = 0
$script:Failed = 0

function Assert-True {
    param([bool]$Condition, [string]$Message)
    if ($Condition) {
        $script:Passed++
        Write-Host "  PASS  $Message" -ForegroundColor Green
    } else {
        $script:Failed++
        Write-Host "  FAIL  $Message" -ForegroundColor Red
    }
}

function Invoke-Api {
    param(
        [string]$Method,
        [string]$Path,
        [hashtable]$Headers = @{},
        [object]$Body = $null
    )

    $uri = "$BaseUrl$Path"
    $requestParams = @{
        Uri = $uri
        Method = $Method
        Headers = $Headers
        UseBasicParsing = $true
        TimeoutSec = 15
    }

    if ($Body -ne $null) {
        $requestParams.ContentType = 'application/json'
        $requestParams.Body = ($Body | ConvertTo-Json -Depth 8)
    }

    return Invoke-WebRequest @requestParams
}

function Login {
    param([string]$Email)
    $response = Invoke-Api -Method Post -Path '/auth/login' -Headers @{ 'X-API-Key' = $ApiKey } -Body @{
        email = $Email
        password = 'unisell123'
    }
    return ($response.Content | ConvertFrom-Json)
}

Write-Host "UniSell API smoke test -> $BaseUrl" -ForegroundColor Cyan

# 1. Health and API-key rejection -------------------------------------------
$health = Invoke-Api -Method Get -Path '/health' -Headers @{ 'X-API-Key' = $ApiKey }
Assert-True ($health.StatusCode -eq 200) 'GET /health returns 200'

try {
    $null = Invoke-Api -Method Get -Path '/listings'
    Assert-True $false 'GET /listings without X-API-Key is rejected'
} catch {
    $status = [int]$_.Exception.Response.StatusCode
    Assert-True ($status -eq 401) "GET /listings without X-API-Key returns 401 (got $status)"
}

# 2. Login -------------------------------------------------------------------
$seller = Login 'mika.santos@dorsu.edu.ph'
$buyer = Login 'jun.reyes@dorsu.edu.ph'
Assert-True ($seller.token.Length -gt 20) 'Seller login returns a token'
Assert-True ($buyer.token.Length -gt 20) 'Buyer login returns a token'

$sellerHeaders = @{ 'X-API-Key' = $ApiKey; 'Authorization' = "Bearer $($seller.token)" }
$buyerHeaders = @{ 'X-API-Key' = $ApiKey; 'Authorization' = "Bearer $($buyer.token)" }

# 3. Create listing ----------------------------------------------------------
$title = 'Smoke test listing ' + (Get-Date -Format 'yyyyMMdd-HHmmss')
$create = Invoke-Api -Method Post -Path '/listings' -Headers $sellerHeaders -Body @{
    title = $title
    description = 'Created by backend/tests/smoke.ps1 to verify the PHP CRUD flow.'
    price = 123.45
    category = 'Others'
    condition = 'Used'
    meetupSpot = 'Main Library Lobby'
}
$listing = $create.Content | ConvertFrom-Json
Assert-True ($create.StatusCode -eq 201) 'POST /listings returns 201'
Assert-True ($listing.sellerName -eq $seller.user.name) 'Listing seller comes from the token, not the body'

try {
    $null = Invoke-Api -Method Post -Path '/listings' -Headers @{ 'X-API-Key' = $ApiKey } -Body @{
        title = 'Unauthorized'
        description = 'This should never be created.'
        price = 1
        category = 'Others'
        condition = 'Used'
        meetupSpot = 'Nowhere'
    }
    Assert-True $false 'POST /listings without a token is rejected'
} catch {
    $status = [int]$_.Exception.Response.StatusCode
    Assert-True ($status -eq 401) "POST /listings without a token returns 401 (got $status)"
}

# 4. Reserve and accept ------------------------------------------------------
$reserve = Invoke-Api -Method Post -Path '/reservations' -Headers $buyerHeaders -Body @{
    listingId = $listing.id
    meetupSpot = 'Student Center'
    meetupAt = (Get-Date).AddDays(2).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
    note = 'Smoke test reserve'
}
$reservation = $reserve.Content | ConvertFrom-Json
Assert-True ($reserve.StatusCode -eq 201) 'POST /reservations returns 201'
Assert-True ($reservation.status -eq 'pending') 'New reservation starts pending'

$accept = Invoke-Api -Method Patch -Path "/reservations/$($reservation.id)" -Headers $sellerHeaders -Body @{ status = 'accepted' }
$accepted = $accept.Content | ConvertFrom-Json
Assert-True ($accepted.status -eq 'accepted') 'Seller can accept the request'

$afterAccept = (Invoke-Api -Method Get -Path "/listings/$($listing.id)" -Headers $sellerHeaders).Content | ConvertFrom-Json
Assert-True ($afterAccept.status -eq 'reserved') 'Accepting reserves the listing'

# 5. Observer notification ---------------------------------------------------
$buyerNotifications = (Invoke-Api -Method Get -Path "/notifications?userId=$($buyer.user.id)" -Headers $buyerHeaders).Content | ConvertFrom-Json
$acceptedNotice = @($buyerNotifications | Where-Object { $_.title -match 'accepted' })
Assert-True ($acceptedNotice.Count -ge 1) 'Observer wrote an accepted notification for the buyer'

# 6. Sold + review -----------------------------------------------------------
$sold = (Invoke-Api -Method Post -Path "/listings/$($listing.id)/sold" -Headers $sellerHeaders).Content | ConvertFrom-Json
Assert-True ($sold.status -eq 'sold') 'POST /listings/{id}/sold marks the listing sold'

$review = Invoke-Api -Method Post -Path '/reviews' -Headers $buyerHeaders -Body @{
    listingId = $listing.id
    reservationId = $reservation.id
    rating = 5
    tags = @('On time', 'Friendly')
    comment = 'Smoke test review.'
}
$createdReview = $review.Content | ConvertFrom-Json
Assert-True ($review.StatusCode -eq 201) 'POST /reviews returns 201'
Assert-True ($createdReview.revieweeId -eq $seller.user.id) 'Review reviewee is the other party'

$sellerNotifications = (Invoke-Api -Method Get -Path "/notifications?userId=$($seller.user.id)" -Headers $sellerHeaders).Content | ConvertFrom-Json
$reviewNotice = @($sellerNotifications | Where-Object { $_.title -match 'review' })
Assert-True ($reviewNotice.Count -ge 1) 'Observer wrote a review notification for the seller'

# 7. Report + compatibility endpoints ---------------------------------------
$report = (Invoke-Api -Method Get -Path '/reports/listings' -Headers $sellerHeaders).Content | ConvertFrom-Json
Assert-True ($report.totalListings -ge 1) 'Visitor report returns listing totals'

$chat = Invoke-Api -Method Post -Path '/chats' -Headers $buyerHeaders -Body @{ listingId = $listing.id }
$chatBody = $chat.Content | ConvertFrom-Json
$message = Invoke-Api -Method Post -Path '/chatMessages' -Headers $buyerHeaders -Body @{
    chatId = $chatBody.id
    senderId = 9999
    body = 'Compatibility endpoint smoke test.'
}
$messageBody = $message.Content | ConvertFrom-Json
Assert-True ($messageBody.senderId -eq $buyer.user.id) 'POST /chatMessages ignores a spoofed senderId'

$noop = Invoke-Api -Method Post -Path '/notifications' -Headers $buyerHeaders -Body @{
    userId = $buyer.user.id
    title = 'client duplicate'
    detail = 'should be ignored'
    tone = 'teal'
    target = 'none'
}
Assert-True ($noop.StatusCode -eq 204) 'POST /notifications is a duplicate-safe no-op'

# 8. Cleanup ----------------------------------------------------------------
$delete = Invoke-Api -Method Delete -Path "/listings/$($listing.id)" -Headers $sellerHeaders
Assert-True ($delete.StatusCode -eq 204) 'DELETE /listings/{id} cleans up the test listing'

Write-Host ''
Write-Host "Result: $script:Passed passed, $script:Failed failed." -ForegroundColor Cyan
if ($script:Failed -gt 0) {
    exit 1
}
