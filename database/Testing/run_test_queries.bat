@echo off
REM Runs the five Security Desk test queries. Double-click this file.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install Node.js 24 from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
mode con: cols=220 lines=60 >nul 2>nul
node --no-warnings test_queries.cjs %*
echo.
pause
