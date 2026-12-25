param([Parameter(Mandatory)][string]$TargetDirectory)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$version = (Get-Content src-tauri\tauri.conf.json -Raw | ConvertFrom-Json).version
$name = "OpenSwitch_$($version)_x64-setup.exe"
$source = Join-Path $TargetDirectory "release\bundle\nsis\$name"
$installer = Get-Item -LiteralPath $source
if ($installer.Length -lt 1MB) { throw 'Unexpected installer size' }
$app = Get-Item -LiteralPath (Join-Path $TargetDirectory 'release\openswitch.exe')
if ($app.VersionInfo.ProductVersion -ne $version) { throw 'Unexpected packaged application version' }
$output = Join-Path $PWD 'release'
[IO.Directory]::CreateDirectory($output) | Out-Null
$file = Join-Path $output $name
Copy-Item -LiteralPath $source -Destination $file
$hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $hash) { throw 'Installer copy failed' }
[IO.File]::WriteAllText("$file.sha256", "$hash  $name" + [Environment]::NewLine, [Text.Encoding]::ASCII)
Write-Output "Installer  $file"
Write-Output "SHA-256    $hash"
