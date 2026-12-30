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

title EDP Caddie - 3. Deploy ban moi len VPS
echo =======================================================================
echo   EDP CADDIE - BUOC 3: DAY GOI RELEASE & DEPLOY LEN VPS (~5 GIAY)
echo =======================================================================
echo  Tu dong upload dist-vps\edp-caddie-release.tar.gz len VPS va restart.
echo  (Them --build neu muon tu dong build lai truoc khi upload)
echo =======================================================================
echo.

"%NODE_EXE%" scripts/vps/ops-cli.mjs deploy-vps %*
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if "%EXIT_CODE%"=="0" (
  echo [THANH CONG] Da cap nhat ban moi len VPS!
) else (
  echo [THAT BAI] Ma loi: %EXIT_CODE%. Xem chi tiet phia tren.
)
echo.
pause
exit /b %EXIT_CODE%
