$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$frontendDir = Join-Path $repoRoot 'frontend'
$nextCommand = Join-Path $frontendDir 'node_modules/.bin/next.cmd'

if (-not (Test-Path -LiteralPath $nextCommand)) {
  throw 'Frontend dependencies are missing. Install them before starting the test frontend.'
}

$names = @(
  'NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_RAZORPAY_KEY_ID',
  'NEXT_PUBLIC_GOOGLE_MAPS_API_KEY', 'NEXT_PUBLIC_AWS_S3_PUBLIC_BASE_URL',
  'NEXT_PUBLIC_PAYMENT_TEST_MODE', 'PORT'
)
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
$pushedLocation = $false

try {
  $env:NEXT_PUBLIC_API_URL = 'http://localhost:5001/api'
  $env:NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_local_mock'
  $env:NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = ''
  $env:NEXT_PUBLIC_AWS_S3_PUBLIC_BASE_URL = ''
  $env:NEXT_PUBLIC_PAYMENT_TEST_MODE = 'true'
  $env:PORT = '3003'
  Push-Location $frontendDir
  $pushedLocation = $true
  & $nextCommand dev -p 3003
} finally {
  if ($pushedLocation) { Pop-Location }
  foreach ($name in $names) {
    if ($null -eq $previous[$name]) {
      [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    } else {
      [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
    }
  }
}
