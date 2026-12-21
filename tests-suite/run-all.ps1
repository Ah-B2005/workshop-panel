[Console]::OutputEncoding = [Text.Encoding]::UTF8
$s = $PSScriptRoot
$register = 'file:///' + ($s -replace '\\', '/') + '/register.mjs'
$suites = @('check-audit', 'check-batch5c', 'check-batch5b', 'check-batch5', 'check-batch3', 'check-batch2', 'check-batch1', 'check-sprint55', 'check-sprint5', 'check-calendar', 'check-sales', 'check-seed-clock')
# Batch 4 suites are picked up by name: check-b4-*.mts
$suites += @(Get-ChildItem $s -Filter 'check-b4-*.mts' | Sort-Object Name | ForEach-Object { $_.BaseName })
$grand = 0
$failed = @()
foreach ($tz in 'Asia/Tehran', 'America/Los_Angeles', 'UTC') {
  $env:TZ = $tz
  $line = "$tz :"
  foreach ($suite in $suites) {
    $out = & node --no-warnings --import $register "$s\$suite.mts" 2>&1 | Out-String
    $ok = ([regex]::Matches($out, '(?m)^ok  ')).Count
    if ($LASTEXITCODE -ne 0) {
      $failed += "$tz $suite"
      $line += " $suite=FAIL"
      $tail = ($out -split "`n" | Where-Object { $_ -match 'Error|assert|at file' } | Select-Object -First 6) -join "`n"
      Write-Output "---- $tz $suite`n$tail"
    } else {
      $line += " $suite=$ok"
      $grand += $ok
    }
  }
  Write-Output $line
}
Write-Output "TOTAL ok checks across 3 zones: $grand"
if ($failed.Count -gt 0) { Write-Output ("FAILED: " + ($failed -join ', ')); exit 1 }
