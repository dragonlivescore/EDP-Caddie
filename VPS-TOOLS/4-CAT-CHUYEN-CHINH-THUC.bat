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

title EDP Caddie - 4. CAT CHUYEN CHINH THUC (SUPABASE -> VPS)
echo =======================================================================
echo   EDP CADDIE - BUOC 4: CAT CHUYEN CHINH THUC (00:30 - 01:30 SANG)
echo =======================================================================
echo  Chot chan an toan:
echo   - Script se hoi xac nhan go CAT-CHUYEN truoc khi chay.
echo   - Chi bao PASS khi doi soat 100%% khop 44 bang, mat khau & anh.
echo   - Neu lech du 1 dong, script TU DUNG NGAY (khong lam hong Live cu).
echo =======================================================================
echo.

"%NODE_EXE%" scripts/vps/ops-cli.mjs cutover %*
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if "%EXIT_CODE%"=="0" (
  echo [HOAN TAT] Kiem tra huong dan doi route Cloudflare phia tren.
) else (
  echo [DA DUNG AN TOAN] Ma loi: %EXIT_CODE%. Ban Live cu chua bi doi route.
)
echo.
pause
exit /b %EXIT_CODE%
