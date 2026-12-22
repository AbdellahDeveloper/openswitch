param([ValidateSet("test","dev","build","setup","check")] [string]$Action = "test")
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot)
foreach ($dir in "tmp","cargo","bun","target","webview") {
    [IO.Directory]::CreateDirectory("$PWD\.local\$dir") | Out-Null
}
$env:TEMP = "$PWD\.local\tmp"
$env:TMP = $env:TEMP
$env:RUST_TEST_THREADS = "1"
$env:CARGO_BUILD_JOBS = "1"
$env:BUN_TMPDIR = $env:TEMP
$env:CARGO_HOME = "$PWD\.local\cargo"
$env:CARGO_TARGET_DIR = "$PWD\.local\target"
$env:BUN_INSTALL_CACHE_DIR = "$PWD\.local\bun"
$env:WEBVIEW2_USER_DATA_FOLDER = "$PWD\.local\webview"
$env:OPENSWITCH_HOME = "$PWD\.local\profiles"
if (Test-Path "C:\msys64\ucrt64\bin\gcc.exe") {
    $env:RUSTUP_TOOLCHAIN = 'stable-x86_64-pc-windows-gnu'
    $env:PATH = "C:\msys64\ucrt64\bin;$env:PATH"
}
function Invoke-CheckedCommand([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with $LASTEXITCODE" }
}
if ($Action -eq "setup") {
    Invoke-CheckedCommand bun @("install","--frozen-lockfile")
    & "$PSScriptRoot\stage-xray.ps1"
    exit
}
if ($Action -eq "dev") {
    Invoke-CheckedCommand bun @("run","tauri","dev","--no-watch")
    exit
}
Invoke-CheckedCommand bun @("run","build")
$manifest = "src-tauri/Cargo.toml"
Invoke-CheckedCommand cargo @("fmt","--manifest-path",$manifest,"--","--check")
Invoke-CheckedCommand cargo @("build","--locked","--manifest-path",$manifest,"-j","1")
& "$PSScriptRoot\verify-build.ps1"
if ($Action -eq "build") { exit }
Invoke-CheckedCommand cargo @("test","--locked","--manifest-path",$manifest,"-j","1")
Invoke-CheckedCommand bun @("test","./tests/unit")
if ($Action -eq "test") {
    Invoke-CheckedCommand cargo @("build","--manifest-path",$manifest,"--example","tree","-j","1")
    Invoke-CheckedCommand bun @("run","e2e")
    & "$PSScriptRoot\smoke.ps1"
}
