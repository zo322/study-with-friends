@echo off
cd /d "%~dp0"
for /f "delims=" %%i in ('npx --yes --package=node@20 node -p "process.execPath"') do set "NODE20_EXE=%%i"
if not defined NODE20_EXE (
  echo Could not find Node.js 20. Check your internet connection and try again.
  pause
  exit /b 1
)
for %%i in ("%NODE20_EXE%") do set "NODE20_DIR=%%~dpi"
set "PATH=%NODE20_DIR%;%PATH%"
if not exist node_modules (
  echo Installing required packages for the first time...
  call npm install
  if errorlevel 1 (
    echo.
    echo Installation failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo.
echo Starting Study With Friends...
echo Keep this window open while using the app.
echo.
call npm start
pause
