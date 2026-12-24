# SmartGrid AI — Architecture

## System Overview

The React frontend communicates with a Flask REST API. Flask-SQLAlchemy stores application data in SQLite, while scikit-learn pipelines and Joblib model files provide ML detection.

```text
React/Vite frontend
        |
      HTTP/JSON
        |
Flask REST API
    / | | \
   /  | |  \
SQLite  ML  Reports
```

## Backend Organization

- `app/routes/`: HTTP endpoints and role-based API authorization
- `app/services/`: billing, seeding, simulator, and live-detection logic
- `app/models/`: SQLAlchemy entities
- `app/ml/pipeline.py`: preprocessing, training, evaluation, and prediction
- `app/utils/`: authentication, auditing, email, and rate limiting
- `tests/`: backend API, ML, simulator, and live-detection tests

## Database Entities

Core accounts and operations:

- `users`, `consumers`, `officers`
- `meter_readings`, `bills`, `detection_results`
- `investigations`, `investigation_updates`
- `complaints`, `notifications`, `activity_logs`

Dataset and authentication:

- `dataset_imports`
- `password_reset_tokens`, `email_verification_tokens`

Software simulator:

- `virtual_meters`
- `simulated_meter_readings`
- `simulated_alerts`

The database file is `backend/smartgrid.db`.

## ML and Data Flow

CSV or database readings are validated and mapped to the canonical feature schema. Isolation Forest is used for unlabeled data and live telemetry. Random Forest is used only for verified binary theft-label datasets or the explicitly labelled synthetic demonstration dataset.

Trained artifacts are stored in `ml_models/`; synthetic demonstration data is stored in `datasets/`.
