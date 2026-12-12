@echo off
title SmartGrid AI - Startup
echo ======================================================
echo   SmartGrid AI - Smart Electricity Theft Detection
echo ======================================================

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH.
    pause
    exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    pause
    exit /b 1
)

if not exist "backend\.venv" (
    echo [1/5] Creating Python virtual environment...
    python -m venv backend\.venv
)

echo [2/5] Installing backend dependencies if needed...
backend\.venv\Scripts\python.exe -m pip install -q -r backend\requirements.txt

if not exist "frontend\node_modules" (
    echo [3/5] Installing frontend dependencies...
    pushd frontend
    call npm.cmd install
    popd
)

echo [4/5] Initializing database and ML models...
backend\.venv\Scripts\python.exe scripts\init_db.py

echo [5/5] Starting Backend (port 5000) and Frontend (port 5176)...
start "SmartGrid AI Backend" cmd /k "cd backend && .venv\Scripts\python.exe run.py"
start "SmartGrid AI Frontend" cmd /k "cd frontend && npm.cmd run dev"

timeout /t 4 >nul
start http://localhost:5176
echo SmartGrid AI is running at http://localhost:5176
