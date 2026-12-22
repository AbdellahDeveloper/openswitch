$ErrorActionPreference="Stop"
Set-Location (Split-Path $PSScriptRoot)
$fixture = Join-Path $PWD (".local\smoke-" + [guid]::NewGuid().ToString("N"))
[IO.Directory]::CreateDirectory($fixture) | Out-Null
$env:OPENSWITCH_HOME = $fixture
$env:WEBVIEW2_USER_DATA_FOLDER = "$fixture\webview"
$env:HOME = $fixture
[IO.File]::WriteAllText("$fixture\fixture.enabled","")
$tree=Start-Process -FilePath "$env:CARGO_TARGET_DIR\debug\examples\tree.exe" -PassThru -WindowStyle Hidden
try {
    for ($n=0; $n -lt 100 -and !(Test-Path "$fixture\node-2"); $n++) { Start-Sleep -Milliseconds 100 }
    $ids=Get-Content "$fixture\node-0","$fixture\node-1","$fixture\node-2" | Sort-Object -Unique
    if ($ids.Count -ne 3) {throw "Missing child process"}
} finally {
    [IO.File]::WriteAllText("$fixture\finish","")
    if (!$tree.WaitForExit(5000) -or $tree.ExitCode -ne 0) {throw "Child process failed"}
}
& "$PWD\OpenSwitch.cmd" --verify-desktop
if ($LASTEXITCODE -ne 0) { throw 'Desktop launcher check failed' }
Write-Output 'Native WebView IPC and child tree verified'
