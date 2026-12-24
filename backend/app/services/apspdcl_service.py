import json
import math
import os
from collections import defaultdict
from datetime import datetime, timezone
import numpy as np
import pandas as pd
from flask import current_app
from sqlalchemy.exc import IntegrityError
from werkzeug.utils import secure_filename
from app.extensions import db
from app.models import (
    DATA_CLASSIFICATIONS,
    SUPPORTED_TAMPER_CODES,
    HouseholdImportBatch,
    HouseholdMeter,
    HouseholdMeterRecord,
    Investigation,
    MeterTamperEvent,
)
from app.ml.pipeline import load_or_train_models, predict_consumer_records
from app.utils.audit import log_activity

ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".xls"}
ABNORMAL_HOUSEHOLD_KWH_THRESHOLD = 500.0
FORBIDDEN_GENUINE_MARKERS = {"is_synthetic", "synthetic_anomaly_label"}


def mask_meter_id(meter_id: str) -> str:
    """Mask full service/meter identifier for safe logging."""
    cleaned = (meter_id or "").strip()
    if len(cleaned) <= 4:
        return "****"
    return f"{'*' * (len(cleaned) - 4)}{cleaned[-4:]}"


def get_apspdcl_connection_status() -> dict:
    """
    Report honest APSPDCL authorized API status.
    Never scrapes private endpoints or fakes a live utility connection.
    """
    cfg = current_app.config
    enabled = bool(cfg.get("APSPDCL_FEED_ENABLED"))
    base_url = (cfg.get("APSPDCL_API_BASE_URL") or "").strip()
    token = (cfg.get("APSPDCL_API_TOKEN") or "").strip()

    if enabled and base_url and token:
        return {
            "connected": True,
            "status_label": "APSPDCL AUTHORIZED FEED CONFIGURED",
            "message": "Authorized APSPDCL endpoint is configured.",
            "classification": "REAL_APSPDCL_API",
            "classifications_supported": list(DATA_CLASSIFICATIONS),
            "supported_tamper_codes": sorted(SUPPORTED_TAMPER_CODES.keys()),
            "last_feed_sync_at": datetime.now(timezone.utc).isoformat(),
        }

    return {
        "connected": False,
        "status_label": "REAL DATA NOT CONNECTED",
        "message": "APSPDCL LIVE DATA NOT CONNECTED — AUTHORIZED DATA ACCESS REQUIRED.",
        "classification": "REAL_APSPDCL_API",
        "classifications_supported": list(DATA_CLASSIFICATIONS),
        "supported_tamper_codes": sorted(SUPPORTED_TAMPER_CODES.keys()),
        "last_feed_sync_at": None,
    }


def _find_column(columns: list[str], candidates: tuple[str, ...]) -> str | None:
    lowered = {str(c).strip().lower(): c for c in columns}
    for cand in candidates:
        if cand in lowered:
            return lowered[cand]
    return None


def _parse_timestamp(raw_val) -> datetime | None:
    if raw_val is None or (isinstance(raw_val, float) and math.isnan(raw_val)):
        return None
    text = str(raw_val).strip()
    if not text or text.lower() in ("nan", "nat", "none", "null"):
        return None
    try:
        parsed = pd.to_datetime(text, utc=True, errors="raise")
        if pd.isna(parsed):
            return None
        dt = parsed.to_pydatetime()
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        if dt > datetime.now(timezone.utc):
            return None
        return dt
    except Exception:
        return None


def _ensure_household_meter(
    meter_id: str,
    user,
    data_source: str,
    meter_type: str = "Single-Phase",
    household_label: str | None = None,
    last_comm: datetime | None = None,
    connection_status: str = "Not Connected",
) -> HouseholdMeter:
    meter = HouseholdMeter.query.filter_by(meter_id=meter_id).first()
    if meter is None:
        meter = HouseholdMeter(
            meter_id=meter_id,
            consumer_db_id=user.consumer_profile.id if (user and user.role == "consumer" and user.consumer_profile) else None,
            owner_user_id=user.id if (user and user.role == "consumer") else None,
            household_label=household_label or (user.full_name if user else f"Household {mask_meter_id(meter_id)}"),
            meter_type=meter_type,
            data_source=data_source,
            last_communication_at=last_comm,
            connection_status=connection_status,
        )
        db.session.add(meter)
        db.session.flush()
    else:
        if last_comm and (meter.last_communication_at is None or last_comm > meter.last_communication_at):
            meter.last_communication_at = last_comm
        if connection_status == "Connected":
            meter.connection_status = "Connected"
    return meter


