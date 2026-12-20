@echo off
setlocal
cd /d "%~dp0"

echo ========================================================
echo   EDP Caddie - Tao 12 tai khoan demo tren Supabase Auth
echo ========================================================
echo.

set "NODE_BIN=%~dp0node-v26.13.1-win-x64\node.exe"
if not exist "%NODE_BIN%" (
    set "NODE_BIN=node"
)

powershell -NoProfile -Command "$sec = Read-Host 'Dan khoa sb_secret_... (khong hien tren man hinh) roi bam Enter' -AsSecureString; $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec); try { $key = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }; if (-not $key) { Write-Host 'Chua nhap key. Dung lai.' -ForegroundColor Red; exit 1 }; $envPath = Join-Path (Get-Location) '.env.local'; if (Test-Path $envPath) { $lines = Get-Content $envPath } else { $lines = @('NEXT_PUBLIC_SUPABASE_URL=https://kksscrjcujyuhkcjjosb.supabase.co') }; $found = $false; $out = @(); foreach ($l in $lines) { if ($l -match '^SUPABASE_SERVICE_ROLE_KEY=') { $out += ('SUPABASE_SERVICE_ROLE_KEY=' + $key); $found = $true } else { $out += $l } }; if (-not $found) { $out += ('SUPABASE_SERVICE_ROLE_KEY=' + $key) }; [IO.File]::WriteAllLines($envPath, $out, (New-Object Text.UTF8Encoding $false)); Write-Host 'Da luu key vao .env.local (an toan, khong len Git).' -ForegroundColor Green"

if errorlevel 1 (
    echo.
    pause
    exit /b 1
)

echo.
echo Dang chay scripts\bootstrap-supabase-auth.mjs ...
echo.
"%NODE_BIN%" scripts\bootstrap-supabase-auth.mjs
echo.
pause
