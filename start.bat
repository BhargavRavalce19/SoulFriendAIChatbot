@echo off
title SoulFriend v2 Launcher
color 0A

echo.
echo ================================================
echo    SOULFRIEND v2 - STARTUP
echo ================================================
echo.

:: Get the directory where this bat file lives
set "ROOT=%~dp0"
:: Remove trailing backslash
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo Root folder: %ROOT%
echo.

:: ============================================================
:: STEP 1: Check Python
:: ============================================================
echo [STEP 1] Checking Python...
python --version
if errorlevel 1 (
    echo.
    echo ERROR: Python not found!
    echo Install Python from: https://python.org
    echo Make sure to tick "Add Python to PATH"
    echo.
    pause
    exit /b 1
)
echo Python OK.
echo.

:: ============================================================
:: STEP 2: Check Node.js
:: ============================================================
echo [STEP 2] Checking Node.js...
node --version
if errorlevel 1 (
    echo.
    echo ERROR: Node.js not found!
    echo Install Node.js from: https://nodejs.org
    echo.
    pause
    exit /b 1
)
npm --version
echo Node.js OK.
echo.

:: ============================================================
:: STEP 3: Check .env file
:: ============================================================
echo [STEP 3] Checking .env file...
if exist "%ROOT%\.env" (
    echo .env file found - OK
) else (
    echo.
    echo WARNING: .env file NOT found!
    echo.
    echo Creating a sample .env file...
    echo GROQ_API_KEY=paste_your_key_here > "%ROOT%\.env"
    echo.
    echo IMPORTANT: Edit %ROOT%\.env
    echo and replace "paste_your_key_here" with your real Groq API key
    echo Get free key at: https://console.groq.com
    echo.
    echo Press any key after you have edited the .env file...
    pause
)
:: Copy .env to backend/ so Python's load_dotenv() always finds it
if exist "%ROOT%\.env" (
    copy /y "%ROOT%\.env" "%ROOT%\backend\.env" >nul 2>&1
)
echo.

:: ============================================================
:: STEP 4: Install Python packages
:: ============================================================
echo [STEP 4] Installing Python packages...
echo This may take 3-5 minutes on first run...
echo.
cd /d "%ROOT%\backend"
pip install -r requirements.txt
if errorlevel 1 (
    echo.
    echo WARNING: Some Python packages may have failed to install.
    echo The app may still work if core packages are present.
    echo.
)
cd /d "%ROOT%"
echo.
echo Python packages done.
echo.

:: ============================================================
:: STEP 5: Install npm packages
:: ============================================================
echo [STEP 5] Installing npm packages...
echo.

cd /d "%ROOT%\frontend"

if exist node_modules (
    echo node_modules already exists — skipping install.
    echo To force reinstall, delete frontend\node_modules and re-run.
) else (
    echo First run — installing npm packages (2-3 minutes)...
    echo.
    npm install --legacy-peer-deps
    if errorlevel 1 (
        echo.
        echo ERROR: npm install failed!
        echo.
        echo Please run these commands manually:
        echo   cd "%ROOT%\frontend"
        echo   npm install --legacy-peer-deps
        echo.
        pause
        exit /b 1
    )
)
echo.
echo npm packages done.
echo.

:: ============================================================
:: STEP 6: Start Backend
:: ============================================================
echo [STEP 6] Starting Backend server...
cd /d "%ROOT%\backend"
echo.

start "SoulFriend-BACKEND" cmd /k "color 0B && echo. && echo ===== BACKEND SERVER ===== && echo http://localhost:8000 && echo. && python main.py"

echo Backend window opened. Waiting 4 seconds for it to start...
timeout /t 4 /nobreak
echo.

:: ============================================================
:: STEP 7: Start Frontend
:: ============================================================
echo [STEP 7] Starting Frontend server...
cd /d "%ROOT%\frontend"
echo.

start "SoulFriend-FRONTEND" cmd /k "color 0E && echo. && echo ===== FRONTEND SERVER ===== && echo http://localhost:3000 && echo. && npm run dev"

echo Frontend window opened. Waiting 6 seconds for it to start...
timeout /t 6 /nobreak
echo.

:: ============================================================
:: DONE
:: ============================================================
echo.
echo ================================================
echo    SOULFRIEND IS RUNNING!
echo.
echo    Open your browser and go to:
echo    http://localhost:3000
echo.
echo    (If blank, wait 10 sec and refresh)
echo ================================================
echo.

start "" "http://localhost:3000"

echo Two windows are running:
echo   - SoulFriend-BACKEND  (blue title)
echo   - SoulFriend-FRONTEND (yellow title)
echo.
echo Keep them open while using the app.
echo Close them to stop the app.
echo.
pause