def register_household_meter(user, payload: dict) -> tuple[dict, int]:
    meter_id = (payload.get("meter_id") or "").strip()
    if not meter_id:
        return {"error": "meter_id is required."}, 400
    if HouseholdMeter.query.filter_by(meter_id=meter_id).first():
        return {"error": f"Meter {mask_meter_id(meter_id)} is already registered."}, 409

    meter_type = (payload.get("meter_type") or "Single-Phase").strip()
    household_label = (payload.get("household_label") or f"Household {mask_meter_id(meter_id)}").strip()
    data_source = (payload.get("data_source") or "REAL_AUTHORIZED_IMPORT").strip()
    if data_source not in ("REAL_APSPDCL_API", "REAL_AUTHORIZED_IMPORT", "TEST_FIXTURE"):
        return {"error": "Invalid data_source for household meter registration."}, 400

    conn_status = "Connected" if data_source == "REAL_APSPDCL_API" and get_apspdcl_connection_status()["connected"] else "Not Connected"
    meter = _ensure_household_meter(
        meter_id=meter_id,
        user=user,
        data_source=data_source,
        meter_type=meter_type,
        household_label=household_label,
        connection_status=conn_status,
    )
    log_activity(user, "Registered Household Meter", f"meter={mask_meter_id(meter_id)}, source={data_source}")
    db.session.commit()
    return {"meter": meter.to_dict(), "message": "Household meter registered."}, 201


def list_household_meters(user) -> list[dict]:
    query = HouseholdMeter.query.filter(
        HouseholdMeter.data_source.in_(("REAL_AUTHORIZED_IMPORT", "REAL_APSPDCL_API"))
    )
    if user.role == "consumer":
        query = query.filter(HouseholdMeter.owner_user_id == user.id)
    return [m.to_dict() for m in query.order_by(HouseholdMeter.meter_id.asc()).all()]


def _extract_tamper_events_from_row(row_dict: dict) -> list[str]:
    """
    Engine B: Parse ONLY documented meter-reported tamper event codes.
    Never invents tamper events from ordinary consumption values.
    """
    found_codes: list[str] = []
    lowered = {str(k).strip().lower(): v for k, v in row_dict.items()}

    raw_event = (
        lowered.get("event_code")
        or lowered.get("tamper_event")
        or lowered.get("meter_event_code")
        or lowered.get("tamper_code")
    )
    if raw_event is not None and not pd.isna(raw_event):
        for token in str(raw_event).replace(";", ",").split(","):
            code = token.strip().upper()
            if code in SUPPORTED_TAMPER_CODES and code not in found_codes:
                found_codes.append(code)

    flag_map = {
        "reverse_energy": "REVERSE_ENERGY",
        "cover_open": "COVER_OPEN",
        "magnetic_tamper": "MAGNETIC_TAMPER",
        "comm_failure": "COMMUNICATION_FAILURE",
        "communication_failure": "COMMUNICATION_FAILURE",
        "neutral_disturbance": "NEUTRAL_DISTURBANCE",
    }
    for col_name, code in flag_map.items():
        val = lowered.get(col_name)
        if val is not None and not pd.isna(val):
            if str(val).strip().lower() in ("1", "true", "yes", "triggered") and code not in found_codes:
                found_codes.append(code)

    return found_codes


