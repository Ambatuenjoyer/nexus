@echo off
setlocal
set "fx=%ProgramFiles%\Mozilla Firefox\firefox.exe"
if not exist "%fx%" set "fx=%LocalAppData%\Mozilla Firefox\firefox.exe"
if not exist "%fx%" (
  echo Firefox was not found. Open ui\browser.html in your browser.
  pause
  exit /b 1
)
start "" "%fx%" -new-window "%~dp0..\ui\browser.html"
