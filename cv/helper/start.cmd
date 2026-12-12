@echo off
rem Double-click to start the tracking helper on Windows. Installs what's missing the first time.
cd /d "%~dp0"
set MISSING=
where node >nul 2>nul || (set MISSING=1& winget install -e --id OpenJS.NodeJS.LTS)
where ffmpeg >nul 2>nul || (set MISSING=1& winget install -e --id Gyan.FFmpeg)
where yt-dlp >nul 2>nul || (set MISSING=1& winget install -e --id yt-dlp.yt-dlp)
if defined MISSING (
  echo.
  echo Installed the missing programs. Close this window and double-click start.cmd again.
  pause
  exit /b
)
if not exist node_modules call npm install
rem Drop a job file from the site on this script to run just that.
if "%~1"=="" (call npm start) else (call npm start -- "%~1")
pause
