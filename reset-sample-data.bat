@echo off
rem Double-click to wipe all changes and restore the original sample data, then start the app.
cd /d "%~dp0"
start "" http://localhost:3011
node --no-warnings server.js --reset
pause
