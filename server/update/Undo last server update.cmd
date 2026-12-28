@echo off
if not exist "%~dp0update.ps1" (
  echo Unpack the whole zip first, then open this file from the unpacked folder.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update.ps1" -Undo
echo.
pause
