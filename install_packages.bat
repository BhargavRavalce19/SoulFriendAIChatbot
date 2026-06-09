@echo off
title SoulFriend - Install Packages
color 0B

echo.
echo ================================================
echo   SOULFRIEND - PACKAGE INSTALLER
echo   Run this ONCE before starting the app
echo ================================================
echo.

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

:: ── Python packages ───────────────────────────────────────────
echo [1/2] Installing Python packages (this may take a few minutes)...
echo.
cd /d "%ROOT%\backend"
pip install -r requirements.txt
if errorlevel 1 (
    echo.
    echo WARNING: Some packages may have failed. The app may still work.
    echo.
)
cd /d "%ROOT%"
echo.
echo Python packages done.
echo.

:: ── Frontend packages ─────────────────────────────────────────
echo [2/2] Installing frontend npm packages...
cd /d "%ROOT%\frontend"
if exist node_modules (
    echo node_modules already exists — skipping.
    echo Delete frontend\node_modules to force reinstall.
) else (
    npm install --legacy-peer-deps
)
cd /d "%ROOT%"
echo.

echo.
echo ================================================
echo   ALL PACKAGES INSTALLED!
echo   Now run start.bat to launch the app
echo ================================================
echo.
pause