def import_authorized_household_file(
    file_storage,
    user,
    consent_confirmed: bool = False,
    meter_override: str | None = None,
    requested_classification: str = "REAL_AUTHORIZED_IMPORT",
) -> tuple[dict, int]:
    """Validate and import genuine authorized household meter readings without manufacturing missing data."""
    if not consent_confirmed:
        return {"error": "Consumer consent / authorized export confirmation is required."}, 400

    if requested_classification not in ("REAL_AUTHORIZED_IMPORT", "TEST_FIXTURE"):
        return {"error": "Imports must be classified as REAL_AUTHORIZED_IMPORT or TEST_FIXTURE."}, 400

    if not file_storage or not file_storage.filename:
        return {"error": "A CSV or Excel file is required."}, 400

    safe_name = secure_filename(file_storage.filename)
    ext = os.path.splitext(safe_name)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return {"error": "Unsupported file type. Upload a .csv, .xlsx, or .xls file."}, 400

    try:
        if ext == ".csv":
            df = pd.read_csv(file_storage.stream)
        else:
            df = pd.read_excel(file_storage.stream)
    except ImportError:
        return {"error": "Excel import requires openpyxl. Please upload a .csv file."}, 400
    except Exception as exc:
        return {"error": f"Could not parse file: {str(exc)}"}, 400

    if df.empty:
        return {"error": "Uploaded file contains no rows."}, 400

    # Data Integrity Guard: prevent synthetic or simulated files from being classified as genuine
    lower_cols = {str(c).strip().lower() for c in df.columns}
    if requested_classification == "REAL_AUTHORIZED_IMPORT":
        if FORBIDDEN_GENUINE_MARKERS & lower_cols:
            return {
                "error": "Rejected: file contains synthetic dataset markers and cannot be classified as REAL_AUTHORIZED_IMPORT."
            }, 400
        src_col = _find_column(list(df.columns), ("data_source", "provenance"))
        if src_col:
            vals = {str(v).strip().upper() for v in df[src_col].dropna().unique()}
            if vals & {"SYNTHETIC", "SIMULATED", "TEST_FIXTURE"}:
                return {
                    "error": "Rejected: file rows marked SYNTHETIC/SIMULATED/TEST_FIXTURE cannot be classified as genuine data."
                }, 400

    ts_col = _find_column(list(df.columns), ("timestamp", "recorded_at", "reading_date", "date", "datetime"))
    kwh_col = _find_column(list(df.columns), ("units_kwh", "kwh", "units_consumed", "units", "consumption"))
    meter_col = _find_column(list(df.columns), ("meter_id", "meter_number", "service_number", "usc_no"))

    if not ts_col or not kwh_col:
        return {
            "error": "Required columns missing. Include timestamp/reading_date and units_kwh/kwh columns."
        }, 400

    if not meter_col and not (meter_override and meter_override.strip()):
        return {
            "error": "Include a meter_id/meter_number column or provide a household meter identifier."
        }, 400

    batch = HouseholdImportBatch(
        uploaded_by=user.id,
        filename=safe_name,
        data_source=requested_classification,
        total_rows=len(df),
        consent_confirmed=True,
    )
    db.session.add(batch)
    db.session.flush()

    valid_records: list[HouseholdMeterRecord] = []
    tamper_events_created = 0
    seen_keys: set[tuple[str, datetime]] = set()
    missing_rows = 0
    invalid_rows = 0
    duplicate_rows = 0
    abnormal_flags = 0
    errors: list[str] = []

    for idx, row in df.iterrows():
        row_num = idx + 1
        raw_ts = row.get(ts_col)
        raw_kwh = row.get(kwh_col)
        raw_meter = row.get(meter_col) if meter_col else meter_override

        meter_val = str(raw_meter).strip() if raw_meter is not None and not pd.isna(raw_meter) else ""
        if not meter_val or pd.isna(raw_ts) or pd.isna(raw_kwh) or str(raw_kwh).strip() == "":
            missing_rows += 1
            errors.append(f"Row {row_num}: Missing meter_id, timestamp, or kWh value (not fabricated).")
            continue

        parsed_ts = _parse_timestamp(raw_ts)
        if parsed_ts is None:
            invalid_rows += 1
            errors.append(f"Row {row_num}: Invalid or future timestamp.")
            continue

        try:
            units_val = float(raw_kwh)
        except (TypeError, ValueError):
            invalid_rows += 1
            errors.append(f"Row {row_num}: Non-numeric kWh value.")
            continue

        if not math.isfinite(units_val) or units_val < 0:
            invalid_rows += 1
            errors.append(f"Row {row_num}: kWh must be finite and non-negative.")
            continue

        key = (meter_val, parsed_ts)
        if key in seen_keys:
            duplicate_rows += 1
            continue

        exists_in_db = HouseholdMeterRecord.query.filter_by(
            meter_id=meter_val,
            recorded_at=parsed_ts,
            data_source=requested_classification,
        ).first()
        if exists_in_db:
            duplicate_rows += 1
            continue

        # Ensure household meter exists & verify consumer isolation if meter already owned by another user
        existing_meter = HouseholdMeter.query.filter_by(meter_id=meter_val).first()
        if user.role == "consumer" and existing_meter and existing_meter.owner_user_id not in (None, user.id):
            invalid_rows += 1
            errors.append(f"Row {row_num}: Meter belongs to another consumer.")
            continue

        meter_obj = _ensure_household_meter(
            meter_id=meter_val,
            user=user,
            data_source=requested_classification,
            last_comm=parsed_ts,
            connection_status="Not Connected",
        )

        seen_keys.add(key)
        is_abnormal = units_val > ABNORMAL_HOUSEHOLD_KWH_THRESHOLD
        if is_abnormal:
            abnormal_flags += 1

        meta = {
            "source_file": safe_name,
            "row_number": row_num,
            "batch_id": batch.id,
        }
        rec = HouseholdMeterRecord(
            batch_id=batch.id,
            owner_user_id=user.id if user.role == "consumer" else meter_obj.owner_user_id,
            meter_id=meter_val,
            recorded_at=parsed_ts,
            units_kwh=round(units_val, 4),
            data_source=requested_classification,
            is_abnormal_flag=is_abnormal,
            source_metadata=json.dumps(meta),
        )
        valid_records.append(rec)

        # Engine B: Extract only explicitly reported tamper events
        for code in _extract_tamper_events_from_row(row.to_dict()):
            if not MeterTamperEvent.query.filter_by(
                meter_id=meter_val,
                event_code=code,
                occurred_at=parsed_ts,
                data_source=requested_classification,
            ).first():
                te = MeterTamperEvent(
                    meter_db_id=meter_obj.id,
                    owner_user_id=meter_obj.owner_user_id,
                    meter_id=meter_val,
                    event_code=code,
                    severity=SUPPORTED_TAMPER_CODES[code],
                    data_source=requested_classification,
                    raw_evidence=json.dumps({
                        "source_file": safe_name,
                        "row_number": row_num,
                        "reported_code": code,
                    }),
                    occurred_at=parsed_ts,
                )
                db.session.add(te)
                tamper_events_created += 1

    if not valid_records:
        db.session.rollback()
        return {
            "error": "No valid genuine meter records found in file.",
            "validation": {
                "total_rows": len(df),
                "valid_rows": 0,
                "duplicate_rows": duplicate_rows,
                "invalid_rows": invalid_rows,
                "missing_rows": missing_rows,
                "errors": errors[:20],
            },
        }, 400

    db.session.add_all(valid_records)
    timestamps = [r.recorded_at for r in valid_records]
    batch.valid_rows = len(valid_records)
    batch.duplicate_rows = duplicate_rows
    batch.invalid_rows = invalid_rows
    batch.missing_rows = missing_rows
    batch.date_range_start = min(timestamps).isoformat()
    batch.date_range_end = max(timestamps).isoformat()
    batch.validation_report = json.dumps({
        "abnormal_units_flagged": abnormal_flags,
        "tamper_events_reported": tamper_events_created,
        "errors": errors[:20],
    })

    masked = mask_meter_id(valid_records[0].meter_id)
    log_activity(
        user,
        "Imported Authorized Household Readings",
        f"Batch #{batch.id}, meter={masked}, valid={batch.valid_rows}, tamper={tamper_events_created}",
    )
    db.session.commit()

    return {
        "message": f"Imported {batch.valid_rows} household record(s) ({tamper_events_created} tamper event(s) reported).",
        "batch": batch.to_dict(),
        "data_source": requested_classification,
    }, 201


