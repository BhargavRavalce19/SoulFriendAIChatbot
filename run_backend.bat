@echo off
title SoulFriend - Backend Only
color 0B
echo.
echo Starting Backend on http://localhost:8000
echo.
cd /d "%~dp0backend"
python main.py
pause
