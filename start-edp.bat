@echo off
chcp 65001 >nul
setlocal
set "PORTABLE_NODE=%~dp0node-v26.13.1-win-x64"
set "PATH=%PORTABLE_NODE%;%PATH%"
cd /d "%~dp0"

echo ==================================================
echo   EDP CADDIE - KHOI CHAY LOCALHOST (PORTABLE NODE)
echo ==================================================
node -v
if not exist "node_modules" (
  echo Dang cai dat thu vien lan dau...
  call "%PORTABLE_NODE%\npm.cmd" install
)
echo Dang mo server tai http://localhost:3000 ...
call "%PORTABLE_NODE%\npm.cmd" run dev
pause