def ingest_authorized_api_batch(user, payload: dict) -> tuple[dict, int]:
    """
    Ingestion adapter for multi-meter authorized APSPDCL API payloads.
    Blocked cleanly with HTTP 503 when APSPDCL authorized feed is not configured.
    """
    status = get_apspdcl_connection_status()
    if not status["connected"]:
        return {
            "error": status["message"],
            "status_label": status["status_label"],
        }, 503

    readings_in = payload.get("readings") or []
    if not isinstance(readings_in, list) or not readings_in:
        return {"error": "readings array is required."}, 400

    batch = HouseholdImportBatch(
        uploaded_by=user.id,
        filename="apspdcl_authorized_api_feed",
        data_source="REAL_APSPDCL_API",
        total_rows=len(readings_in),
        consent_confirmed=True,
    )
    db.session.add(batch)
    db.session.flush()

    inserted = 0
    duplicates = 0
    tamper_count = 0

    for idx, item in enumerate(readings_in, start=1):
        meter_id = str(item.get("meter_id") or "").strip()
        ts = _parse_timestamp(item.get("timestamp"))
        try:
            kwh = float(item.get("units_kwh"))
        except (TypeError, ValueError):
            continue
        if not meter_id or ts is None or not math.isfinite(kwh) or kwh < 0:
            continue

        meter_obj = _ensure_household_meter(
            meter_id=meter_id,
            user=user,
            data_source="REAL_APSPDCL_API",
            meter_type=str(item.get("meter_type") or "Smart AMI"),
            last_comm=ts,
            connection_status="Connected",
        )
        rec = HouseholdMeterRecord(
            batch_id=batch.id,
            owner_user_id=meter_obj.owner_user_id,
            meter_id=meter_id,
            recorded_at=ts,
            units_kwh=round(kwh, 4),
            data_source="REAL_APSPDCL_API",
            is_abnormal_flag=kwh > ABNORMAL_HOUSEHOLD_KWH_THRESHOLD,
            source_metadata=json.dumps({"feed": "APSPDCL_API", "seq": idx}),
        )
        try:
            db.session.add(rec)
            db.session.flush()
            inserted += 1
        except IntegrityError:
            db.session.rollback()
            duplicates += 1
            continue

        for code in _extract_tamper_events_from_row(item):
            te = MeterTamperEvent(
                meter_db_id=meter_obj.id,
                owner_user_id=meter_obj.owner_user_id,
                meter_id=meter_id,
                event_code=code,
                severity=SUPPORTED_TAMPER_CODES[code],
                data_source="REAL_APSPDCL_API",
                raw_evidence=json.dumps({"feed": "APSPDCL_API", "reported_code": code}),
                occurred_at=ts,
            )
            try:
                db.session.add(te)
                db.session.flush()
                tamper_count += 1
            except IntegrityError:
                db.session.rollback()

    batch.valid_rows = inserted
    batch.duplicate_rows = duplicates
    db.session.commit()
    return {
        "message": f"Ingested {inserted} APSPDCL API reading(s), {tamper_count} tamper event(s).",
        "inserted": inserted,
        "duplicates": duplicates,
        "tamper_events": tamper_count,
        "data_source": "REAL_APSPDCL_API",
    }, 201


