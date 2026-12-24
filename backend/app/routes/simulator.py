from flask import Blueprint, request, jsonify, current_app
from app.extensions import db
from app.models import VirtualMeter, SimulatedMeterReading, SimulatedAlert
from app.services.simulator_service import simulator
from app.services.live_detection_service import evaluate_simulated_window
from app.utils.auth_utils import role_required, get_current_user
from app.utils.audit import log_activity

simulator_bp = Blueprint("simulator", __name__)


@simulator_bp.route("/status", methods=["GET"])
@role_required("admin")
def get_simulator_status():
    status = simulator.get_status()
    status["total_persisted_readings"] = SimulatedMeterReading.query.count()
    status["active_virtual_meters"] = VirtualMeter.query.filter_by(status="Active").count()
    return jsonify({"simulator": status}), 200


@simulator_bp.route("/start", methods=["POST"])
@role_required("admin")
def start_simulator():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}

    raw_meters = data.get("num_meters", 5)
    raw_interval = data.get("interval_seconds", 4.0)
    scenario = (data.get("scenario") or "normal").strip().lower()

    if isinstance(raw_meters, bool):
        return jsonify({"error": "num_meters must be an integer between 1 and 25."}), 400
    try:
        num_meters = int(raw_meters)
    except (TypeError, ValueError):
        return jsonify({"error": "num_meters must be an integer between 1 and 25."}), 400
    if num_meters < 1 or num_meters > 25:
        return jsonify({"error": "num_meters must be between 1 and 25."}), 400

    if isinstance(raw_interval, bool):
        return jsonify({"error": "interval_seconds must be a number between 3 and 5."}), 400
    try:
        interval_seconds = float(raw_interval)
    except (TypeError, ValueError):
        return jsonify({"error": "interval_seconds must be a number between 3 and 5."}), 400
    if interval_seconds < 3.0 or interval_seconds > 5.0:
        return jsonify({"error": "interval_seconds must be between 3.0 and 5.0 seconds."}), 400

    if scenario not in ("normal", "anomaly"):
        return jsonify({"error": "scenario must be 'normal' or 'anomaly'."}), 400

    prev_state = simulator.get_status()["state"]
    app_obj = current_app._get_current_object()
    status = simulator.start(
        app_obj,
        num_meters=num_meters,
        interval_seconds=interval_seconds,
        scenario=scenario,
    )
    status["already_running"] = prev_state == "running"

    log_activity(
        current_user,
        "Started Software Meter Simulator",
        f"meters={num_meters}, interval={interval_seconds}s, scenario={scenario}",
    )
    db.session.commit()

    return jsonify({
        "message": "Simulator is already running; configuration updated." if prev_state == "running" else "Software meter simulator started.",
        "simulator": status,
    }), 200


@simulator_bp.route("/pause", methods=["POST"])
@role_required("admin")
def pause_simulator():
    current_user = get_current_user()
    status = simulator.pause()
    log_activity(current_user, "Paused Software Meter Simulator", f"state={status['state']}")
    db.session.commit()
    return jsonify({"message": "Software meter simulator paused.", "simulator": status}), 200


@simulator_bp.route("/resume", methods=["POST"])
@role_required("admin")
def resume_simulator():
    current_user = get_current_user()
    status = simulator.resume()
    log_activity(current_user, "Resumed Software Meter Simulator", f"state={status['state']}")
    db.session.commit()
    return jsonify({"message": "Software meter simulator resumed.", "simulator": status}), 200


@simulator_bp.route("/stop", methods=["POST"])
@role_required("admin")
def stop_simulator():
    current_user = get_current_user()
    status = simulator.stop()
    log_activity(current_user, "Stopped Software Meter Simulator", f"total_generated={status['total_generated']}")
    db.session.commit()
    return jsonify({"message": "Software meter simulator stopped.", "simulator": status}), 200


