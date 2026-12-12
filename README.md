# SmartGrid AI — Smart Electricity Theft Detection System

> **"Making Electricity Monitoring Smarter, Safer & More Efficient."**

## 1. Abstract
SmartGrid AI is a full-stack, software-only intelligent electricity monitoring and anomaly detection platform. It enables utility administrators, field vigilance officers, and electricity consumers to manage meter readings, generate demonstration tariff bills, analyze consumption trends, and flag anomalous usage patterns using supervised (Random Forest) and unsupervised (Isolation Forest) machine learning models.

## 2. Introduction & Problem Statement
Electricity utilities face significant non-technical losses due to meter tampering, bypassing, and irregular consumption. Traditional manual audits are slow, reactive, and lack data-driven prioritization. SmartGrid AI addresses this by providing an end-to-end analytics and investigation workflow that transforms raw meter readings into actionable, explainable anomaly alerts.

## 3. Objectives
- Provide a modern, responsive enterprise web interface with role-based portals (Admin, Electricity Officer, Consumer).
- Implement secure JWT authentication, password hashing, and strict backend RBAC.
- Support manual and CSV-based meter reading ingestion with automatic unit calculation and duplicate detection.
- Train and evaluate Random Forest and Isolation Forest pipelines on preprocessed electricity consumption features.
- Manage suspicious cases from AI detection through officer field inspection and final closure.
- Export PDF bills, CSV datasets, and PDF/CSV analytical reports.

## 4. Existing vs. Proposed System
- **Existing System:** Manual spreadsheet tracking, delayed billing audits, no automated anomaly scoring, and fragmented communication between analysts and field officers.
- **Proposed System (SmartGrid AI):** Centralized SQLite/SQLAlchemy database, automated preprocessing & ML detection center, real-time notifications, role-scoped dashboards, and downloadable PDF/CSV reporting.

## 5. System Architecture & Technology Stack
- **Frontend:** React 18, Vite (Port `5176`), Tailwind CSS, React Router, Axios, Recharts, Lucide React.
- **Backend:** Python 3.12, Flask (Port `5000`), Flask-CORS, Flask-SQLAlchemy, Flask-JWT-Extended.
- **Database:** SQLite with SQLAlchemy ORM (11 relational tables: `users`, `consumers`, `officers`, `meter_readings`, `bills`, `detection_results`, `investigations`, `complaints`, `notifications`, `dataset_imports`, `activity_logs`).
- **Machine Learning:** Pandas, NumPy, Scikit-learn (Random Forest Classifier, Isolation Forest, StandardScaler, SimpleImputer), Joblib.
- **Reporting & Testing:** ReportLab (PDF), Pandas (CSV), Pytest, Vitest + React Testing Library.

## 6. Dataset Details & ML Methodology
- **Synthetic Demonstration Dataset (`datasets/synthetic_electricity_1200.csv`):** 1,200 clearly labelled synthetic consumer-month records generated for software demonstration.
- **Public Research Dataset Schemas:** Supports CSV upload for **SGCC** (`https://github.com/henryRDlab/ElectricityTheftDetection`, supervised) and **London Smart Meter** (`https://zenodo.org/records/4656072`, unsupervised consumption analysis only).
- **Features Extracted:** `units_consumed`, `previous_month_units`, `consumption_pct_change`, `historical_avg_units`, `consumption_variability`, `billing_amount`, `sanctioned_load`, `reading_difference`, `meter_event_flag`.
- **Important Disclaimer:** Metrics evaluated on synthetic data do not represent real-world utility accuracy, and suspicious predictions are experimental anomaly alerts requiring field verification—not proof of theft.

## 7. Installation & Execution Instructions
### Prerequisites
- Python 3.10+ (tested with Python 3.12.10)
- Node.js 18+ (tested with Node v24.22.0)

### Quick Start (Windows / Linux / macOS)
Run `start.bat` on Windows or `./start.sh` on Linux/macOS, or start manually:

**Backend (Port 5000):**
```bash
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python ..\scripts\init_db.py
.venv\Scripts\python run.py
```

**Frontend (Port 5176):**
```bash
cd frontend
npm install
npm run dev
```

- Frontend URL: `http://localhost:5176`
- Backend Health Check: `http://localhost:5000/api/health`

## 8. Demo Credentials
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@smartgrid.ai` | `Admin@123` |
| **Electricity Officer** | `officer@smartgrid.ai` | `Officer@123` |
| **Consumer** | `consumer@smartgrid.ai` | `Consumer@123` |

## 9. Testing Results
- **Backend API & Integration (`pytest`):** 6/6 tests passed (Health, RBAC & Role Mismatch, Consumer Registration & CRUD, Meter Reading Validation & Duplicate Detection, CSV Upload + ML Detection + PDF/CSV Report Export, Officer Investigation & Consumer Complaints).
- **Frontend Component Tests (`vitest`):** 3/3 tests passed (LandingPage, LoginPage, RegisterPage).
- **Production Build (`vite build`):** Passed cleanly.

## 10. Limitations & Future Enhancements
- **Limitations:** Uses SQLite for local offline portability and synthetic/demonstration billing tariffs; no physical smart meter hardware integration.
- **Future Enhancements:** PostgreSQL migration for multi-region scale, real-time MQTT smart meter ingestion, and SHAP explainability plots.