def _scoped_records_query(user, meter_id: str | None = None, data_source: str | None = None):
    allowed_sources = ("REAL_AUTHORIZED_IMPORT", "REAL_APSPDCL_API")
    query = HouseholdMeterRecord.query.filter(HouseholdMeterRecord.data_source.in_(allowed_sources))
    if user.role == "consumer":
        query = query.filter(HouseholdMeterRecord.owner_user_id == user.id)
    if meter_id:
        query = query.filter(HouseholdMeterRecord.meter_id == meter_id.strip())
    if data_source in allowed_sources:
        query = query.filter(HouseholdMeterRecord.data_source == data_source)
    return query


def get_household_records_and_summaries(user, meter_id: str | None = None, data_source: str | None = None) -> dict:
    records = _scoped_records_query(user, meter_id, data_source).order_by(HouseholdMeterRecord.recorded_at.asc()).all()

    daily_totals: dict[str, float] = defaultdict(float)
    monthly_totals: dict[str, float] = defaultdict(float)
    meters_seen: set[str] = set()

    for r in records:
        meters_seen.add(r.meter_id)
        daily_totals[r.recorded_at.strftime("%Y-%m-%d")] += r.units_kwh
        monthly_totals[r.recorded_at.strftime("%Y-%m")] += r.units_kwh

    tamper_q = MeterTamperEvent.query.filter(
        MeterTamperEvent.data_source.in_(("REAL_AUTHORIZED_IMPORT", "REAL_APSPDCL_API"))
    )
    if user.role == "consumer":
        tamper_q = tamper_q.filter(MeterTamperEvent.owner_user_id == user.id)
    if meter_id:
        tamper_q = tamper_q.filter(MeterTamperEvent.meter_id == meter_id.strip())
    tamper_events = [t.to_dict() for t in tamper_q.order_by(MeterTamperEvent.occurred_at.desc()).limit(100).all()]

    batch_query = HouseholdImportBatch.query
    if user.role == "consumer":
        batch_query = batch_query.filter(HouseholdImportBatch.uploaded_by == user.id)
    batches = batch_query.order_by(HouseholdImportBatch.created_at.desc()).limit(20).all()

    date_range = None
    if records:
        date_range = {
            "start": records[0].recorded_at.isoformat(),
            "end": records[-1].recorded_at.isoformat(),
        }

    return {
        "records": [r.to_dict() for r in reversed(records[-200:])],
        "meters": sorted(meters_seen),
        "registered_meters": list_household_meters(user),
        "tamper_events": tamper_events,
        "daily_summary": [{"date": d, "units_kwh": round(v, 4)} for d, v in sorted(daily_totals.items())],
        "monthly_summary": [{"month": m, "units_kwh": round(v, 4)} for m, v in sorted(monthly_totals.items())],
        "import_batches": [b.to_dict() for b in batches],
        "total_records": len(records),
        "date_range": date_range,
        "data_classifications": list({r.data_source for r in records}),
    }


