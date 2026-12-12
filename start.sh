#!/usr/bin/env bash
set -e

echo "======================================================"
echo "  SmartGrid AI - Smart Electricity Theft Detection"
echo "======================================================"

command -v python3 >/dev/null 2>&1 || { echo "[ERROR] Python 3 is required."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "[ERROR] Node.js is required."; exit 1; }

if [ ! -d "backend/.venv" ]; then
  echo "[1/5] Creating Python virtual environment..."
  python3 -m venv backend/.venv
fi

echo "[2/5] Installing backend dependencies..."
backend/.venv/bin/python -m pip install -q -r backend/requirements.txt

if [ ! -d "frontend/node_modules" ]; then
  echo "[3/5] Installing frontend dependencies..."
  (cd frontend && npm install)
fi

echo "[4/5] Initializing database and ML models..."
backend/.venv/bin/python scripts/init_db.py

echo "[5/5] Starting Backend (port 5000) and Frontend (port 5176)..."
(cd backend && .venv/bin/python run.py) &
BACKEND_PID=$!
(cd frontend && npm run dev) &
FRONTEND_PID=$!

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null" EXIT
echo "Backend running on http://localhost:5000"
echo "Frontend running on http://localhost:5176"
wait
