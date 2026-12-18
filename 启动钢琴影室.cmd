@echo off
cd /d "%~dp0"
if not exist "node_modules\iconv-lite\package.json" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
node studio.mjs
if not errorlevel 1 exit /b
:failed
pause
