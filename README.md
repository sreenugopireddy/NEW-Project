# SmartGrid AI

SmartGrid AI is a full-stack electricity monitoring and theft-anomaly detection platform with Admin, Officer, and Consumer portals. It includes virtual meter simulation, live telemetry, billing demonstrations, investigations, dataset upload, and ML-based anomaly detection.

Anomaly results are screening indicators, not proof of confirmed electricity theft.

## Features

- Role-based Admin, Officer, and Consumer dashboards
- Consumer, meter-reading, billing, complaint, and investigation management
- CSV dataset import and ML detection
- Software virtual-meter simulator and live telemetry
- JWT authentication, email verification, password reset, notifications, and PDF/CSV reports

## Technology

- Frontend: React 18, Vite, Tailwind CSS, Recharts
- Backend: Python 3.12, Flask, SQLAlchemy, Flask-JWT-Extended
- Database: SQLite
- ML: scikit-learn, Pandas, NumPy, Joblib
- Testing: Pytest and Vitest

## Setup

Prerequisites:

- Python 3.10 or newer
- Node.js 18 or newer

1. Copy `.env.example` to `backend/.env` if custom secrets or SMTP settings are required.
2. Run `start.bat` on Windows, or `start.sh` on Linux/macOS.
3. Open `http://localhost:5176`.

The scripts create the Python environment, install dependencies, initialize the database and models, and start both services.

## Manual Run

Backend:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe ..\scripts\init_db.py
.venv\Scripts\python.exe run.py
```

Frontend:

```powershell
cd frontend
npm install
npm run dev
```

The backend health endpoint is `http://localhost:5000/api/health`.

## Demo Accounts

- Admin: `admin@smartgrid.ai` / `Admin@123`
- Officer: `officer@smartgrid.ai` / `Officer@123`
- Consumer: `consumer@smartgrid.ai` / `Consumer@123`

## Tests and Build

```powershell
cd backend
.venv\Scripts\python.exe -m pytest tests -v

cd ..\frontend
npm.cmd test
npm.cmd run build
```

## Project Layout

```text
backend/       Flask application, database, tests, and uploads
frontend/      React and Vite application
datasets/      CSV datasets and test uploads
ml_models/     Saved trained models and metrics
scripts/       Database initialization utility
docs/          API and architecture documentation
```

The SQLite database is at `backend/smartgrid.db`. Trained ML files are in `ml_models/`.

## Documentation

- [API reference](docs/api/API_REFERENCE.md)
- [System architecture](docs/architecture/ARCHITECTURE.md)
