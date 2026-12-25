param(
    [string]$TargetDirectory = "$PSScriptRoot\..\.local\target",
    [ValidateRange(1,32)][int]$Jobs = 2
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$env:CARGO_TARGET_DIR = [IO.Path]::GetFullPath($TargetDirectory)
$env:CARGO_BUILD_JOBS = "$Jobs"
$compiler = rustc -vV
if ($compiler -notcontains 'host: x86_64-pc-windows-msvc' -and
    $compiler -notcontains 'host: x86_64-pc-windows-gnu') {
    throw 'Select an x64 Windows Rust toolchain for this installer.'
}
if ($compiler -contains 'host: x86_64-pc-windows-gnu') {
    if (Test-Path 'C:\msys64\ucrt64\bin\gcc.exe') { $env:PATH = "C:\msys64\ucrt64\bin;$env:PATH" }
}
bun install --frozen-lockfile
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
& "$PSScriptRoot\stage-xray.ps1"
bun run tauri build --ci --bundles nsis -- --locked
if ($LASTEXITCODE -ne 0) { throw 'Tauri build failed' }
& "$PSScriptRoot\verify-build.ps1"
& "$PSScriptRoot\stage-installer.ps1" -TargetDirectory $env:CARGO_TARGET_DIR
