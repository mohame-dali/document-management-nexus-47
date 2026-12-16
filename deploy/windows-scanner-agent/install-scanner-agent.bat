@echo off
setlocal enabledelayedexpansion

echo ============================================================================
echo   DMS - Installation de l'agent local de numerisation USB (Windows WIA)
echo   http://127.0.0.1:17284
echo ============================================================================
echo.

set "SOURCE_DIR=%~dp0"
set "INSTALL_DIR=%LOCALAPPDATA%\DMS-Local-Scanner"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "STARTUP_VBS=%STARTUP_DIR%\DMS-Local-Scanner.vbs"

if not exist "%SOURCE_DIR%dms-local-scanner.ps1" (
  echo [ERREUR] Fichier dms-local-scanner.ps1 introuvable dans %SOURCE_DIR%.
  pause
  exit /b 1
)

if not exist "%INSTALL_DIR%" (
  mkdir "%INSTALL_DIR%"
)

echo [1/4] Arret d'une eventuelle instance precedente...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*dms-local-scanner.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

echo [2/4] Copie des fichiers dans %INSTALL_DIR%...
copy /Y "%SOURCE_DIR%dms-local-scanner.ps1" "%INSTALL_DIR%\dms-local-scanner.ps1" >nul
copy /Y "%SOURCE_DIR%start-scanner-agent.vbs" "%INSTALL_DIR%\start-scanner-agent.vbs" >nul

echo [3/4] Configuration du demarrage automatique silencieux a l'ouverture de session...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $lnk = Join-Path $env:STARTUP_DIR 'DMS-Local-Scanner.lnk'; $vbs = Join-Path $env:INSTALL_DIR 'start-scanner-agent.vbs'; $s = $ws.CreateShortcut($lnk); $s.TargetPath = 'wscript.exe'; $s.Arguments = ('\"' + $vbs + '\"'); $s.WorkingDirectory = $env:INSTALL_DIR; $s.WindowStyle = 7; $s.Description = 'DMS Local USB Scanner Bridge'; $s.Save()" >nul 2>&1
if exist "%STARTUP_VBS%" del /F /Q "%STARTUP_VBS%" >nul 2>&1

echo [4/4] Demarrage de l'agent local sur http://127.0.0.1:17284 ...
start "" wscript.exe "%INSTALL_DIR%\start-scanner-agent.vbs"

timeout /t 2 /nobreak >nul

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:17284/devices' -TimeoutSec 3; Write-Host ('[OK] Agent actif ! Scanners USB detectes : ' + ($r.count)) -ForegroundColor Green } catch { Write-Host '[ATTENTION] Agent lance mais verification HTTP non confirmee. Verifiez Windows Image Acquisition (stisvc).' -ForegroundColor Yellow }"

echo.
echo Installation terminee. Vous pouvez fermer cette fenetre.
pause
