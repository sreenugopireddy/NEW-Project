import json
import os
import numpy as np
from flask import Blueprint, request, jsonify, current_app
from app.extensions import db
from app.models import Consumer, DatasetImport, MeterReading, DetectionResult, Investigation
from app.utils.auth_utils import role_required, get_current_user
from app.utils.audit import log_activity, notify_admins
from app.ml.pipeline import (
    load_or_train_models,
    train_models,
    predict_consumer_records,
    DATASET_SOURCES,
)

ml_bp = Blueprint("ml", __name__)


@ml_bp.route("/metrics", methods=["GET"])
@role_required("admin", "officer")
def get_model_metrics():
    models_dir = current_app.config["ML_MODELS_FOLDER"]
    datasets_dir = current_app.config["UPLOAD_FOLDER"]
    metrics = load_or_train_models(models_dir, datasets_dir)
    return jsonify({
        "metrics": metrics,
        "dataset_sources": DATASET_SOURCES,
    }), 200


@ml_bp.route("/train", methods=["POST"])
@role_required("admin")
def train_ml_models():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}
    dataset_filename = (data.get("dataset_filename") or "synthetic_electricity_1200.csv").strip()
    dataset_name = (data.get("dataset_name") or dataset_filename).strip()
    if not dataset_filename or os.path.basename(dataset_filename) != dataset_filename:
        return jsonify({"error": "Select a dataset filename inside the managed datasets folder."}), 400
    column_mapping = data.get("column_mapping")
    if column_mapping is not None and not isinstance(column_mapping, dict):
        return jsonify({"error": "column_mapping must be an object."}), 400
    label_semantics_verified = data.get("label_semantics_verified", False)
    if not isinstance(label_semantics_verified, bool):
        return jsonify({"error": "label_semantics_verified must be a boolean."}), 400

    datasets_dir = current_app.config["UPLOAD_FOLDER"]
    models_dir = current_app.config["ML_MODELS_FOLDER"]
    dataset_path = os.path.join(datasets_dir, dataset_filename)
    import_record = DatasetImport.query.filter_by(filename=dataset_filename).first()
    dataset_type = (
        import_record.dataset_type if import_record
        else "synthetic" if dataset_filename == "synthetic_electricity_1200.csv"
        else "custom"
    )
    try:
        metrics = train_models(
            dataset_path,
            models_dir,
            dataset_name,
            dataset_type=dataset_type,
            column_mapping=column_mapping,
            label_semantics_verified=label_semantics_verified,
        )
    except (ValueError, FileNotFoundError) as exc:
        return jsonify({"error": f"Dataset could not be trained: {exc}"}), 400
    trained_models = [
        name.replace("_", " ").title()
        for name in ("random_forest", "isolation_forest")
        if name in metrics
    ]
    log_activity(
        current_user,
        "Trained ML Models",
        f"Trained {', '.join(trained_models)} on {dataset_name}",
    )
    db.session.commit()

    return jsonify({"message": "Models trained and saved successfully.", "metrics": metrics}), 200


@ml_bp.route("/results", methods=["GET"])
@role_required("admin", "officer")
def list_detection_results():
    current_user = get_current_user()
    prediction_filter = (request.args.get("prediction") or "").strip()
    risk_filter = (request.args.get("risk_level") or "").strip()

    base_query = DetectionResult.query
    if current_user.role == "officer":
        if not current_user.officer_profile:
            base_query = base_query.filter(False)
        else:
            assigned_detection_ids = db.session.query(Investigation.detection_id).filter_by(
                officer_db_id=current_user.officer_profile.id
            )
            base_query = base_query.filter(DetectionResult.id.in_(assigned_detection_ids))

    query = base_query
    if prediction_filter:
        query = query.filter(DetectionResult.prediction == prediction_filter)
    if risk_filter:
        query = query.filter(DetectionResult.risk_level == risk_filter)

    results = query.order_by(DetectionResult.detection_date.desc(), DetectionResult.id.desc()).limit(250).all()
    normal_count = base_query.filter(DetectionResult.prediction == "Normal").count()
    suspicious_count = base_query.filter(DetectionResult.prediction == "Suspicious").count()

    return jsonify({
        "results": [r.to_dict() for r in results],
        "summary": {
            "total": normal_count + suspicious_count,
            "normal_count": normal_count,
            "suspicious_count": suspicious_count,
        },
    }), 200


