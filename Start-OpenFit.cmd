@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 or newer is required.
  pause
  exit /b 1
)
set "PORT=3002"
set "LISTEN_HOST=127.0.0.1"
set "PUBLIC_ORIGIN="
echo Starting OpenFit ATS at http://127.0.0.1:3002/
echo Keep this window open while using OpenFit.
start "" /min powershell.exe -NoProfile -Command "for ($i=0; $i -lt 12; $i++) { try { $r=Invoke-RestMethod 'http://127.0.0.1:3002/api/health' -TimeoutSec 1; if ($r.status -eq 'ok') { Start-Process 'http://127.0.0.1:3002/'; exit } } catch {}; Start-Sleep -Milliseconds 500 }"
node.exe --env-file-if-exists=.env src/server.js
if errorlevel 1 pause
