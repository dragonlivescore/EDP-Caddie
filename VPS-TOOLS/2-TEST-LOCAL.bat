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

title EDP Caddie - 2. Dien tap Local PostgreSQL
echo =======================================================================
echo   EDP CADDIE - BUOC 2: DIEN TAP LOCAL (POSTGRESQL + WEB STANDALONE)
echo =======================================================================
echo  Luu y: Can co file ".env.vps.local" va PostgreSQL 16 dang bat o may.
echo  Neu da copy DB truoc do va chi muon bat web lai, chay them: --skip-migrate
echo =======================================================================
echo.

"%NODE_EXE%" scripts/vps/ops-cli.mjs local-test %*
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if not "%EXIT_CODE%"=="0" (
  echo [THAT BAI] Ma loi: %EXIT_CODE%. Xem huong dan phia tren.
)
echo.
pause
exit /b %EXIT_CODE%
