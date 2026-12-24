import json
import numpy as np
from flask import current_app
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models import VirtualMeter, SimulatedMeterReading, SimulatedAlert
from app.ml.pipeline import load_or_train_models, predict_consumer_records


def evaluate_simulated_window(
    models_dir: str | None = None,
    datasets_dir: str | None = None,
    window_size: int = 5,
) -> list[dict]:
    """
    Evaluate recent simulated readings per active virtual meter using the existing ML pipeline.
    - Uses Isolation Forest when verified theft labels are unavailable.
    - Uses Random Forest only if label_semantics_verified is explicitly True.
    - Never retrains the ML model per tick.
    - Prevents duplicate alerts for the same (meter_id, window_end_sequence).
    """
    m_dir = models_dir or current_app.config["ML_MODELS_FOLDER"]
    d_dir = datasets_dir or current_app.config["UPLOAD_FOLDER"]

    metrics = load_or_train_models(m_dir, d_dir)
    use_supervised = bool(metrics.get("label_semantics_verified") and metrics.get("random_forest"))
    algorithm = "ensemble" if use_supervised else "isolation_forest"

    active_meters = VirtualMeter.query.filter_by(status="Active").order_by(VirtualMeter.meter_id.asc()).all()
    if not active_meters:
        return []

    feature_rows = []
    meter_context = []

    for vm in active_meters:
        window_readings = (
            SimulatedMeterReading.query.filter_by(virtual_meter_db_id=vm.id)
            .order_by(SimulatedMeterReading.sequence_number.desc())
            .limit(max(2, window_size))
            .all()
        )
        if len(window_readings) < 2:
            continue

        latest = window_readings[0]
        # Skip if this exact window end sequence was already alerted
        existing_alert = SimulatedAlert.query.filter_by(
            meter_id=vm.meter_id,
            window_end_sequence=latest.sequence_number,
        ).first()
        if existing_alert:
            continue

        kw_values = [r.power_kw for r in window_readings]
        # Scale instant kW to equivalent monthly kWh scale for the trained pipeline
        scale = 252.0  # ~720h * 0.35 load factor
        latest_equiv = latest.power_kw * scale
        avg_kw = float(np.mean(kw_values[1:])) if len(kw_values) > 1 else vm.baseline_kw
        avg_equiv = max(1.0, avg_kw * scale)
        variability = float(np.std(kw_values)) * scale if len(kw_values) > 1 else 0.0
        pct_change = ((latest_equiv - avg_equiv) / avg_equiv) * 100.0

        feature_rows.append({
            "units_consumed": round(latest_equiv, 2),
            "previous_month_units": round(avg_equiv, 2),
            "consumption_pct_change": round(pct_change, 2),
            "historical_avg_units": round(float(np.mean(kw_values)) * scale, 2),
            "consumption_variability": round(variability, 2),
            "billing_amount": round(latest_equiv * 6.5, 2),
            "sanctioned_load": vm.sanctioned_load,
            "reading_difference": round(latest_equiv, 2),
            "meter_event_flag": latest.meter_event_flag,
        })
        meter_context.append((vm, latest, len(window_readings), pct_change))

    if not feature_rows:
        return []

    predictions = predict_consumer_records(feature_rows, m_dir, d_dir, algorithm=algorithm)
    created_alerts = []

    for (vm, latest, w_len, pct_change), pred in zip(meter_context, predictions):
        # Require either strong Isolation Forest anomaly score (>=0.70) or corroborating window deviation / meter event
        is_suspicious = (
            (pred["prediction"] == "Suspicious" and (pred["anomaly_score"] >= 0.70 or abs(pct_change) >= 35.0 or latest.meter_event_flag == 1))
            or latest.meter_event_flag == 1
            or abs(pct_change) >= 50.0
        )
        if not is_suspicious:
            continue

        indicators = list(pred["contributing_indicators"])
        if latest.scenario == "anomaly" and f"Window power deviation ({pct_change:+.1f}%)" not in indicators:
            indicators.append(f"Window power deviation ({pct_change:+.1f}% vs recent baseline)")

        score = max(float(pred["anomaly_score"]), 0.65 if latest.meter_event_flag == 1 else 0.0)
        risk = pred["risk_level"]
        if risk == "Low" and latest.meter_event_flag == 1:
            risk = "High"

        alert = SimulatedAlert(
            virtual_meter_db_id=vm.id,
            consumer_db_id=vm.consumer_db_id,
            meter_id=vm.meter_id,
            consumer_id=vm.consumer_id,
            window_end_sequence=latest.sequence_number,
            window_size=w_len,
            model_used=pred["model_used"],
            prediction="Suspicious",
            risk_level=risk,
            anomaly_score=round(score, 4),
            indicators=json.dumps(indicators),
            advisory_note="Experimental simulated anomaly pattern — requires inspection, not confirmed electricity theft.",
            provenance="SIMULATED",
        )
        try:
            db.session.add(alert)
            db.session.flush()
            created_alerts.append(alert.to_dict())
        except IntegrityError:
            db.session.rollback()
            continue

    if created_alerts:
        db.session.commit()

    return created_alerts
