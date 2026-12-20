@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0reset-demo.ps1"
if errorlevel 1 (
  echo Local reset failed.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0reset-demo-public.ps1"
if errorlevel 1 (
  echo Public reset failed. Check network.
  pause
  exit /b 1
)
echo.
echo Local and public demo data have been reset.
pause
