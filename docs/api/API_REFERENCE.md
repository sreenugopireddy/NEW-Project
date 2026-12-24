# SmartGrid AI — API Reference

Base URL: `http://localhost:5000/api`  
Authentication: Bearer JWT (`Authorization: Bearer <token>`)

## Health
- `GET /api/health` — Public health check (`200 OK`).

## Authentication (`/api/auth`)
- `POST /api/auth/login` — Authenticate with `identifier`, `password`, and `role` (`admin` | `officer` | `consumer`). Rate-limited.
- `POST /api/auth/register` — Public consumer registration. Rate-limited.
- `POST /api/auth/verify-email` — Verify email with single-use token.
- `POST /api/auth/resend-verification` — Resend verification email (JWT required).
- `POST /api/auth/forgot-password` — Request SMTP password reset link (returns `503` if SMTP is not configured).
- `POST /api/auth/reset-password` — Reset password using single-use token.
- `POST /api/auth/change-password` — Change authenticated user's password.
- `GET / PUT /api/auth/me` — Fetch or update current user's profile.

## Admin & Consumer Management (`/api/consumers`)
- `GET / POST /api/consumers` — List/search or create consumers (`admin` for POST).
- `GET / PUT / DELETE /api/consumers/<id>` — View, update, or delete consumer.
- `GET / POST /api/consumers/officers` — List or provision officers (`admin` only).

## Meter Readings (`/api/readings`)
- `GET / POST /api/readings` — List readings (scoped by role) or add manual reading (`admin`).
- `GET / PUT / DELETE /api/readings/<id>` — View, edit, or delete reading (`admin`).
- `POST /api/readings/import-csv` — Bulk CSV meter reading import (`admin`).

## Datasets & ML Detection (`/api/datasets`, `/api/ml`)
- `GET /api/datasets`, `POST /api/datasets/upload`, `GET /api/datasets/sample-csv` (`admin`).
- `GET /api/ml/metrics`, `POST /api/ml/train`, `GET /api/ml/results`, `POST /api/ml/run-detection`.

## Software Simulator & Live Telemetry (`/api/admin/simulator/*`, `/api/officer/live/*`, `/api/consumer/live/*`)
- `GET /api/admin/simulator/status` (`admin`)
- `POST /api/admin/simulator/start|pause|resume|stop` (`admin`)
- `GET /api/admin/simulator/meters` (`admin`)
- `GET /api/admin/simulator/readings` (`admin`)
- `GET /api/admin/simulator/alerts`, `POST /api/admin/simulator/detect` (`admin`)
- `GET /api/officer/live/readings`, `GET /api/officer/live/alerts` (`officer`, assigned consumers only)
- `GET /api/consumer/live/readings`, `GET /api/consumer/live/alerts` (`consumer`, own meter only)

## Investigations, Billing, Complaints, Notifications & Reports
- `GET /api/investigations`, `GET /api/investigations/<id>`, `GET /api/investigations/<id>/history`, `PUT /api/investigations/<id>/assign`, `PUT /api/investigations/<id>/update`, `GET / POST /api/investigations/<id>/evidence`
- `GET /api/billing`, `POST /api/billing/generate`, `POST /api/billing/<id>/pay`, `GET /api/billing/<id>/pdf`
- `GET / POST /api/complaints`, `PUT /api/complaints/<id>`
- `GET /api/notifications`, `PUT /api/notifications/<id>/read`, `PUT /api/notifications/read-all`
- `GET /api/reports/dashboard-stats`, `GET /api/reports/export`, `GET /api/reports/activity-logs`