def evaluate_household_anomalies(user, meter_id: str | None = None) -> tuple[dict, int]:
    """
    Engine A: Run unsupervised Isolation Forest on genuine authorized household records ONLY.
    Reports consumption anomalies separately from Engine B meter-reported tamper events.
    """
    records = _scoped_records_query(user, meter_id).order_by(HouseholdMeterRecord.recorded_at.asc()).all()
    if len(records) < 3:
        return {
            "error": "At least 3 genuine imported household records are required for anomaly evaluation."
        }, 400

    models_dir = current_app.config["ML_MODELS_FOLDER"]
    datasets_dir = current_app.config["UPLOAD_FOLDER"]
    load_or_train_models(models_dir, datasets_dir)

    by_meter: dict[str, list[HouseholdMeterRecord]] = defaultdict(list)
    for r in records:
        by_meter[r.meter_id].append(r)

    feature_rows = []
    ordered_records = []
    for m_id, m_recs in by_meter.items():
        m_vals = [r.units_kwh for r in m_recs]
        mean_kwh = float(np.mean(m_vals))
        std_kwh = float(np.std(m_vals))
        for idx, r in enumerate(m_recs):
            prev_kwh = m_recs[idx - 1].units_kwh if idx > 0 else mean_kwh
            pct_change = ((r.units_kwh - prev_kwh) / max(prev_kwh, 0.1)) * 100.0
            feature_rows.append({
                "units_consumed": r.units_kwh,
                "previous_month_units": prev_kwh,
                "consumption_pct_change": round(pct_change, 2),
                "historical_avg_units": round(mean_kwh, 2),
                "consumption_variability": round(std_kwh, 2),
                "billing_amount": round(r.units_kwh * 6.5, 2),
                "sanctioned_load": 5.0,
                "reading_difference": r.units_kwh,
                "meter_event_flag": 1 if r.is_abnormal_flag else 0,
            })
            ordered_records.append(r)

    preds = predict_consumer_records(feature_rows, models_dir, datasets_dir, algorithm="isolation_forest")
    evaluated = []
    anomaly_count = 0
    for rec, pred in zip(ordered_records, preds):
        if pred["prediction"] == "Suspicious":
            anomaly_count += 1
        evaluated.append({
            "record_id": rec.id,
            "meter_id": rec.meter_id,
            "recorded_at": rec.recorded_at.isoformat(),
            "units_kwh": round(rec.units_kwh, 4),
            "data_source": rec.data_source,
            "prediction": pred["prediction"],
            "risk_level": pred["risk_level"],
            "anomaly_score": pred["anomaly_score"],
            "contributing_indicators": pred["contributing_indicators"],
            "evidence": f"Units={rec.units_kwh:.2f} kWh; {'; '.join(pred['contributing_indicators'])}",
        })

    batch_ids = {r.batch_id for r in records}
    missing_total = sum(
        (db.session.get(HouseholdImportBatch, bid).missing_rows if db.session.get(HouseholdImportBatch, bid) else 0)
        for bid in batch_ids
    )

    tamper_q = MeterTamperEvent.query.filter(
        MeterTamperEvent.data_source.in_(("REAL_AUTHORIZED_IMPORT", "REAL_APSPDCL_API"))
    )
    if user.role == "consumer":
        tamper_q = tamper_q.filter(MeterTamperEvent.owner_user_id == user.id)
    if meter_id:
        tamper_q = tamper_q.filter(MeterTamperEvent.meter_id == meter_id.strip())
    tamper_events = [t.to_dict() for t in tamper_q.order_by(MeterTamperEvent.occurred_at.desc()).all()]

    return {
        "evaluation": {
            "sample_count": len(records),
            "anomaly_count": anomaly_count,
            "tamper_event_count": len(tamper_events),
            "data_source": sorted({r.data_source for r in records}),
            "date_range": {
                "start": records[0].recorded_at.isoformat(),
                "end": records[-1].recorded_at.isoformat(),
            },
            "missing_records_in_imports": missing_total,
            "model_used": "Isolation Forest (Unsupervised Consumption Anomaly Engine)",
            "tamper_engine": "Meter-Reported Event Code Parser (No Synthetic Tamper Inference)",
            "verified_theft_labels_available": False,
            "accuracy_metrics": None,
            "supervised_validation_status": "Supervised theft classification cannot be validated without verified APSPDCL theft labels.",
            "advisory_note": "An unusual consumption pattern is an anomaly, not proof of electricity theft.",
            "results": evaluated[-50:],
            "tamper_events": tamper_events[:50],
        }
    }, 200


