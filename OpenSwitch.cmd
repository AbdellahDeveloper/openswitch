@echo off
setlocal
if /i "%~1"=="--verify-desktop" (
    powershell.exe -NoProfile -NonInteractive -File "%~dp0tools\launch.ps1" -VerifyDesktop
    if errorlevel 1 exit /b 1
    exit /b 0
)
powershell.exe -NoProfile -NonInteractive -File "%~dp0tools\launch.ps1"
if errorlevel 1 (
    pause
    exit /b 1
)
