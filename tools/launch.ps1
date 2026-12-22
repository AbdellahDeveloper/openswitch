param([switch]$VerifyDesktop)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$local = Join-Path $root '.local'
$bin = Join-Path $local 'target\debug'
foreach ($file in 'openswitch.exe','WebView2Loader.dll','tools\xray.exe') {
    if (!(Test-Path -LiteralPath (Join-Path $bin $file) -PathType Leaf)) {
        throw "Missing $file. Run .\tools\dev.ps1 setup and .\tools\dev.ps1 build first."
    }
}

$start = [Diagnostics.ProcessStartInfo]::new()
$start.FileName = Join-Path $bin 'openswitch.exe'
$start.WorkingDirectory = $root
$start.UseShellExecute = $false
$start.CreateNoWindow = $true
if ($VerifyDesktop) {
    $local = Join-Path $local ('launch-' + [guid]::NewGuid().ToString('N'))
    $start.Arguments = '--verify-desktop'
}
$paths = @{
    OPENSWITCH_HOME = Join-Path $local 'profiles'
    WEBVIEW2_USER_DATA_FOLDER = Join-Path $local 'webview'
    TEMP = Join-Path $local 'tmp'
    TMP = Join-Path $local 'tmp'
}
foreach ($item in $paths.GetEnumerator()) {
    [IO.Directory]::CreateDirectory($item.Value) | Out-Null
    $start.EnvironmentVariables[$item.Key] = $item.Value
}
$process = [Diagnostics.Process]::Start($start)
try {
    if ($VerifyDesktop) {
        if (!$process.WaitForExit(60000)) {
            $process.Kill()
            throw 'Desktop startup timed out'
        }
        $marker = Join-Path $paths.OPENSWITCH_HOME 'desktop.ok'
        if ($process.ExitCode -ne 0 -or !(Test-Path -LiteralPath $marker)) {
            throw "Desktop bridge failed with exit code $($process.ExitCode)"
        }
        if (!(Get-ChildItem -LiteralPath $paths.WEBVIEW2_USER_DATA_FOLDER | Select-Object -First 1)) {
            throw 'Missing isolated WebView2 data'
        }
        Write-Output 'Desktop launcher, isolated storage and native WebView IPC verified'
    }
} finally {
    $process.Dispose()
}
