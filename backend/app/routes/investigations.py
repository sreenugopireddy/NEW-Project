import os
from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, current_app
from werkzeug.utils import secure_filename
from app.extensions import db
from app.models import Investigation, Officer
from app.utils.auth_utils import role_required, get_current_user
from app.utils.audit import log_activity, create_notification, notify_admins

investigations_bp = Blueprint("investigations", __name__)


@investigations_bp.route("", methods=["GET"])
@role_required("admin", "officer")
def list_investigations():
    current_user = get_current_user()
    status_filter = (request.args.get("status") or "").strip()

    query = Investigation.query
    if current_user.role == "officer":
        if not current_user.officer_profile:
            return jsonify({"investigations": []}), 200
        query = query.filter(Investigation.officer_db_id == current_user.officer_profile.id)

    if status_filter:
        query = query.filter(Investigation.status == status_filter)

    cases = query.order_by(Investigation.created_at.desc()).all()
    return jsonify({"investigations": [c.to_dict() for c in cases]}), 200


@investigations_bp.route("/<int:case_id>/assign", methods=["PUT"])
@role_required("admin")
def assign_officer(case_id):
    current_user = get_current_user()
    case = Investigation.query.get_or_404(case_id)
    data = request.get_json(silent=True) or {}
    officer_db_id = data.get("officer_db_id")

    officer = Officer.query.get_or_404(int(officer_db_id))
    case.officer_db_id = officer.id
    case.status = "Assigned"
    case.assigned_at = datetime.now(timezone.utc)

    create_notification(
        officer.user_id,
        "New Investigation Assigned",
        f"Case {case.case_number} ({case.consumer.consumer_id}) has been assigned to you.",
        "Assignment",
    )
    log_activity(current_user, "Assigned Investigation", f"Assigned {case.case_number} to {officer.full_name}")
    db.session.commit()
    return jsonify({"investigation": case.to_dict(), "message": f"Case assigned to {officer.full_name}."}), 200


@investigations_bp.route("/<int:case_id>/update", methods=["PUT"])
@role_required("admin", "officer")
def update_investigation(case_id):
    current_user = get_current_user()
    case = Investigation.query.get_or_404(case_id)

    if current_user.role == "officer":
        if not current_user.officer_profile or case.officer_db_id != current_user.officer_profile.id:
            return jsonify({"error": "Forbidden: you can only update cases assigned to you."}), 403

    data = request.get_json(silent=True) or {}
    new_status = data.get("status")
    valid_statuses = ("Pending", "Assigned", "Under Investigation", "Reviewed", "Closed")
    if new_status and new_status in valid_statuses:
        case.status = new_status
        if new_status == "Closed":
            case.closed_at = datetime.now(timezone.utc)

    if "notes" in data:
        case.notes = data["notes"]
    if "inspection_report" in data:
        case.inspection_report = data["inspection_report"]

    notify_admins(
        "Investigation Updated",
        f"Case {case.case_number} updated to '{case.status}' by {current_user.full_name}.",
        "Investigation",
    )
    log_activity(current_user, "Updated Investigation", f"{case.case_number} -> {case.status}")
    db.session.commit()
    return jsonify({"investigation": case.to_dict(), "message": "Investigation updated successfully."}), 200


@investigations_bp.route("/<int:case_id>/evidence", methods=["POST"])
@role_required("admin", "officer")
def upload_evidence(case_id):
    current_user = get_current_user()
    case = Investigation.query.get_or_404(case_id)
    if current_user.role == "officer" and (
        not current_user.officer_profile or case.officer_db_id != current_user.officer_profile.id
    ):
        return jsonify({"error": "Forbidden: not assigned to this case."}), 403

    if "file" not in request.files:
        return jsonify({"error": "Evidence file is required."}), 400

    file = request.files["file"]
    filename = secure_filename(f"{case.case_number}_{file.filename}")
    evidence_dir = current_app.config["EVIDENCE_FOLDER"]
    os.makedirs(evidence_dir, exist_ok=True)
    file.save(os.path.join(evidence_dir, filename))

    case.evidence_file = filename
    log_activity(current_user, "Uploaded Inspection Evidence", f"Uploaded {filename} for {case.case_number}")
    db.session.commit()
    return jsonify({"investigation": case.to_dict(), "message": "Evidence uploaded successfully."}), 200
