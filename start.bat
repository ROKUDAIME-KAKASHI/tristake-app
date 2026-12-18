@echo off
rem Double-click to start the Tri-Stakeholder prototype, then open it in the browser.
cd /d "%~dp0"
start "" http://localhost:3011
node --no-warnings server.js
pause
