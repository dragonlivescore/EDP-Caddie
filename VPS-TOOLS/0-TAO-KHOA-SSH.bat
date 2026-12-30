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
    echo [LOI] Khong tim thay Node.js tren may. Hay cai Node.js 22 LTS truoc.
    pause
    exit /b 1
  )
)

title EDP Caddie - 0. Tao khoa SSH cho VPS
echo =======================================================================
echo   EDP CADDIE - BUOC 0: TAO KHOA SSH (ED25519) CHO VPS
echo =======================================================================
echo.

"%NODE_EXE%" scripts/vps/ops-cli.mjs ssh-key %*
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if "%EXIT_CODE%"=="0" (
  echo [THANH CONG] Khoa SSH da san sang. Chi can dan vao trang thue VPS!
) else (
  echo [THAT BAI] Ma loi: %EXIT_CODE%
)
echo.
pause
exit /b %EXIT_CODE%
