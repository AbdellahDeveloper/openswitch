$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$manifest = Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json
$tauri = Get-Content -LiteralPath src-tauri\tauri.conf.json -Raw | ConvertFrom-Json
if ($manifest.version -ne $tauri.version) {throw "Mismatched frontend and Tauri versions"}
if ($manifest.packageManager -notlike 'bun@*') {throw "Bun is required"}
if (!(Test-Path -LiteralPath dist\index.html)) {throw "Missing bundled UI"}
$script = Get-Content -LiteralPath dist\index.html -Raw
if ($script -match '(src|href)="https?://') {throw "Unexpected external asset"}
if (!(Test-Path -LiteralPath src-tauri\icons\icon.ico)) {throw "Missing Windows icon"}
Write-Output "Local desktop assets and versions verified"
