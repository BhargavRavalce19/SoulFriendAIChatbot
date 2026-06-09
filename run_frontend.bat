@echo off
title SoulFriend - Frontend Only
color 0E
echo.
echo Starting Frontend on http://localhost:3000
echo.
cd /d "%~dp0frontend"
npm run dev
pause
