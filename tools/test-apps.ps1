# Opens two temporary profiles per selected application. No existing profile is selected.
param(
    [string] $Chrome,
    [string] $Claude,
    [string] $Codex,
    [string] $ZCode,
    [string] $Antigravity,
    [string] $KimiCode
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
if (!$PSBoundParameters.Count) { throw 'Specify at least one executable path. Use discover to select a detected installation.' }
$env:TEMP="$PWD\.local\tmp"
$env:TMP=$env:TEMP
$env:CARGO_HOME="$PWD\.local\cargo"
$env:CARGO_TARGET_DIR="$PWD\.local\target"
$env:RUST_TEST_THREADS='1'
if (Test-Path "C:\msys64\ucrt64\bin\gcc.exe") {
    $env:RUSTUP_TOOLCHAIN='stable-x86_64-pc-windows-gnu'
    $env:PATH="C:\msys64\ucrt64\bin;$env:PATH"
}
$selected=@{}
foreach ($name in 'Chrome','Claude','Codex','ZCode','Antigravity','KimiCode') {
    $value=$PSBoundParameters[$name]
    if ($value -and $value -ne 'discover') { $value=(Resolve-Path -LiteralPath $value).Path }
    $selected['OPENSWITCH_TEST_'+$name.ToUpperInvariant()]=$value
}
function Set-AppTestVariable([string]$Name,$Value) {
    if ($null -eq $Value) { Remove-Item -LiteralPath "Env:$Name" -ErrorAction SilentlyContinue }
    else { [Environment]::SetEnvironmentVariable($Name,$Value) }
}
$previous=@{}
try {
    foreach ($key in $selected.Keys) {
        $previous[$key]=[Environment]::GetEnvironmentVariable($key)
        Set-AppTestVariable $key $selected[$key]
    }
    $flags=@('test','--manifest-path','src-tauri/Cargo.toml','--locked','-j1','--no-fail-fast','--test','adapters')
    if ($Chrome) { $flags+=@('--test','chrome') }
    & cargo @flags -- --ignored --nocapture
    if ($LASTEXITCODE -ne 0) { throw 'Live checks failed' }
} finally {
    foreach ($key in $previous.Keys) { Set-AppTestVariable $key $previous[$key] }
}
