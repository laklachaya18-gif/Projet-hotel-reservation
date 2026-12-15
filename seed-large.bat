@echo off
cd /d "%~dp0"
echo Generation de la grande base (60 chambres, 600 clients, ~7500 reservations)...
call node seed-large.js
pause
