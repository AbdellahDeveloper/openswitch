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
$app=Start-Process -FilePath "$env:CARGO_TARGET_DIR\debug\openswitch.exe" -ArgumentList --verify-desktop -PassThru -WindowStyle Hidden
if (!$app.WaitForExit(60000)) { $app.Kill(); throw "Webview bridge timeout" }
if ($app.ExitCode -ne 0 -or !(Test-Path "$fixture\desktop.ok")) {throw "Tauri failed to start: $($app.ExitCode)"}
Write-Output "Native WebView IPC and child tree verified"
