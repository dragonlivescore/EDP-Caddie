@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0.."

set "VPS_HOST=180.93.48.82"
set "VPS_PORT=22"
set "VPS_USER=root"
set "VPS_SSH_KEY_PATH=%USERPROFILE%\.ssh\id_ed25519_edp_vps"

if exist ".env.vps.local" (
  for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env.vps.local") do (
    set "K=%%A"
    set "V=%%B"
    if /i "!K!"=="VPS_HOST" if not "!V!"=="" set "VPS_HOST=!V!"
    if /i "!K!"=="VPS_PORT" if not "!V!"=="" set "VPS_PORT=!V!"
    if /i "!K!"=="VPS_USER" if not "!V!"=="" set "VPS_USER=!V!"
    if /i "!K!"=="VPS_SSH_KEY_PATH" if not "!V!"=="" set "VPS_SSH_KEY_PATH=!V!"
  )
)

set "PUB_KEY=%VPS_SSH_KEY_PATH%.pub"

title EDP Caddie - Gan SSH Key len VPS %VPS_HOST%
echo =======================================================================
echo   EDP CADDIE - GAN KHOA SSH LEN VPS %VPS_USER%@%VPS_HOST%:%VPS_PORT%
echo =======================================================================
echo.

if not exist "%PUB_KEY%" (
  echo [!] Chua co khoa SSH tai %PUB_KEY% - dang tao moi...
  node scripts/vps/ops-cli.mjs ssh-key
  if errorlevel 1 (
    echo [LOI] Khong tao duoc khoa SSH.
    pause
    exit /b 1
  )
)

set /p PUB_CONTENT=<"%PUB_KEY%"
if "!PUB_CONTENT!"=="" (
  echo [LOI] Khong doc duoc noi dung file khoa cong khai: %PUB_KEY%
  pause
  exit /b 1
)

echo [1/2] Khi duoc hoi "password:", hay nhap/dan mat khau root roi bam Enter.
echo       (Khi go/dan mat khau se KHONG hien dau * - cu bam Enter!)
echo       Neu hoi "Are you sure you want to continue connecting (yes/no)?", go: yes
echo.

ssh -p %VPS_PORT% -o StrictHostKeyChecking=accept-new -o PubkeyAuthentication=no %VPS_USER%@%VPS_HOST% "umask 077 && mkdir -p ~/.ssh && touch ~/.ssh/authorized_keys && (grep -qxF '!PUB_CONTENT!' ~/.ssh/authorized_keys || echo '!PUB_CONTENT!' >> ~/.ssh/authorized_keys) && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys && echo GAN_KEY_THANH_CONG"

if errorlevel 1 (
  echo.
  echo [THAT BAI] Khong gan duoc SSH key. Kiem tra lai mat khau root / IP / Port.
  pause
  exit /b 1
)

echo.
echo [2/2] Dang kiem tra dang nhap bang SSH key (khong can mat khau)...
ssh -i "%VPS_SSH_KEY_PATH%" -p %VPS_PORT% -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new %VPS_USER%@%VPS_HOST% "echo SSH_KEY_OK && hostname"

if errorlevel 1 (
  echo.
  echo [CANH BAO] Da ghi khoa nhung chua dang nhap tu dong duoc.
  echo Hay chup man hinh cua so nay gui lai cho AI de kiem tra!
  pause
  exit /b 1
)

echo.
echo =======================================================================
echo   [THANH CONG] Da gan SSH key xong! Ban hay nhan "da gan SSH" cho AI.
echo =======================================================================
echo.
pause
exit /b 0
