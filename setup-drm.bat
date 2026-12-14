@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules ( call npm install )
node scripts\get-castlabs.js
node scripts\setup-drm.js
pause