@ml_bp.route("/run-detection", methods=["POST"])
@role_required("admin")
def run_detection():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}
    algorithm = (data.get("algorithm") or "ensemble").strip().lower()
    dataset_source = (data.get("dataset_source") or "Active Database Meter Readings").strip()

    models_dir = current_app.config["ML_MODELS_FOLDER"]
    datasets_dir = current_app.config["UPLOAD_FOLDER"]

    consumers = Consumer.query.all()
    if not consumers:
        return jsonify({"error": "No consumers found in database."}), 400

    feature_rows = []
    meta_rows = []

    for consumer in consumers:
        readings = (
            MeterReading.query.filter_by(consumer_db_id=consumer.id)
            .order_by(MeterReading.reading_date.desc())
            .all()
        )
        if not readings:
            continue
        latest = readings[0]
        units_list = [r.units_consumed for r in readings]
        hist_avg = float(np.mean(units_list))
        variability = float(np.std(units_list)) if len(units_list) > 1 else round(latest.units_consumed * 0.08, 2)
        prev_units = latest.previous_month_units if latest.previous_month_units > 0 else (readings[1].units_consumed if len(readings) > 1 else latest.units_consumed)
        pct_change = ((latest.units_consumed - prev_units) / max(prev_units, 1.0)) * 100.0

        feature_rows.append({
            "units_consumed": latest.units_consumed,
            "previous_month_units": prev_units,
            "consumption_pct_change": round(pct_change, 2),
            "historical_avg_units": round(hist_avg, 2),
            "consumption_variability": round(variability, 2),
            "billing_amount": latest.billing_amount,
            "sanctioned_load": consumer.sanctioned_load,
            "reading_difference": latest.units_consumed,
            "meter_event_flag": latest.meter_event_flag,
        })
        meta_rows.append((consumer, latest))

    if not feature_rows:
        return jsonify({"error": "No meter readings available to analyze."}), 400

    predictions = predict_consumer_records(feature_rows, models_dir, datasets_dir, algorithm=algorithm)

    created_results = []
    suspicious_created = 0
    normal_created = 0

    for (consumer, latest), pred in zip(meta_rows, predictions):
        det = DetectionResult(
            consumer_db_id=consumer.id,
            reading_id=latest.id,
            model_used=pred["model_used"],
            prediction=pred["prediction"],
            risk_level=pred["risk_level"],
            anomaly_score=pred["anomaly_score"],
            confidence_note="Experimental anomaly alert — requires field inspection before any enforcement action.",
            contributing_indicators=json.dumps(pred["contributing_indicators"]),
            dataset_source=dataset_source,
            is_experimental_alert=True,
        )
        db.session.add(det)
        db.session.flush()

        if pred["prediction"] == "Suspicious":
            suspicious_created += 1
            case_num = f"CASE-{det.id:05d}"
            inv = Investigation(
                case_number=case_num,
                detection_id=det.id,
                consumer_db_id=consumer.id,
                status="Pending",
                priority="High" if pred["risk_level"] in ("High", "Critical") else "Medium",
                notes="Auto-created from AI Detection Center anomaly alert.",
            )
            db.session.add(inv)
        else:
            normal_created += 1

        created_results.append(det)

    if suspicious_created > 0:
        notify_admins(
            "New Suspicious Usage Alerts",
            f"AI Detection run flagged {suspicious_created} suspicious consumer(s) for review.",
            "Detection",
        )

    log_activity(
        current_user,
        "Ran ML Detection",
        f"Algorithm={algorithm}, Analyzed={len(created_results)}, Suspicious={suspicious_created}, Normal={normal_created}",
    )
    db.session.commit()

    return jsonify({
        "message": "AI detection completed.",
        "summary": {
            "analyzed": len(created_results),
            "normal_count": normal_created,
            "suspicious_count": suspicious_created,
        },
        "results": [r.to_dict() for r in created_results],
    }), 200
