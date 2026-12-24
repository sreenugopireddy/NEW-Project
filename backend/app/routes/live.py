from flask import Blueprint, jsonify
from app.models import VirtualMeter, SimulatedMeterReading, SimulatedAlert
from app.services.simulator_service import simulator
from app.utils.auth_utils import role_required, get_current_user, get_assigned_consumer_ids

live_bp = Blueprint("live", __name__)


@live_bp.route("/officer/live/alerts", methods=["GET"])
@role_required("officer")
def officer_live_alerts():
    current_user = get_current_user()
    assigned_ids = get_assigned_consumer_ids(current_user)
    alerts = (
        SimulatedAlert.query.filter(SimulatedAlert.consumer_db_id.in_(assigned_ids))
        .order_by(SimulatedAlert.detected_at.desc(), SimulatedAlert.id.desc())
        .limit(50)
        .all()
    )
    return jsonify({"alerts": [a.to_dict() for a in alerts], "provenance": "SIMULATED"}), 200


@live_bp.route("/officer/live/readings", methods=["GET"])
@role_required("officer")
def officer_live_readings():
    current_user = get_current_user()
    assigned_ids = get_assigned_consumer_ids(current_user)
    meter_ids = [
        vm.id for vm in VirtualMeter.query.filter(VirtualMeter.consumer_db_id.in_(assigned_ids)).all()
    ]
    if not meter_ids:
        return jsonify({"readings": [], "provenance": "SIMULATED"}), 200

    readings = (
        SimulatedMeterReading.query.filter(SimulatedMeterReading.virtual_meter_db_id.in_(meter_ids))
        .order_by(SimulatedMeterReading.recorded_at.desc(), SimulatedMeterReading.id.desc())
        .limit(60)
        .all()
    )
    return jsonify({"readings": [r.to_dict() for r in readings], "provenance": "SIMULATED"}), 200


@live_bp.route("/consumer/live/alerts", methods=["GET"])
@role_required("consumer")
def consumer_live_alerts():
    current_user = get_current_user()
    consumer = current_user.consumer_profile
    if not consumer:
        return jsonify({"alerts": [], "provenance": "SIMULATED"}), 200

    alerts = (
        SimulatedAlert.query.filter_by(consumer_db_id=consumer.id)
        .order_by(SimulatedAlert.detected_at.desc(), SimulatedAlert.id.desc())
        .limit(30)
        .all()
    )
    safe_alerts = [
        {
            "id": a.id,
            "meter_id": a.meter_id,
            "risk_level": a.risk_level,
            "advisory_note": a.advisory_note,
            "indicators": a.indicators,
            "detected_at": a.detected_at.isoformat() if a.detected_at else None,
            "provenance": a.provenance,
        }
        for a in alerts
    ]
    return jsonify({"alerts": safe_alerts, "provenance": "SIMULATED"}), 200


@live_bp.route("/consumer/live/readings", methods=["GET"])
@role_required("consumer")
def consumer_live_readings():
    current_user = get_current_user()
    consumer = current_user.consumer_profile
    sim_status = simulator.get_status()
    if not consumer:
        return jsonify({"readings": [], "meter": None, "simulator_state": sim_status["state"], "provenance": "SIMULATED"}), 200

    vm = VirtualMeter.query.filter_by(consumer_db_id=consumer.id).first()
    if not vm:
        return jsonify({"readings": [], "meter": None, "simulator_state": sim_status["state"], "provenance": "SIMULATED"}), 200

    readings = (
        SimulatedMeterReading.query.filter_by(virtual_meter_db_id=vm.id)
        .order_by(SimulatedMeterReading.recorded_at.desc(), SimulatedMeterReading.id.desc())
        .limit(30)
        .all()
    )
    return jsonify({
        "readings": [r.to_dict() for r in readings],
        "meter": vm.to_dict(),
        "simulator_state": sim_status["state"],
        "provenance": "SIMULATED",
    }), 200
