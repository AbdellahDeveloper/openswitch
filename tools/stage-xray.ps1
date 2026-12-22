$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
$ProgressPreference='SilentlyContinue'
$source = 'https://github.com/XTLS/Xray-core/releases/download/v26.3.27/Xray-windows-64.zip'
$archive = Join-Path $PWD '.local\xray.zip'
$destination = Join-Path $PWD 'src-tauri\tools'
[IO.Directory]::CreateDirectory($destination) | Out-Null
[IO.Directory]::CreateDirectory((Split-Path $archive)) | Out-Null
if (!(Test-Path -LiteralPath $archive)) { Invoke-WebRequest -Uri $source -OutFile $archive -TimeoutSec 180 }
if ((Get-FileHash -LiteralPath $archive).Hash -ne 'D004C39288CE9ADA487C6F398C7C545F7D749E44BDFDD59DBC9F865AFBA4E1AD') {throw 'Unexpected Xray archive'}
$zip=[IO.Compression.ZipFile]::OpenRead($archive)
try{
    foreach ($pair in @(
        @{Name='xray.exe'; Hash='15c2d007954ac53ba69b80ec91242786b3c0b71d52649165b4ca1d5cc96ef8f1'},
        @{Name='LICENSE'; Hash='1f256ecad192880510e84ad60474eab7589218784b9a50bc7ceee34c2b91f1d5'}
    )){
        $dest=Join-Path $destination $pair.Name
        [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($pair.Name),$dest,$true)
        if ((Get-FileHash -LiteralPath $dest).Hash -ne $pair.Hash) {throw 'Unexpected Xray contents'}
    }
}finally{$zip.Dispose()}
Write-Output "Verified Xray Core v26.3.27 (Windows x64)"