@simulator_bp.route("/readings", methods=["GET"])
@role_required("admin")
def list_simulated_readings():
    meter_id = (request.args.get("meter_id") or "").strip().upper()
    scenario = (request.args.get("scenario") or "").strip().lower()

    try:
        page = max(1, int(request.args.get("page") or 1))
        per_page = min(100, max(1, int(request.args.get("per_page") or 20)))
    except ValueError:
        return jsonify({"error": "page and per_page must be valid integers."}), 400

    query = SimulatedMeterReading.query
    if meter_id:
        query = query.filter(SimulatedMeterReading.meter_id == meter_id)
    if scenario:
        if scenario not in ("normal", "anomaly"):
            return jsonify({"error": "scenario filter must be 'normal' or 'anomaly'."}), 400
        query = query.filter(SimulatedMeterReading.scenario == scenario)

    pagination = query.order_by(SimulatedMeterReading.recorded_at.desc(), SimulatedMeterReading.id.desc()).paginate(
        page=page, per_page=per_page, error_out=False
    )
    return jsonify({
        "readings": [r.to_dict() for r in pagination.items],
        "pagination": {
            "page": pagination.page,
            "per_page": pagination.per_page,
            "total": pagination.total,
            "pages": pagination.pages,
        },
        "provenance": "SIMULATED",
    }), 200


@simulator_bp.route("/meters", methods=["GET"])
@role_required("admin")
def list_virtual_meters():
    status_filter = (request.args.get("status") or "").strip().capitalize()
    query = VirtualMeter.query
    if status_filter in ("Active", "Inactive"):
        query = query.filter(VirtualMeter.status == status_filter)

    meters = query.order_by(VirtualMeter.meter_id.asc()).all()
    total_count = VirtualMeter.query.count()
    active_count = VirtualMeter.query.filter_by(status="Active").count()

    return jsonify({
        "meters": [m.to_dict() for m in meters],
        "summary": {
            "total": total_count,
            "active": active_count,
            "inactive": total_count - active_count,
        },
        "provenance": "SIMULATED",
    }), 200


@simulator_bp.route("/alerts", methods=["GET"])
@role_required("admin")
def list_simulated_alerts():
    meter_id = (request.args.get("meter_id") or "").strip().upper()
    risk_level = (request.args.get("risk_level") or "").strip().capitalize()

    try:
        page = max(1, int(request.args.get("page") or 1))
        per_page = min(100, max(1, int(request.args.get("per_page") or 20)))
    except ValueError:
        return jsonify({"error": "page and per_page must be valid integers."}), 400

    query = SimulatedAlert.query
    if meter_id:
        query = query.filter(SimulatedAlert.meter_id == meter_id)
    if risk_level in ("Low", "Medium", "High", "Critical"):
        query = query.filter(SimulatedAlert.risk_level == risk_level)

    pagination = query.order_by(SimulatedAlert.detected_at.desc(), SimulatedAlert.id.desc()).paginate(
        page=page, per_page=per_page, error_out=False
    )
    total_alerts = SimulatedAlert.query.count()
    high_critical = SimulatedAlert.query.filter(SimulatedAlert.risk_level.in_(["High", "Critical"])).count()

    return jsonify({
        "alerts": [a.to_dict() for a in pagination.items],
        "pagination": {
            "page": pagination.page,
            "per_page": pagination.per_page,
            "total": pagination.total,
            "pages": pagination.pages,
        },
        "summary": {
            "total_alerts": total_alerts,
            "high_critical_count": high_critical,
        },
        "provenance": "SIMULATED",
    }), 200


@simulator_bp.route("/detect", methods=["POST"])
@role_required("admin")
def trigger_live_detection():
    current_user = get_current_user()
    alerts = evaluate_simulated_window()
    log_activity(current_user, "Live Simulated ML Detection", f"Generated {len(alerts)} new simulated alert(s)")
    db.session.commit()
    return jsonify({
        "message": f"Live window evaluation complete ({len(alerts)} new alert(s)).",
        "alerts": alerts,
        "provenance": "SIMULATED",
    }), 200