def get_multi_household_investigation_dashboard(user, meter_id: str | None = None) -> dict:
    """Combined Admin/Officer investigation dashboard separating Engine A anomalies and Engine B tamper events."""
    apspdcl_status = get_apspdcl_connection_status()
    meters = list_household_meters(user)
    connected = sum(1 for m in meters if m["connection_status"] == "Connected")
    disconnected = len(meters) - connected

    summary = get_household_records_and_summaries(user, meter_id=meter_id)
    consumption_anomalies = []
    if summary["total_records"] >= 3:
        eval_payload, status_code = evaluate_household_anomalies(user, meter_id=meter_id)
        if status_code == 200:
            consumption_anomalies = [
                r for r in eval_payload["evaluation"]["results"] if r["prediction"] == "Suspicious"
            ]

    pending_inv_q = Investigation.query.filter(
        Investigation.status.in_(["Pending", "Assigned", "Under Investigation"])
    )
    if user.role == "officer" and user.officer_profile:
        pending_inv_q = pending_inv_q.filter(Investigation.officer_db_id == user.officer_profile.id)

    return {
        "apspdcl": apspdcl_status,
        "meter_summary": {
            "total_meters": len(meters),
            "connected_meters": connected,
            "disconnected_meters": disconnected,
            "pending_investigations": pending_inv_q.count(),
        },
        "meters": meters,
        "latest_readings": summary["records"][:30],
        "consumption_anomalies": consumption_anomalies,
        "tamper_events": summary["tamper_events"],
        "household_history": summary["daily_summary"],
    }
