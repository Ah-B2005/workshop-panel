# One-command gate after every code edit: tsc, lint, build, all suites in 3 time zones, hygiene.
# Usage (project root or anywhere): powershell -NoProfile -ExecutionPolicy Bypass -File .\tests-suite\verify-all.ps1
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$steps = @(
  @{ Name = 'tsc';     Run = { npx.cmd tsc --noEmit } },
  @{ Name = 'lint';    Run = { npm.cmd run lint } },
  @{ Name = 'build';   Run = { npm.cmd run build } },
  @{ Name = 'suites';  Run = { powershell -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\run-all.ps1" } },
  @{ Name = 'hygiene'; Run = { node "$PSScriptRoot\verify-hygiene.mjs" } }
)

foreach ($step in $steps) {
  Write-Host "== $($step.Name)"
  & $step.Run
  if ($LASTEXITCODE -ne 0) {
    Write-Host "VERIFY FAIL at $($step.Name) (exit $LASTEXITCODE)"
    exit 1
  }
}
Write-Host 'VERIFY PASS: tsc, lint, build, suites (3 zones), hygiene'
