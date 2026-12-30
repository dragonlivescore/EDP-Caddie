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

title EDP Caddie - 5. ROLLBACK BAN CU TREN VPS
echo =======================================================================
echo   EDP CADDIE - BUOC 5: ROLLBACK KHAN CAP VE BAN TRUOC TREN VPS
echo =======================================================================
echo.

"%NODE_EXE%" scripts/vps/ops-cli.mjs rollback %*
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if "%EXIT_CODE%"=="0" (
  echo [HOAN TAT] Xem ket qua rollback phia tren.
) else (
  echo [THAT BAI] Ma loi: %EXIT_CODE%.
)
echo.
pause
exit /b %EXIT_CODE%
