@echo off
cd /d "%~dp0"
if "%~1"=="--background" (
  call npm --prefix connector run start -- --background
  exit /b
)
start "" /min cmd /c "call npm --prefix connector install --no-audit --no-fund && call npm run cs2:connector"
