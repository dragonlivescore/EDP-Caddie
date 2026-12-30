@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0.."

set "NODE_EXE=node"
where node >nul 2>&1
if errorlevel 1 (
  if exist "%CD%\node-v26.13.1-win-x64\node.exe" (
    set "NODE_EXE=%CD%\node-v26.13.1-win-x64\node.exe"
  ) else (
    echo [LOI] Khong tim thay Node.js tren may.
    pause
    exit /b 1
  )
)

title EDP Caddie - 1. Build standalone & Dong goi VPS
echo =======================================================================
echo   EDP CADDIE - BUOC 1: BUILD STANDALONE & DONG GOI RELEASE VPS
echo =======================================================================
echo.

"%NODE_EXE%" scripts/vps/ops-cli.mjs build-pack %*
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if "%EXIT_CODE%"=="0" (
  echo [THANH CONG] Da tao goi dist-vps\edp-caddie-release.tar.gz san sang!
) else (
  echo [THAT BAI] Build/Dong goi loi (ma %EXIT_CODE%). Xem chi tiet phia tren.
)
echo.
pause
exit /b %EXIT_CODE%
