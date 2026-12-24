from flask import Blueprint, request, jsonify
from app.services.apspdcl_service import (
    get_apspdcl_connection_status,
    import_authorized_household_file,
    ingest_authorized_api_batch,
    get_household_records_and_summaries,
    evaluate_household_anomalies,
    register_household_meter,
    list_household_meters,
    get_multi_household_investigation_dashboard,
)
from app.utils.auth_utils import role_required, get_current_user

apspdcl_bp = Blueprint("apspdcl", __name__)


@apspdcl_bp.route("/status", methods=["GET"])
@role_required("admin", "officer", "consumer")
def apspdcl_status():
    return jsonify({"apspdcl": get_apspdcl_connection_status()}), 200


@apspdcl_bp.route("/meters", methods=["GET", "POST"])
@role_required("admin", "officer", "consumer")
def household_meters():
    current_user = get_current_user()
    if request.method == "GET":
        return jsonify({"meters": list_household_meters(current_user)}), 200
    if current_user.role == "officer":
        return jsonify({"error": "Forbidden: officers cannot register household meters."}), 403
    data = request.get_json(silent=True) or {}
    payload, code = register_household_meter(current_user, data)
    return jsonify(payload), code


@apspdcl_bp.route("/import", methods=["POST"])
@role_required("admin", "consumer")
def import_household_readings():
    current_user = get_current_user()
    file_storage = request.files.get("file")
    consent_raw = str(request.form.get("consent_confirmed", "false")).strip().lower()
    consent_confirmed = consent_raw in ("true", "1", "yes")
    meter_override = request.form.get("meter_id")
    requested_classification = (request.form.get("data_source") or "REAL_AUTHORIZED_IMPORT").strip()

    payload, status_code = import_authorized_household_file(
        file_storage=file_storage,
        user=current_user,
        consent_confirmed=consent_confirmed,
        meter_override=meter_override,
        requested_classification=requested_classification,
    )
    return jsonify(payload), status_code


@apspdcl_bp.route("/ingest", methods=["POST"])
@role_required("admin")
def ingest_api_feed():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}
    payload, code = ingest_authorized_api_batch(current_user, data)
    return jsonify(payload), code


@apspdcl_bp.route("/records", methods=["GET"])
@role_required("admin", "officer", "consumer")
def list_household_records():
    current_user = get_current_user()
    meter_id = request.args.get("meter_id")
    data_source = request.args.get("data_source")
    summary = get_household_records_and_summaries(current_user, meter_id=meter_id, data_source=data_source)
    return jsonify(summary), 200


@apspdcl_bp.route("/evaluate", methods=["POST"])
@role_required("admin", "consumer")
def evaluate_household():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}
    meter_id = data.get("meter_id")
    payload, status_code = evaluate_household_anomalies(current_user, meter_id=meter_id)
    return jsonify(payload), status_code


@apspdcl_bp.route("/investigation-dashboard", methods=["GET"])
@role_required("admin", "officer")
def investigation_dashboard():
    current_user = get_current_user()
    meter_id = request.args.get("meter_id")
    return jsonify(get_multi_household_investigation_dashboard(current_user, meter_id=meter_id)), 200
