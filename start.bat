@echo off
cd /d "%~dp0"
echo === Hotel Reservation System ===
echo Assure-toi que le conteneur MongoDB (Docker) est demarre.
if /I "%1"=="seed" (call npm run seed & pause & exit /b)
call npm start
pause
