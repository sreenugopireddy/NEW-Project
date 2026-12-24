# SmartGrid AI — Production Deployment Guide

## 1. Prerequisites
- Python 3.11+
- Node.js 18+
- PostgreSQL 15+ (for production)
- Reverse proxy (Nginx / Caddy) for HTTPS/TLS termination

## 2. Environment Variables (`.env`)
Copy `.env.example` to `backend/.env` and set strong production values:
- `FLASK_ENV=production`
- `SECRET_KEY=<64-char-random-hex>`
- `JWT_SECRET_KEY=<64-char-random-hex>`
- `DATABASE_URL=postgresql://smartgrid_user:<password>@127.0.0.1:5432/smartgrid_ai`
- `CORS_ORIGINS=https://your-domain.example`
- `FRONTEND_URL=https://your-domain.example`
- `APSPDCL_FEED_ENABLED=false` (set `true` only with official provider credentials)

## 3. Database Setup & SQLite-to-PostgreSQL Migration
1. Create the PostgreSQL database and user.
2. Migrate existing local SQLite data safely:
   ```bash
   TARGET_DATABASE_URL=postgresql://smartgrid_user:<password>@127.0.0.1:5432/smartgrid_ai \
   python scripts/migrate_sqlite_to_postgres.py
   ```
3. Verify schema & health endpoint (`/api/health` checks `SELECT 1`).

## 4. Production Backend (WSGI)
- **Linux (Gunicorn):**
  ```bash
  cd backend
  .venv/bin/gunicorn -w 4 -b 127.0.0.1:5000 wsgi:app
  ```
- **Windows (Waitress):**
  ```powershell
  cd backend
  .venv\Scripts\python.exe wsgi.py
  ```

## 5. Production Frontend Build & HTTPS Reverse Proxy
1. Build static assets:
   ```bash
   cd frontend
   VITE_API_BASE_URL=https://your-domain.example/api npm run build
   ```
2. Serve `frontend/dist/` with Nginx over HTTPS (Let's Encrypt / Certbot) and proxy `/api/` to `http://127.0.0.1:5000`.

## 6. Automated Backups & Restore Testing
Run scheduled backups:
```bash
python scripts/backup_db.py
```
For SQLite, `backup_db.py` runs `PRAGMA integrity_check` and `PRAGMA foreign_key_check` on every backup file. For PostgreSQL (`DATABASE_URL=postgresql://...`), it executes `pg_dump`.
